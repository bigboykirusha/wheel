<script setup lang="ts">
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  History,
  Phone,
  Receipt,
  SearchX,
  ShieldAlert,
  TicketCheck,
} from '@lucide/vue'
import AdminShell from '~/components/admin/AdminShell.vue'
import UiBadge from '~/components/ui/UiBadge.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiDialog from '~/components/ui/UiDialog.vue'
import UiEmptyState from '~/components/ui/UiEmptyState.vue'
import UiInput from '~/components/ui/UiInput.vue'
import UiTextarea from '~/components/ui/UiTextarea.vue'
import { extractApiErrorMessage, useStaffAuth } from '~/composables/useStaffAuth'
import { useToast } from '~/composables/useToast'
import { formatPrizeHeading, formatRuNumber } from '~~/shared/constants/presets'
import type { EntitlementEffectiveStatus } from '~~/shared/constants/domain'
import { formatEntitlementStatusRu } from '~~/shared/domain/entitlement-state'
import { extractLookupPhoneDigits } from '~~/shared/domain/phone'
import { typo } from '~~/shared/domain/typography'

interface LookupMatchItem {
  entitlementId: string
  leadOpaqueId: string
  campaignId: string
  campaignName: string
  campaignSlug: string
  customerName: string
  canonicalPhone: string
  phoneFormatted: string
  prizeNominal: string
  prizeTitle: string
  eligibleServices: string
  minCheckRub: number | null
  minAge: number
  singleUse: boolean
  nonStackable: boolean
  transferability: string
  code: string
  codeMode: 'AUTO_GENERATED' | 'STATIC'
  status: EntitlementEffectiveStatus
  expiresAtMs: number
  expiresAtMsk: string
  originalExpiresAtMsk: string
  redeemedAtMsk: string | null
  redeemedBy: string | null
  redemptionNote: string | null
  voidReason: string | null
  staffNote: string
}

interface LookupResponse {
  query: string
  testCodeRejected: boolean
  requirePhoneForStaticCode: boolean
  matches: LookupMatchItem[]
}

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
const hasSearched = ref(false)
const lookupError = ref<string | null>(null)
const emptyLookup: LookupResponse = {
  query: '',
  testCodeRejected: false,
  requirePhoneForStaticCode: false,
  matches: [],
}
const lookupResult = ref<LookupResponse>(emptyLookup)

const showHistorical = ref(false)
const showShiftLog = ref(false)
const historicalListId = useId()
const shiftLogPanelId = useId()

const redeemModalItem = ref<LookupMatchItem | null>(null)
/** What the confirmation shows: it keeps the last certificate while the dialog animates out. */
const shownRedeemItem = ref<LookupMatchItem | null>(null)
watch(redeemModalItem, (item) => {
  if (item) shownRedeemItem.value = item
})
const redeemNote = ref('')
const redeemNoteOpen = ref(false)
// Certificates whose confirmation is in flight; another certificate's dialog stays usable meanwhile.
const redeemingIds = ref<string[]>([])
const redeeming = computed(() =>
  redeemModalItem.value ? redeemingIds.value.includes(redeemModalItem.value.entitlementId) : false
)
const modalItemRedeemable = computed(() => {
  const target = redeemModalItem.value
  if (!target) return false
  const current = lookupResult.value.matches.find((m) => m.entitlementId === target.entitlementId)
  return (current ?? target).status === 'ISSUED'
})
const redeemError = ref<string | null>(null)

const {
  data: shiftRes,
  pending: shiftLoading,
  refresh: refreshShift,
} = await useFetch<{ items: ShiftRedemptionItem[] }>('/api/admin/redeem/my-shift', {
  headers: import.meta.server
    ? useRequestHeaders(['cookie', 'host', 'x-forwarded-for', 'x-real-ip'])
    : undefined,
})

const shiftItems = computed(() => shiftRes.value?.items ?? [])

