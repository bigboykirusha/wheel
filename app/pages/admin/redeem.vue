<script setup lang="ts">
import { ChevronDown, ChevronUp, LoaderCircle, Phone, Search, ShieldAlert } from '@lucide/vue'
import AdminShell from '~/components/admin/AdminShell.vue'
import ExpiringQueue from '~/components/admin/ExpiringQueue.vue'
import RedeemCertificateCard from '~/components/admin/RedeemCertificateCard.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiInput from '~/components/ui/UiInput.vue'
import UiSkeleton from '~/components/ui/UiSkeleton.vue'
import { extractApiErrorMessage, useStaffAuth } from '~/composables/useStaffAuth'
import { useToast } from '~/composables/useToast'
import type { RedeemLookupItem, RedeemLookupResponse } from '~/utils/redeem'
import { extractLookupPhoneDigits } from '~~/shared/domain/phone'
import { parseRedeemQuery } from '~~/shared/domain/redeem-lookup'
import { typo } from '~~/shared/domain/typography'

interface ShiftRedemptionItem {
  entitlementId: string
  leadOpaqueId: string
  code: string
  prizeNominal: string
  prizeTitle: string
  customerName: string
  campaignName: string
  redeemedAtMsk: string
  redeemedBy: string
  note: string
}

definePageMeta({
  layout: false,
  middleware: ['staff-auth'],
})

useSeoMeta({
  title: 'Проверка и погашение — Re’Me Clinic',
})

const { isAdmin } = useStaffAuth()
const toast = useToast()

const searchInput = ref<InstanceType<typeof UiInput> | null>(null)
const queryText = ref('')
const staticPhoneQuery = ref('')
const searching = ref(false)
const lookupError = ref<string | null>(null)
/** Only the matching lookup can expose a patient or redemption action. */
const result = ref<(RedeemLookupResponse & { phone: string }) | null>(null)
const query = computed(() => queryText.value.trim())
const shortQuery = computed(() => {
  const parsed = parseRedeemQuery(query.value)
  return !!query.value && !parsed.phoneSuffix && !parsed.codeCore
})
const phone = computed(() => staticPhoneQuery.value.trim())
const currentResult = computed(
  () => result.value?.query === query.value && result.value.phone === phone.value
)
const stale = computed(() => searching.value || !currentResult.value)

const showHistorical = ref(false)
const showShiftLog = ref(false)
const historicalListId = useId()
const shiftLogPanelId = useId()

const {
  data: shiftRes,
  pending: shiftLoading,
  error: shiftError,
  refresh: refreshShift,
} = await useFetch<{ items: ShiftRedemptionItem[] }>('/api/admin/redeem/my-shift', {
  headers: import.meta.server
    ? useRequestHeaders(['cookie', 'host', 'x-forwarded-for', 'x-real-ip'])
    : undefined,
})

const shiftItems = computed(() => shiftRes.value?.items ?? [])

const matches = computed(() => result.value?.matches ?? [])
// A certificate acted on from this screen keeps its place and shows its new status there,
// instead of jumping to the archive list below.
const keptInPlace = ref(new Set<string>())
const activeMatches = computed(() =>
  matches.value.filter((m) => m.status === 'ISSUED' || keptInPlace.value.has(m.entitlementId))
)
const chosenId = ref<string | null>(null)
watch(
  [query, phone],
  () => {
    chosenId.value = null
    keptInPlace.value.clear()
  },
  { flush: 'sync' }
)
const candidates = computed(() => result.value?.candidates ?? [])
function choose(id: string | null) {
  chosenId.value = id
  void executeLookup()
}
const historicalMatches = computed(() =>
  matches.value.filter((m) => m.status !== 'ISSUED' && !keptInPlace.value.has(m.entitlementId))
)

/** The shared-code prompt belongs to the code it answered, not to whatever is typed now. */
const showPhonePrompt = computed(
  () => Boolean(result.value?.requirePhoneForStaticCode) && result.value?.query === query.value
)
/** A shared code waits for the guest's phone: no list until 4 digits are typed. */
const awaitingPhone = computed(
  () =>
    Boolean(result.value?.requirePhoneForStaticCode) &&
    extractLookupPhoneDigits(result.value?.phone ?? '').length < 4
)
const showResults = computed(
  () =>
    result.value !== null &&
    currentResult.value &&
    !result.value.testCodeRejected &&
    !awaitingPhone.value
)
const firstLoading = computed(
  () =>
    searching.value &&
    (!currentResult.value ||
      !result.value ||
      (matches.value.length === 0 && candidates.value.length === 0 && !awaitingPhone.value))
)