// A certificate acted on from this screen keeps its place and shows its new status there,
// instead of jumping to the archive list below.
const keptInPlace = ref<string[]>([])
const activeMatches = computed(() =>
  lookupResult.value.matches.filter(
    (m) => m.status === 'ISSUED' || keptInPlace.value.includes(m.entitlementId)
  )
)
const issuedCount = computed(
  () => lookupResult.value.matches.filter((m) => m.status === 'ISSUED').length
)
const historicalMatches = computed(() =>
  lookupResult.value.matches.filter(
    (m) => m.status !== 'ISSUED' && !keptInPlace.value.includes(m.entitlementId)
  )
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

let debounceTimer: ReturnType<typeof setTimeout> | undefined
let lookupRequest: AbortController | undefined

function cancelLookup() {
  clearTimeout(debounceTimer)
  lookupRequest?.abort()
  lookupRequest = undefined
}

async function executeLookup() {
  cancelLookup()
  const q = queryText.value.trim()
  if (!q) return

  const phone = staticPhoneQuery.value.trim()
  const request = new AbortController()
  lookupRequest = request
  hasSearched.value = false
  searching.value = true
  lookupError.value = null
  try {
    const result = await $fetch<LookupResponse>('/api/admin/redeem/lookup', {
      query: { q, phone: phone || undefined },
      signal: request.signal,
    })
    if (lookupRequest !== request) return
    lookupResult.value = result
    hasSearched.value = true
    showHistorical.value =
      result.matches.length > 0 && result.matches.every((match) => match.status !== 'ISSUED')
  } catch (error) {
    if (lookupRequest !== request) return
    lookupError.value = extractApiErrorMessage(error, 'Не удалось проверить сертификат.')
  } finally {
    if (lookupRequest === request) {
      lookupRequest = undefined
      searching.value = false
    }
  }
}

function scheduleLookup() {
  cancelLookup()
  hasSearched.value = false
  lookupError.value = null
  searching.value = Boolean(queryText.value.trim())
  if (searching.value) debounceTimer = setTimeout(() => void executeLookup(), 240)
}

/** Re-read the current query without hiding the results, so cards stay where they are. */
async function refreshLookup() {
  const q = queryText.value.trim()
  if (!q) return
  const phone = staticPhoneQuery.value.trim()
  try {
    const result = await $fetch<LookupResponse>('/api/admin/redeem/lookup', {
      query: { q, phone: phone || undefined },
    })
    if (queryText.value.trim() === q && staticPhoneQuery.value.trim() === phone) {
      lookupResult.value = result
    }
  } catch {
    // Keep the card as it is; the next search reads the server state again.
  }
}

watch(
  () => queryText.value.trim(),
  () => {
    lookupResult.value = emptyLookup
    staticPhoneQuery.value = ''
    keptInPlace.value = []
    scheduleLookup()
  },
  { flush: 'sync' }
)

watch(
  () => staticPhoneQuery.value.trim(),
  () => {
    if (lookupResult.value.requirePhoneForStaticCode) scheduleLookup()
  },
  { flush: 'sync' }
)

// After a confirm attempt the opener ("Погасить подарок") is gone: focus the card's heading.
let focusCardAfterClose: string | null = null
const cardHeadingId = (entitlementId: string) => `redeem-card-${entitlementId}`

function focusAfterRedeemDialog() {
  return focusCardAfterClose ? document.getElementById(cardHeadingId(focusCardAfterClose)) : null
}

function openRedeemDialog(item: LookupMatchItem) {
  focusCardAfterClose = null
  redeemModalItem.value = item
  redeemNote.value = ''
  redeemNoteOpen.value = false
  redeemError.value = null
}

/** A dialog cancelled mid-request returned focus to «Погасить подарок», which the new status removes. */
async function rescueFocusToCard(entitlementId: string) {
  await nextTick()
  const active = document.activeElement
  if (active && active !== document.body) return
  document.getElementById(cardHeadingId(entitlementId))?.focus()
}

function markRedeemedLocally(entitlementId: string) {
  lookupResult.value = {
    ...lookupResult.value,
    matches: lookupResult.value.matches.map((m) =>
      m.entitlementId === entitlementId ? { ...m, status: 'REDEEMED' } : m
    ),
  }
}

/** Wait for a read-back, but never longer than `ms`: a slow network must not hold the dialog. */
function settleWithin(work: Promise<unknown>, ms: number) {
  return Promise.race([
    work.catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, ms)),
  ])
}