/** Nothing to give: the answer reception needs first, in words, before any detail. */
const onlyHistorical = computed(
  () => activeMatches.value.length === 0 && historicalMatches.value.length > 0
)
const historicalVerdict = computed(() => {
  const statuses = new Set(historicalMatches.value.map((m) => m.status))
  if (statuses.size !== 1) return 'Действующих сертификатов нет'
  if (statuses.has('REDEEMED')) return 'Подарок уже погашен'
  if (statuses.has('EXPIRED')) return 'Срок сертификата истёк'
  if (statuses.has('VOIDED')) return 'Сертификат аннулирован'
  return 'Действующих сертификатов нет'
})

const emptyTitle = computed(() => {
  return result.value?.requirePhoneForStaticCode
    ? `По коду «${query.value.toUpperCase()}» и телефону «${phone.value}» сертификатов нет`
    : `По запросу «${query.value}» сертификатов нет`
})
const emptyHint = computed(() =>
  result.value?.requirePhoneForStaticCode
    ? 'Уточните номер, который пациент указал в акции.'
    : 'Проверьте код по буквам или найдите пациента по последним 4–7 цифрам телефона.'
)

let debounceTimer: ReturnType<typeof setTimeout> | undefined
let lookupRequest: AbortController | undefined

function cancelLookup() {
  clearTimeout(debounceTimer)
  lookupRequest?.abort()
  lookupRequest = undefined
}

async function executeLookup(background = false) {
  const q = query.value
  const submittedPhone = phone.value
  if (!q || (background && searching.value)) return
  cancelLookup()
  const request = new AbortController()
  lookupRequest = request
  searching.value = !background
  lookupError.value = null
  try {
    const answer = await $fetch<RedeemLookupResponse>('/api/admin/redeem/lookup', {
      method: 'POST',
      body: { q, phone: submittedPhone || undefined, candidateId: chosenId.value ?? undefined },
      signal: request.signal,
    })
    if (lookupRequest !== request) return
    result.value = { ...answer, phone: submittedPhone }
    if (background) return
    showHistorical.value =
      answer.matches.length > 0 && answer.matches.every((match) => match.status !== 'ISSUED')
  } catch (error) {
    if (lookupRequest !== request || background) return
    // The last answer stays (locked as stale): the shared-code phone field keeps what was typed.
    lookupError.value = extractApiErrorMessage(error, 'Сервер не ответил.')
  } finally {
    if (lookupRequest === request) {
      lookupRequest = undefined
      searching.value = false
    }
  }
}

function scheduleLookup() {
  cancelLookup()
  lookupError.value = null
  // Exact short shared codes remain searchable with Enter or the explicit button.
  searching.value = !!query.value && (!shortQuery.value || showPhonePrompt.value)
  if (searching.value) debounceTimer = setTimeout(() => void executeLookup(), 240)
}

watch(
  query,
  (q) => {
    staticPhoneQuery.value = ''
    if (!q) {
      cancelLookup()
      searching.value = false
      lookupError.value = null
      result.value = null
      return
    }
    scheduleLookup()
  },
  { flush: 'sync' }
)

watch(
  phone,
  () => {
    if (result.value?.requirePhoneForStaticCode) scheduleLookup()
  },
  { flush: 'sync' }
)

function clearSearch() {
  queryText.value = ''
  searchInput.value?.focus()
}

function markRedeemedLocally(
  entitlementId: string,
  done: { redeemedAtMsk?: string; redeemedBy?: string }
) {
  if (!result.value) return
  result.value = {
    ...result.value,
    matches: result.value.matches.map((m) =>
      m.entitlementId === entitlementId
        ? {
            ...m,
            status: 'REDEEMED',
            redeemedAtMsk: done.redeemedAtMsk ?? m.redeemedAtMsk,
            redeemedBy: done.redeemedBy ?? m.redeemedBy,
          }
        : m
    ),
  }
}

const currentStatus = (entitlementId: string) =>
  result.value?.matches.find((m) => m.entitlementId === entitlementId)?.status

/** Wait for a read-back, but never longer than `ms`: a slow network must not hold the card. */
function settleWithin(work: Promise<unknown>, ms: number) {
  return Promise.race([
    work.catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, ms)),
  ])
}