async function confirmRedeem() {
  const target = redeemModalItem.value
  if (!target || redeemingIds.value.includes(target.entitlementId)) return
  const done = () => {
    redeemingIds.value = redeemingIds.value.filter((id) => id !== target.entitlementId)
  }
  redeemingIds.value = [...redeemingIds.value, target.entitlementId]
  redeemError.value = null
  // The dialog may be cancelled while the request runs: act on it only while it still shows this certificate.
  const stillShown = () => redeemModalItem.value?.entitlementId === target.entitlementId
  try {
    await $fetch(`/api/admin/entitlements/${target.entitlementId}/redeem`, {
      method: 'POST',
      body: { note: redeemNote.value.trim() },
    })
    keptInPlace.value = [...keptInPlace.value, target.entitlementId]
    markRedeemedLocally(target.entitlementId)
    if (!stillShown()) {
      toast.success('Сертификат погашен', `${target.code} · ${target.customerName}`)
      void rescueFocusToCard(target.entitlementId)
      void refreshLookup()
      void refreshShift()
      return
    }
    focusCardAfterClose = target.entitlementId
    // Read back time and staff name before closing, so the card is final when focus lands on it.
    await settleWithin(Promise.all([refreshLookup(), refreshShift()]), 2500)
    if (stillShown()) redeemModalItem.value = null
  } catch (err) {
    const message = extractApiErrorMessage(err, 'Не удалось погасить сертификат.')
    toast.error('Погашение отклонено', message)
    keptInPlace.value = [...keptInPlace.value, target.entitlementId]
    if (stillShown()) {
      redeemError.value = message
      focusCardAfterClose = target.entitlementId
    }
    // The request is over: the confirm button is usable again while the card re-reads its status.
    done()
    await settleWithin(refreshLookup(), 2500)
    if (!stillShown()) void rescueFocusToCard(target.entitlementId)
  } finally {
    done()
  }
}

/**
 * The card leads with the nominal; the title follows. «Сертификат 3 000 ₽ на …» drops the words up
 * to the nominal; any other title («Скидка 10% …», «45 минут авторского массажа …») is kept whole.
 */
function prizeRest(nominal: string, title: string) {
  if (!title) return ''
  const at = title.indexOf(nominal)
  const before = title.slice(0, Math.max(0, at)).trim()
  const after = title.slice(at + nominal.length)
  if (at < 0 || !/^(сертификат)?$/i.test(before) || (after && !/^\s/.test(after))) return title
  return after.trim()
}

function statusMeta(status: EntitlementEffectiveStatus) {
  return formatEntitlementStatusRu(status, {
    redeemedLabel: 'Уже погашен',
    expiredLabel: 'Истёк срок',
  })
}

onMounted(() => {
  if (window.matchMedia('(pointer: fine)').matches) searchInput.value?.focus()
})

onBeforeUnmount(cancelLookup)
</script>