async function redeemCertificate(item: RedeemLookupItem, note: string): Promise<string | null> {
  keptInPlace.value.add(item.entitlementId)
  const startedFor = query.value
  const startedPhone = phone.value
  // The search changed while the request ran: the card is gone, so the outcome goes to a toast.
  const cardGone = () =>
    query.value !== startedFor ||
    phone.value !== startedPhone ||
    !result.value?.matches.some((m) => m.entitlementId === item.entitlementId)
  try {
    const done = await $fetch<{ redeemedAtMsk?: string; redeemedBy?: string }>(
      `/api/admin/entitlements/${item.entitlementId}/redeem`,
      { method: 'POST', body: { note } }
    )
    markRedeemedLocally(item.entitlementId, done)
    if (cardGone()) toast.success('Сертификат погашен', `${item.code} · ${item.customerName}`)
    void refreshShift()
    return null
  } catch (err) {
    const message = extractApiErrorMessage(err, 'Не удалось погасить сертификат.')
    // Re-read the status: redeemed at another desk, or here with the answer lost on the way.
    if (!cardGone()) await settleWithin(executeLookup(true), 2500)
    if (cardGone()) {
      toast.error('Проверьте статус сертификата', `${item.code} · Найдите сертификат ещё раз.`)
      return null
    }
    // Now redeemed: the status line says when and by whom, which answers it better than the error.
    if (currentStatus(item.entitlementId) === 'REDEEMED') {
      void refreshShift()
      return null
    }
    return `Погашение не подтверждено. ${message}`
  }
}

onMounted(() => {
  if (window.matchMedia('(pointer: fine)').matches) searchInput.value?.focus()
})

onBeforeUnmount(cancelLookup)
</script>

<template>
  <AdminShell active-section="redeem" narrow page-title="Погашение подарка">
    <!-- Search runs as you type and on Enter; the button is for touch. -->
    <form @submit.prevent="executeLookup()">
      <UiInput
        id="redeem-lookup-input"
        ref="searchInput"
        v-model="queryText"
        :maxlength="100"
        type="search"
        :search-icon="false"
        size="md"
        aria-label="Код или телефон"
        placeholder="Код или 4 цифры телефона"
        autocomplete="off"
        enterkeyhint="search"
        :spellcheck="false"
      >
        <template #trailing>
          <button
            type="submit"
            aria-label="Найти"
            :aria-busy="searching"
            class="inline-flex size-target items-center justify-center text-ink-secondary hover:bg-surface-subtle hover:text-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
          >
            <LoaderCircle
              v-if="searching"
              class="size-5 motion-safe:animate-spin"
              aria-hidden="true"
            />
            <Search v-else class="size-5" aria-hidden="true" />
          </button>
        </template>
      </UiInput>

      <p
        v-if="shortQuery && !currentResult && !searching"
        role="status"
        class="mt-2 text-label text-pretty text-ink-secondary"
      >
        Для поиска по телефону введите последние 4–7 цифр. Короткий код подтвердите лупой или Enter.
      </p>

      <!-- Shared promo code (INV-3.4): the guest's phone picks their certificate. -->
      <div
        v-if="result && showPhonePrompt"
        class="mt-4 rounded-card border border-status-warning-border bg-status-warning-bg p-4"
      >
        <p class="flex items-start gap-2 text-body font-semibold text-status-warning">
          <Phone aria-hidden="true" class="mt-0.5 size-4 shrink-0" />
          <span>Общий код: уточните телефон</span>
        </p>
        <p class="mt-1 text-body text-pretty text-ink">
          {{ typo('Код') }}
          <strong class="font-mono tabular-nums wrap-anywhere">{{
            result.query.toUpperCase()
          }}</strong>
          {{
            typo('может быть у нескольких пациентов. Введите телефон или его последние 4 цифры.')
          }}
        </p>
        <UiInput
          v-model="staticPhoneQuery"
          :maxlength="32"
          class="mt-3 max-w-sm"
          type="tel"
          autocomplete="off"
          label="Телефон пациента"
          placeholder="+7 999 123-45-67 или 4567"
          size="md"
        />
      </div>
    </form>

    <div
      v-if="lookupError && !searching"
      role="alert"
      class="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-card border border-status-danger-border bg-status-danger-bg p-4"
    >
      <p class="min-w-0 text-body text-pretty text-status-danger">
        <span class="font-semibold">Не удалось проверить сертификат.</span> {{ lookupError }}
      </p>
      <UiButton variant="secondary" @click="executeLookup()">Повторить</UiButton>
    </div>

    <!-- INV-10.3: TEST-* codes are refused outright -->
    <div
      v-else-if="result?.testCodeRejected && !stale"
      role="alert"
      class="mt-6 flex items-start gap-3 rounded-card border border-status-danger-border bg-status-danger-bg p-4"
    >
      <ShieldAlert aria-hidden="true" class="mt-0.5 size-5 shrink-0 text-status-danger" />
      <div class="min-w-0">
        <h2 class="text-body font-semibold text-status-danger">
          Тестовый код — погашение запрещено
        </h2>
        <p class="mt-1 text-body text-pretty text-ink">
          {{ typo('Код') }}
          <strong class="font-mono wrap-anywhere">{{ result.query.toUpperCase() }}</strong>
          {{ typo('выдан в предпросмотре конструктора. По нему подарок не выдаётся.') }}
        </p>
      </div>
    </div>

    <!-- First search: the card's outline, so nothing jumps when it arrives. -->
    <div
      v-else-if="firstLoading"
      role="status"
      aria-label="Ищем сертификат"
      class="mt-6 rounded-card border border-border bg-surface p-4 sm:p-5"
    >
      <div class="flex items-center justify-between gap-3">
        <UiSkeleton height-class="h-6" width-class="w-24" rounded-class="rounded-full" />
        <UiSkeleton height-class="h-4" width-class="w-32" />
      </div>
      <UiSkeleton class="mt-3" height-class="h-8" width-class="w-36" />
      <UiSkeleton class="mt-2" height-class="h-4" width-class="w-3/4" />
      <UiSkeleton class="mt-4" height-class="h-4" width-class="w-1/2" />
      <UiSkeleton class="mt-2" height-class="h-4" width-class="w-40" />
      <div class="mt-4 space-y-2 border-t border-border pt-4">
        <UiSkeleton height-class="h-4" width-class="w-48" />
        <UiSkeleton height-class="h-4" width-class="w-2/3" />
        <UiSkeleton height-class="h-4" width-class="w-1/2" />
      </div>
      <UiSkeleton
        class="mt-4 sm:ms-auto"
        height-class="h-11"
        width-class="w-full sm:w-48"
        rounded-class="rounded-control"
      />
    </div>

    <section v-else-if="showResults" class="mt-6" :aria-busy="stale || undefined">
      <button
        v-if="chosenId"
        type="button"
        class="mb-3 min-h-11 text-body text-ink underline underline-offset-4"
        :disabled="stale"
        @click="choose(null)"
      >
        К списку совпадений
      </button>
      <div v-if="!matches.length && !candidates.length" class="py-2">
        <h2 class="text-section font-semibold text-pretty wrap-anywhere text-ink">
          {{ emptyTitle }}
        </h2>
        <p class="mt-1 text-body text-pretty text-ink-secondary">{{ typo(emptyHint) }}</p>
        <UiButton variant="ghost" class="mt-3 -ms-3.5" @click="clearSearch">
          Очистить поиск
        </UiButton>
      </div>

      <div v-if="candidates.length" class="space-y-3">
        <h2 class="text-section font-semibold text-ink">Совпадений {{ candidates.length }}</h2>
        <div class="overflow-hidden rounded-card border border-border bg-surface">
          <p class="px-4 py-3 text-body text-ink-secondary">
            Уточните у гостя подарок и последние знаки кода.
          </p>
          <button
            v-for="item in candidates"
            :key="item.entitlementId"
            type="button"
            :disabled="stale"
            class="flex min-h-16 w-full items-center justify-between gap-3 border-t border-border px-4 py-3 text-start hover:bg-surface-elevated"
            @click="choose(item.entitlementId)"
          >
            <span class="min-w-0 wrap-anywhere"
              ><strong class="block text-body text-ink"
                >{{ item.prizeNominal }} · …{{ item.codeSuffix }}</strong
              ><span class="text-caption text-ink-secondary"
                >{{ item.campaignName }} ·
                {{
                  item.status === 'ISSUED' ? typo('до ' + item.expiresAtMsk) : 'не действует'
                }}</span
              ></span
            >
            <span class="shrink-0 text-label text-ink">{{
              item.phoneSuffix ? '••• ' + item.phoneSuffix : '—'
            }}</span>
          </button>
        </div>
      </div>
      <div v-if="activeMatches.length" class="space-y-3">
        <h2 class="sr-only">Найденный сертификат</h2>
        <RedeemCertificateCard
          v-for="item in activeMatches"
          :key="item.entitlementId"
          :item="item"
          :primary="activeMatches.length === 1"
          :stale="stale"
          :show-lead-link="isAdmin"
          :redeem="redeemCertificate"
        />
        <UiButton
          v-if="!stale && activeMatches.every((item) => item.status === 'REDEEMED')"
          variant="secondary"
          block
          @click="clearSearch"
        >
          Следующий гость
        </UiButton>
      </div>

      <div v-if="onlyHistorical" role="status">
        <h2 class="text-section font-semibold text-ink">{{ historicalVerdict }}</h2>
        <p class="mt-1 text-body text-pretty text-ink-secondary">
          {{ typo('По этому запросу подарок выдать нельзя. Подробности ниже.') }}
        </p>
      </div>

      <div v-if="historicalMatches.length > 0" :class="onlyHistorical ? 'mt-4' : 'mt-6'">
        <button
          v-if="!onlyHistorical"
          type="button"
          class="-ms-1 inline-flex min-h-11 items-center gap-1.5 rounded-control px-1 text-body font-medium text-ink-secondary focus-visible:outline-2 focus-visible:outline-focus dense:min-h-9 hover:text-ink"
          :aria-expanded="showHistorical"
          :aria-controls="historicalListId"
          @click="showHistorical = !showHistorical"
        >
          <span>Прошлые сертификаты ({{ historicalMatches.length }})</span>
          <ChevronUp v-if="showHistorical" aria-hidden="true" class="size-4 shrink-0" />
          <ChevronDown v-else aria-hidden="true" class="size-4 shrink-0" />
        </button>

        <div
          v-if="showHistorical || onlyHistorical"
          :id="historicalListId"
          class="space-y-3"
          :class="{ 'mt-2': !onlyHistorical }"
        >
          <RedeemCertificateCard
            v-for="item in historicalMatches"
            :key="item.entitlementId"
            :item="item"
            compact
            :stale="stale"
            :show-lead-link="isAdmin"
          />
        </div>
      </div>
    </section>

    <!-- The shift's own redemptions, then the call list: both fold away. -->
    <section class="mt-6 border-t border-border sm:mt-8">
      <button
        type="button"
        class="flex min-h-12 w-full items-center justify-between gap-3 text-left focus-visible:outline-2 focus-visible:outline-focus"
        :aria-expanded="showShiftLog"
        :aria-controls="shiftLogPanelId"
        @click="showShiftLog = !showShiftLog"
      >
        <span class="text-body font-semibold text-ink">
          Мои погашения за смену
          <span class="ms-1 font-normal text-ink-secondary tabular-nums">{{
            shiftItems.length
          }}</span>
        </span>
        <ChevronUp
          v-if="showShiftLog"
          aria-hidden="true"
          class="size-4 shrink-0 text-ink-secondary"
        />
        <ChevronDown v-else aria-hidden="true" class="size-4 shrink-0 text-ink-secondary" />
      </button>

      <div v-if="showShiftLog" :id="shiftLogPanelId" class="pb-4">
        <div
          v-if="shiftLoading && !shiftRes"
          role="status"
          aria-label="Загружаем журнал смены"
          class="space-y-4"
        >
          <div v-for="n in 3" :key="n" class="space-y-2">
            <UiSkeleton height-class="h-4" width-class="w-3/4" />
            <UiSkeleton height-class="h-3" width-class="w-1/2" />
          </div>
        </div>
        <div
          v-else-if="shiftError"
          role="alert"
          class="flex flex-wrap items-center justify-between gap-3"
        >
          <p class="text-body text-status-danger">Журнал смены не загрузился.</p>
          <UiButton variant="secondary" size="sm" @click="refreshShift()">Повторить</UiButton>
        </div>
        <p v-else-if="shiftItems.length === 0" class="text-body text-ink-secondary">
          {{ typo('За эту смену вы ещё не погашали сертификаты.') }}
        </p>
        <ul v-else class="divide-y divide-border text-body">
          <li v-for="s in shiftItems" :key="s.entitlementId" class="py-3 first:pt-0 last:pb-0">
            <p class="font-medium text-pretty wrap-anywhere text-ink">
              <span class="font-mono tabular-nums">{{ s.code }}</span> ·
              <span class="whitespace-nowrap tabular-nums">{{ s.prizeNominal }}</span> ·
              {{ s.customerName }}
            </p>
            <p class="mt-0.5 text-label text-pretty text-ink-secondary">
              <span class="tabular-nums">{{ s.redeemedAtMsk }}</span> · {{ s.campaignName
              }}<template v-if="s.note"> · {{ s.note }}</template>
            </p>
          </li>
        </ul>
      </div>
    </section>

    <!-- Reminder queue: certificates that burn within a week without a visit -->
    <ExpiringQueue />
  </AdminShell>
</template>