<template>
  <AdminShell active-section="redeem" narrow page-title="Погашение подарка">
    <!-- Search is the screen's main action: one line with its button, so a found card fits a phone. -->
    <form class="border-b border-border pb-5" @submit.prevent="executeLookup">
      <div class="flex items-end gap-2">
        <UiInput
          id="redeem-lookup-input"
          ref="searchInput"
          v-model="queryText"
          type="search"
          size="md"
          label="Код или телефон"
          placeholder="REME-… или 4567"
          autocomplete="off"
          enterkeyhint="search"
          :spellcheck="false"
          class="min-w-0 flex-1"
        />
        <UiButton type="submit" variant="primary" size="lg" :loading="searching"> Найти </UiButton>
      </div>

      <p v-if="lookupError" role="alert" class="mt-3 text-body text-status-danger">
        {{ lookupError }} Нажмите «Найти», чтобы повторить.
      </p>

      <!-- Static Code Phone Disambiguation (INV-3.4) -->
      <div
        v-if="lookupResult.requirePhoneForStaticCode"
        class="mt-4 rounded-card border border-status-warning-border bg-status-warning-bg p-4"
      >
        <div class="flex items-start gap-2.5">
          <Phone aria-hidden="true" class="mt-0.5 size-4 shrink-0 text-status-warning" />
          <div class="min-w-0 flex-1">
            <p class="text-body font-semibold text-status-warning">
              Общий статический промокод — подтвердите телефон пациента
            </p>
            <p class="mt-1 text-body text-ink">
              Код <strong class="font-mono">{{ lookupResult.query.toUpperCase() }}</strong> выдан
              нескольким участникам. Введите телефон пациента (или последние 4+ цифры), чтобы найти
              именно его сертификат.
            </p>
            <div class="mt-3 max-w-sm">
              <UiInput
                v-model="staticPhoneQuery"
                type="tel"
                autocomplete="off"
                label="Телефон пациента для уточнения"
                placeholder="+7 999 123-45-67 или 4567"
                size="md"
              />
            </div>
          </div>
        </div>
      </div>
    </form>

    <!-- INV-10.3: Hard Rejection for TEST-* Codes -->
    <div
      v-if="hasSearched && !searching && lookupResult.testCodeRejected"
      role="alert"
      class="mt-5 rounded-card border border-status-danger-border bg-status-danger-bg p-5"
    >
      <div class="flex items-start gap-3">
        <ShieldAlert aria-hidden="true" class="mt-0.5 size-5 shrink-0 text-status-danger" />
        <div>
          <h2 class="text-body-lg font-semibold text-status-danger">
            Тестовый код — погашение запрещено
          </h2>
          <p class="mt-1 text-body text-ink">
            Код <strong class="font-mono">{{ lookupResult.query.toUpperCase() }}</strong> создан в
            режиме предпросмотра конструктора и не является действительным подарочным сертификатом
            клиники Re’Me. Погашение таких кодов технически заблокировано.
          </p>
        </div>
      </div>
    </div>

    <!-- Lookup Results -->
    <section
      v-else-if="hasSearched && !searching && !lookupResult.requirePhoneForStaticCode"
      class="mt-5"
    >
      <UiEmptyState
        v-if="lookupResult.matches.length === 0 && !searching"
        :icon="SearchX"
        title="Сертификат не найден"
        description="Проверьте правильность кода или введите последние 4–7 цифр номера телефона пациента."
      />

      <!-- Active vouchers (nearest expiry first); ones acted on here keep their place. -->
      <div v-if="activeMatches.length > 0" class="space-y-3">
        <div class="flex items-baseline justify-between gap-3">
          <h2 :class="activeMatches.length > 1 ? 'text-body-lg font-semibold text-ink' : 'sr-only'">
            {{
              issuedCount > 1
                ? `Действующие сертификаты (${issuedCount})`
                : issuedCount === 1
                  ? 'Действующий сертификат'
                  : 'Результат погашения'
            }}
          </h2>
          <span v-if="issuedCount > 1" class="hidden text-label text-ink-secondary sm:inline">
            Сначала истекающие
          </span>
        </div>

        <article
          v-for="item in activeMatches"
          :key="item.entitlementId"
          class="redeem-card rounded-card border bg-surface p-4 sm:p-5"
          :class="
            item.status === 'REDEEMED'
              ? 'redeem-card-done border-status-success-border'
              : 'border-border'
          "
        >
          <div class="flex items-center justify-between gap-3">
            <UiBadge :tone="statusMeta(item.status).tone" dot>
              {{ item.status === 'REDEEMED' ? 'Погашен' : statusMeta(item.status).label }}
            </UiBadge>
            <span class="flex min-w-0 items-center gap-2">
              <UiBadge v-if="item.codeMode === 'STATIC'" tone="neutral" size="sm">
                Общий код
              </UiBadge>
              <span
                class="truncate font-mono text-label font-semibold text-ink-secondary tabular-nums"
              >
                {{ item.code }}
              </span>
            </span>
          </div>

          <h3
            :id="cardHeadingId(item.entitlementId)"
            tabindex="-1"
            class="mt-3 scroll-mt-20 rounded-sm text-ink focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <span class="block text-title font-semibold tabular-nums">{{ item.prizeNominal }}</span>
            <span
              v-if="prizeRest(item.prizeNominal, item.prizeTitle)"
              class="mt-0.5 block text-body-lg text-ink-secondary"
            >
              {{ prizeRest(item.prizeNominal, item.prizeTitle) }}
            </span>
          </h3>

          <!-- Name and phone on their own lines: a phone row no longer splits the name. -->
          <p class="mt-2 text-body">
            <span class="block font-medium wrap-anywhere text-ink">{{ item.customerName }}</span>
            <span class="block text-ink-secondary tabular-nums">{{ item.phoneFormatted }}</span>
          </p>

          <!-- What the administrator checks before pressing the button. -->
          <ul class="mt-3 space-y-1 border-t border-border pt-3 text-body text-ink-secondary">
            <li class="flex items-center gap-1.5 tabular-nums">
              <CalendarClock aria-hidden="true" class="size-4 shrink-0 text-accent" />
              <span>До {{ item.expiresAtMsk }}</span>
            </li>
            <!-- The one condition checked by hand at the till gets its own line. -->
            <li
              v-if="item.minCheckRub"
              class="flex items-center gap-1.5 font-medium text-ink tabular-nums"
            >
              <Receipt aria-hidden="true" class="size-4 shrink-0 text-accent" />
              <span>Чек от {{ formatRuNumber(item.minCheckRub) }} ₽</span>
            </li>
            <li>
              {{ item.minAge }}+ · {{ item.singleUse ? 'однократно' : 'многократно' }} ·
              {{ item.nonStackable ? 'не суммируется с акциями' : 'суммируется с акциями' }}
            </li>
            <li>Услуги: {{ item.eligibleServices }}</li>
            <li v-if="item.staffNote" class="text-ink">Заметка клиники: {{ item.staffNote }}</li>
            <li class="text-label">{{ item.campaignName }}</li>
          </ul>

          <!-- Announces the outcome in place after a confirm attempt. -->
          <p
            role="status"
            class="mt-3 flex items-start gap-1.5 text-body font-medium empty:hidden"
            :class="
              item.status === 'REDEEMED'
                ? 'text-status-success'
                : item.status === 'EXPIRED'
                  ? 'text-status-warning'
                  : 'text-status-danger'
            "
          >
            <template v-if="item.status === 'REDEEMED'">
              <CheckCircle2 aria-hidden="true" class="animate-reme-mark mt-0.5 size-4 shrink-0" />
              <span class="animate-reme-rise tabular-nums">
                Погашен {{ item.redeemedAtMsk ?? 'только что' }}
                <template v-if="item.redeemedBy"> ({{ item.redeemedBy }})</template>
              </span>
            </template>
            <template v-else-if="item.status === 'EXPIRED'">
              <Clock aria-hidden="true" class="mt-0.5 size-4 shrink-0" />
              <span>Срок истёк {{ item.expiresAtMsk }}. Погашение недоступно.</span>
            </template>
            <template v-else-if="item.status === 'VOIDED'">
              <AlertTriangle aria-hidden="true" class="mt-0.5 size-4 shrink-0" />
              <span>Аннулирован{{ item.voidReason ? `: ${item.voidReason}` : '' }}</span>
            </template>
          </p>

          <div
            v-if="item.status === 'ISSUED' || isAdmin"
            class="mt-4 flex flex-wrap items-center gap-2 sm:flex-row-reverse sm:justify-start"
          >
            <UiButton
              v-if="item.status === 'ISSUED'"
              variant="primary"
              size="lg"
              class="max-sm:w-full"
              @click="openRedeemDialog(item)"
            >
              <TicketCheck aria-hidden="true" class="size-4" />
              <span>Погасить подарок</span>
            </UiButton>
            <NuxtLink
              v-if="isAdmin"
              :to="`/admin/leads/${item.leadOpaqueId}`"
              class="inline-flex min-h-11 items-center gap-1.5 rounded-control px-2 text-body font-medium text-ink-secondary hover:text-ink"
            >
              <span>Карточка заявки</span>
              <ArrowUpRight aria-hidden="true" class="size-4" />
            </NuxtLink>
          </div>
        </article>
      </div>

      <!-- Historical Vouchers (Collapsed if active exist) -->
      <div v-if="onlyHistorical" role="status" class="mb-4">
        <p class="text-title font-semibold text-ink">{{ historicalVerdict }}</p>
        <p class="mt-1 text-body text-ink-secondary">
          {{ typo('По этому запросу подарок выдавать нельзя. Подробности ниже.') }}
        </p>
      </div>

      <div v-if="historicalMatches.length > 0" :class="onlyHistorical ? '' : 'mt-5'">
        <button
          v-if="!onlyHistorical"
          type="button"
          class="flex min-h-11 w-full items-center justify-between gap-3 rounded-control border border-border bg-surface px-4 py-2 text-left text-body font-medium text-ink-secondary dense:min-h-9 hover:bg-canvas"
          :aria-expanded="showHistorical"
          :aria-controls="historicalListId"
          @click="showHistorical = !showHistorical"
        >
          <span>
            Неактивные / архивные сертификаты по запросу ({{ historicalMatches.length }})
          </span>
          <ChevronUp v-if="showHistorical" aria-hidden="true" class="size-4 shrink-0" />
          <ChevronDown v-else aria-hidden="true" class="size-4 shrink-0" />
        </button>

        <div
          v-if="showHistorical || onlyHistorical"
          :id="historicalListId"
          class="space-y-2.5"
          :class="{ 'mt-2.5': !onlyHistorical }"
        >
          <article
            v-for="item in historicalMatches"
            :key="item.entitlementId"
            class="rounded-card border border-border bg-surface p-4"
          >
            <!-- Phones: details first at full width, the card link under them. -->
            <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-2">
                  <UiBadge :tone="statusMeta(item.status).tone" dot size="sm">
                    {{ statusMeta(item.status).label }}
                  </UiBadge>
                  <span class="font-mono text-label font-semibold text-ink tabular-nums">{{
                    item.code
                  }}</span>
                  <span class="text-label text-ink-secondary">{{ item.campaignName }}</span>
                </div>
                <p class="mt-1.5 text-body font-medium text-ink">
                  {{ formatPrizeHeading(item.prizeNominal, item.prizeTitle) }}
                </p>
                <p class="mt-1 text-label text-ink-secondary tabular-nums">
                  {{ item.customerName }} ·
                  <span class="whitespace-nowrap">{{ item.phoneFormatted }}</span>
                </p>

                <p
                  v-if="item.status === 'REDEEMED'"
                  class="mt-2 inline-flex items-start gap-1.5 text-label text-ink-secondary"
                >
                  <CheckCircle2
                    aria-hidden="true"
                    class="mt-0.5 size-3.5 shrink-0 text-ink-muted"
                  />
                  <span>
                    Погашен <span class="whitespace-nowrap">{{ item.redeemedAtMsk }}</span>
                    <template v-if="item.redeemedBy"> ({{ item.redeemedBy }})</template>
                    <template v-if="item.redemptionNote"> · «{{ item.redemptionNote }}»</template>
                  </span>
                </p>
                <p
                  v-else-if="item.status === 'EXPIRED'"
                  class="mt-2 inline-flex items-start gap-1.5 text-label text-status-warning"
                >
                  <Clock aria-hidden="true" class="mt-0.5 size-3.5 shrink-0" />
                  <span>
                    Срок истёк {{ item.expiresAtMsk }}. Продление доступно администратору.
                  </span>
                </p>
                <p
                  v-else-if="item.status === 'VOIDED'"
                  class="mt-2 inline-flex items-start gap-1.5 text-label text-status-danger"
                >
                  <AlertTriangle aria-hidden="true" class="mt-0.5 size-3.5 shrink-0" />
                  <span>Аннулирован{{ item.voidReason ? `: ${item.voidReason}` : '' }}</span>
                </p>
              </div>

              <UiButton
                v-if="isAdmin"
                variant="secondary"
                size="md"
                :to="`/admin/leads/${item.leadOpaqueId}`"
                class="shrink-0 self-start"
              >
                <span>Карточка</span>
                <ArrowUpRight aria-hidden="true" class="size-4" />
              </UiButton>
            </div>
          </article>
        </div>
      </div>
    </section>

    <!-- Static-code phone results once phone entered -->
    <section
      v-else-if="
        hasSearched &&
        !searching &&
        lookupResult.requirePhoneForStaticCode &&
        extractLookupPhoneDigits(staticPhoneQuery).length >= 4
      "
      class="mt-5"
    >
      <UiEmptyState
        v-if="lookupResult.matches.length === 0 && !searching"
        :icon="SearchX"
        title="Сертификат с этим кодом и телефоном не найден"
        description="Уточните номер телефона, который пациент указывал при участии в акции."
      />

      <div v-else class="space-y-3">
        <article
          v-for="item in lookupResult.matches"
          :key="item.entitlementId"
          class="redeem-card rounded-card border bg-surface p-4 sm:p-5"
          :class="
            item.status === 'REDEEMED'
              ? 'redeem-card-done border-status-success-border'
              : 'border-border'
          "
        >
          <div class="flex items-center justify-between gap-3">
            <UiBadge :tone="statusMeta(item.status).tone" dot>
              {{ item.status === 'REDEEMED' ? 'Погашен' : statusMeta(item.status).label }}
            </UiBadge>
            <span class="flex min-w-0 items-center gap-2">
              <UiBadge tone="neutral" size="sm">Общий код</UiBadge>
              <span
                class="truncate font-mono text-label font-semibold text-ink-secondary tabular-nums"
              >
                {{ item.code }}
              </span>
            </span>
          </div>

          <h3
            :id="cardHeadingId(item.entitlementId)"
            tabindex="-1"
            class="mt-3 scroll-mt-20 rounded-sm text-ink focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <span class="block text-title font-semibold tabular-nums">{{ item.prizeNominal }}</span>
            <span
              v-if="prizeRest(item.prizeNominal, item.prizeTitle)"
              class="mt-0.5 block text-body-lg text-ink-secondary"
            >
              {{ prizeRest(item.prizeNominal, item.prizeTitle) }}
            </span>
          </h3>

          <p class="mt-2 text-body">
            <span class="block font-medium wrap-anywhere text-ink">{{ item.customerName }}</span>
            <span class="block text-ink-secondary tabular-nums">{{ item.phoneFormatted }}</span>
          </p>

          <ul class="mt-3 space-y-1 border-t border-border pt-3 text-body text-ink-secondary">
            <li class="flex items-center gap-1.5 tabular-nums">
              <CalendarClock aria-hidden="true" class="size-4 shrink-0 text-accent" />
              <span>До {{ item.expiresAtMsk }}</span>
            </li>
            <li
              v-if="item.minCheckRub"
              class="flex items-center gap-1.5 font-medium text-ink tabular-nums"
            >
              <Receipt aria-hidden="true" class="size-4 shrink-0 text-accent" />
              <span>Чек от {{ formatRuNumber(item.minCheckRub) }} ₽</span>
            </li>
            <li>
              {{ item.minAge }}+ · {{ item.singleUse ? 'однократно' : 'многократно' }} ·
              {{ item.nonStackable ? 'не суммируется с акциями' : 'суммируется с акциями' }}
            </li>
            <li>Услуги: {{ item.eligibleServices }}</li>
            <li v-if="item.staffNote" class="text-ink">Заметка клиники: {{ item.staffNote }}</li>
            <li class="text-label">{{ item.campaignName }}</li>
          </ul>

          <p
            role="status"
            class="mt-3 flex items-start gap-1.5 text-body font-medium empty:hidden"
            :class="
              item.status === 'REDEEMED'
                ? 'text-status-success'
                : item.status === 'EXPIRED'
                  ? 'text-status-warning'
                  : 'text-status-danger'
            "
          >
            <template v-if="item.status === 'REDEEMED'">
              <CheckCircle2 aria-hidden="true" class="animate-reme-mark mt-0.5 size-4 shrink-0" />
              <span class="animate-reme-rise tabular-nums">
                Погашен {{ item.redeemedAtMsk ?? 'только что' }}
                <template v-if="item.redeemedBy"> ({{ item.redeemedBy }})</template>
              </span>
            </template>
            <template v-else-if="item.status === 'EXPIRED'">
              <Clock aria-hidden="true" class="mt-0.5 size-4 shrink-0" />
              <span>Срок истёк {{ item.expiresAtMsk }}. Погашение недоступно.</span>
            </template>
            <template v-else-if="item.status === 'VOIDED'">
              <AlertTriangle aria-hidden="true" class="mt-0.5 size-4 shrink-0" />
              <span>Аннулирован{{ item.voidReason ? `: ${item.voidReason}` : '' }}</span>
            </template>
          </p>

          <div
            v-if="item.status === 'ISSUED' || isAdmin"
            class="mt-4 flex flex-wrap items-center gap-2 sm:flex-row-reverse sm:justify-start"
          >
            <UiButton
              v-if="item.status === 'ISSUED'"
              variant="primary"
              size="lg"
              class="max-sm:w-full"
              @click="openRedeemDialog(item)"
            >
              <TicketCheck aria-hidden="true" class="size-4" />
              <span>Погасить подарок</span>
            </UiButton>
            <NuxtLink
              v-if="isAdmin"
              :to="`/admin/leads/${item.leadOpaqueId}`"
              class="inline-flex min-h-11 items-center gap-1.5 rounded-control px-2 text-body font-medium text-ink-secondary hover:text-ink"
            >
              <span>Карточка заявки</span>
              <ArrowUpRight aria-hidden="true" class="size-4" />
            </NuxtLink>
          </div>
        </article>
      </div>
    </section>

    <!-- Collapsible My Shift Redemptions -->
    <section class="mt-8 rounded-card border border-border bg-surface">
      <button
        type="button"
        class="flex min-h-11 w-full items-center justify-between gap-3 rounded-card px-5 py-3 text-left"
        :aria-expanded="showShiftLog"
        :aria-controls="shiftLogPanelId"
        @click="showShiftLog = !showShiftLog"
      >
        <span class="flex items-center gap-2">
          <History aria-hidden="true" class="size-4 text-accent" />
          <span class="text-body font-semibold text-ink">Мои погашения за смену</span>
          <!-- Keyed by the count: a new redemption pops the number in. -->
          <span
            :key="shiftItems.length"
            class="animate-reme-mark rounded-full bg-surface-elevated px-2 py-0.5 text-caption font-medium text-ink-secondary tabular-nums"
          >
            {{ shiftItems.length }}
          </span>
        </span>
        <ChevronUp
          v-if="showShiftLog"
          aria-hidden="true"
          class="size-4 shrink-0 text-ink-secondary"
        />
        <ChevronDown v-else aria-hidden="true" class="size-4 shrink-0 text-ink-secondary" />
      </button>

      <div v-if="showShiftLog" :id="shiftLogPanelId" class="border-t border-border px-5 py-4">
        <p v-if="shiftLoading" class="text-body text-ink-secondary">Загружаем историю смены…</p>
        <p v-else-if="shiftItems.length === 0" class="text-body text-ink-secondary">
          За текущую смену вы ещё не погашали сертификаты.
        </p>
        <div v-else class="divide-y divide-surface-subtle text-body">
          <div
            v-for="s in shiftItems"
            :key="s.entitlementId"
            class="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
          >
            <div class="min-w-0 wrap-anywhere">
              <p class="font-medium text-ink">
                <span class="font-mono tabular-nums">{{ s.code }}</span> · {{ s.prizeNominal }} —
                {{ s.customerName }}
              </p>
              <p class="mt-0.5 text-caption text-ink-secondary">
                {{ s.campaignName }}
                <template v-if="s.note"> · {{ s.note }}</template>
              </p>
            </div>
            <span class="text-caption text-ink-secondary tabular-nums">{{ s.redeemedAtMsk }}</span>
          </div>
        </div>
      </div>
    </section>

    <!-- Atomic Redemption Confirmation Dialog -->
    <UiDialog
      :open="Boolean(redeemModalItem)"
      title="Погасить подарок?"
      description="Отменить погашение может администратор клиники."
      size="sm"
      :return-focus="focusAfterRedeemDialog"
      @update:open="
        (val) => {
          if (!val) redeemModalItem = null
        }
      "
    >
      <div v-if="shownRedeemItem" class="space-y-4">
        <div class="rounded-control bg-surface-subtle p-3.5 text-body">
          <p class="font-mono text-body-lg font-semibold text-ink tabular-nums">
            {{ shownRedeemItem.code }}
          </p>
          <p class="mt-1 font-medium text-ink">
            {{ formatPrizeHeading(shownRedeemItem.prizeNominal, shownRedeemItem.prizeTitle) }}
          </p>
          <!-- Checked once more right before the irreversible step. -->
          <p class="mt-1 font-medium text-ink tabular-nums">
            <template v-if="shownRedeemItem.minCheckRub">
              Чек от {{ formatRuNumber(shownRedeemItem.minCheckRub) }} ₽ ·
            </template>
            До {{ shownRedeemItem.expiresAtMsk }}
          </p>
          <p class="mt-1 text-ink-secondary tabular-nums">
            {{ shownRedeemItem.customerName }} ·
            <span class="whitespace-nowrap">{{ shownRedeemItem.phoneFormatted }}</span>
          </p>
          <p class="mt-1 text-caption text-ink-secondary">{{ shownRedeemItem.eligibleServices }}</p>
        </div>

        <div>
          <button
            type="button"
            class="flex min-h-11 w-full items-center justify-between gap-3 rounded-control text-left text-body font-medium text-ink-secondary focus-visible:outline-2 focus-visible:outline-focus dense:min-h-9 hover:text-ink"
            :aria-expanded="redeemNoteOpen"
            aria-controls="redeem-note-panel"
            @click="redeemNoteOpen = !redeemNoteOpen"
          >
            <span>Добавить заметку</span>
            <ChevronUp v-if="redeemNoteOpen" aria-hidden="true" class="size-4 shrink-0" />
            <ChevronDown v-else aria-hidden="true" class="size-4 shrink-0" />
          </button>
          <div v-show="redeemNoteOpen" id="redeem-note-panel" class="mt-1.5">
            <UiTextarea
              v-model="redeemNote"
              aria-label="Заметка для коллег"
              placeholder="Например: номер чека SQNS"
              :rows="2"
              :maxlength="400"
            />
          </div>
        </div>

        <p
          v-if="redeemError"
          role="alert"
          class="rounded-control border border-status-danger-border bg-status-danger-bg px-3 py-2 text-body font-medium text-status-danger"
        >
          {{ redeemError }}
        </p>
      </div>

      <template #footer>
        <UiButton variant="secondary" size="lg" @click="redeemModalItem = null">Отмена</UiButton>
        <UiButton
          variant="primary"
          size="lg"
          :loading="redeeming"
          :disabled="!modalItemRedeemable"
          @click="confirmRedeem"
        >
          Погасить
        </UiButton>
      </template>
    </UiDialog>
  </AdminShell>
</template>

<style scoped>
.redeem-card {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  transition: border-color var(--duration-reveal) var(--ease-out-standard);
}

/* A redemption confirmed here washes the card once in the success tone, then settles. */
@keyframes redeem-done-wash {
  0% {
    opacity: 0;
  }
  30% {
    opacity: 1;
  }
  100% {
    opacity: 0;
  }
}

.redeem-card-done::after {
  position: absolute;
  inset: 0;
  z-index: -1;
  background: var(--surface-status-success-bg);
  animation: redeem-done-wash 1200ms var(--ease-out-standard) both;
  content: '';
  pointer-events: none;
}
</style>
