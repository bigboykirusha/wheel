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
  Search,
  ShieldAlert,
  TicketCheck,
  X,
} from '@lucide/vue'
import AdminShell from '~/components/admin/AdminShell.vue'
import StaffMfaSettings from '~/components/admin/StaffMfaSettings.vue'
import UiBadge from '~/components/ui/UiBadge.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiDialog from '~/components/ui/UiDialog.vue'
import UiInput from '~/components/ui/UiInput.vue'
import UiTextarea from '~/components/ui/UiTextarea.vue'
import { extractApiErrorMessage, useStaffAuth } from '~/composables/useStaffAuth'
import { useToast } from '~/composables/useToast'
import { formatRuNumber } from '~~/shared/constants/presets'
import type { EntitlementEffectiveStatus } from '~~/shared/constants/domain'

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

const { isAdmin, isReception } = useStaffAuth()
const toast = useToast()

const searchInputEl = ref<HTMLInputElement | null>(null)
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

const redeemModalItem = ref<LookupMatchItem | null>(null)
const redeemNote = ref('')
const redeeming = ref(false)
const redeemError = ref<string | null>(null)

const {
  data: shiftRes,
  pending: shiftLoading,
  refresh: refreshShift,
} = await useFetch<{ items: ShiftRedemptionItem[] }>('/api/admin/redeem/my-shift', {
  headers: import.meta.server ? useRequestHeaders(['cookie']) : undefined,
})

const shiftItems = computed(() => shiftRes.value?.items ?? [])

const activeMatches = computed(() =>
  lookupResult.value.matches.filter((m) => m.status === 'ISSUED')
)
const historicalMatches = computed(() =>
  lookupResult.value.matches.filter((m) => m.status !== 'ISSUED')
)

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

watch(
  () => queryText.value.trim(),
  () => {
    lookupResult.value = emptyLookup
    staticPhoneQuery.value = ''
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

function clearSearch() {
  queryText.value = ''
  nextTick(() => searchInputEl.value?.focus())
}

function openRedeemDialog(item: LookupMatchItem) {
  redeemModalItem.value = item
  redeemNote.value = ''
  redeemError.value = null
}

async function confirmRedeem() {
  if (!redeemModalItem.value || redeeming.value) return
  redeeming.value = true
  redeemError.value = null
  const target = redeemModalItem.value
  try {
    await $fetch(`/api/admin/entitlements/${target.entitlementId}/redeem`, {
      method: 'POST',
      body: { note: redeemNote.value.trim() },
    })
    redeemModalItem.value = null
    toast.success('Сертификат погашен', `${target.code} · ${target.customerName}`)
    await Promise.all([executeLookup(), refreshShift()])
  } catch (err) {
    const message = extractApiErrorMessage(err, 'Не удалось погасить сертификат.')
    redeemError.value = message
    toast.error('Погашение отклонено', message)
    await executeLookup()
  } finally {
    redeeming.value = false
  }
}

function formatPrizeHeading(nominal: string, title: string) {
  if (!title) return nominal
  return title.toLowerCase().includes(nominal.toLowerCase()) ? title : `${nominal} — ${title}`
}

function statusMeta(status: EntitlementEffectiveStatus) {
  switch (status) {
    case 'ISSUED':
      return { label: 'Действует', tone: 'success' as const }
    case 'REDEEMED':
      return { label: 'Уже погашен', tone: 'neutral' as const }
    case 'EXPIRED':
      return { label: 'Истёк срок', tone: 'warning' as const }
    default:
      return { label: 'Аннулирован', tone: 'danger' as const }
  }
}

onMounted(() => {
  if (window.matchMedia('(pointer: fine)').matches) searchInputEl.value?.focus()
})

onBeforeUnmount(cancelLookup)
</script>

<template>
  <AdminShell active-section="redeem" narrow page-title="Проверка и погашение подарка">
    <template v-if="isReception" #actions>
      <StaffMfaSettings />
    </template>
    <!-- Primary Fast Lookup Bar -->
    <form class="border-b border-border pb-5" @submit.prevent="executeLookup">
      <label for="redeem-lookup-input" class="block text-xs font-medium text-ink-secondary">
        Телефон или код сертификата
      </label>

      <div class="mt-2 flex flex-col gap-2 sm:flex-row">
        <div class="relative flex-1">
          <Search
            aria-hidden="true"
            class="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted"
          />
          <input
            id="redeem-lookup-input"
            ref="searchInputEl"
            v-model="queryText"
            type="text"
            autocomplete="off"
            spellcheck="false"
            placeholder="+7 900 000-00-00 или REME-…"
            aria-describedby="redeem-lookup-hint"
            class="h-12 w-full rounded-control border border-border-strong bg-surface pr-12 pl-10 text-base text-ink placeholder:text-ink-muted focus:border-focus focus:ring-2 focus:ring-focus/15 focus:outline-none"
          />
          <button
            v-if="queryText"
            type="button"
            aria-label="Очистить поиск"
            class="absolute top-1/2 right-0.5 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-control text-ink-muted hover:bg-surface-elevated hover:text-ink"
            @click="clearSearch"
          >
            <X class="h-4 w-4" />
          </button>
        </div>

        <UiButton type="submit" variant="primary" size="lg" :loading="searching" class="shrink-0">
          Найти
        </UiButton>
      </div>

      <p id="redeem-lookup-hint" class="mt-2 text-xs text-ink-secondary">
        Можно отсканировать QR-код или ввести последние цифры номера.
      </p>
      <p v-if="lookupError" role="alert" class="mt-3 text-sm text-status-danger">
        {{ lookupError }} Нажмите «Найти», чтобы повторить.
      </p>

      <!-- Static Code Phone Disambiguation (INV-3.4) -->
      <div
        v-if="lookupResult.requirePhoneForStaticCode"
        class="mt-4 rounded-control border border-status-warning-border bg-status-warning-bg p-4"
      >
        <div class="flex items-start gap-2.5">
          <Phone class="mt-0.5 h-4 w-4 shrink-0 text-status-warning" />
          <div class="min-w-0 flex-1">
            <p class="text-xs font-semibold text-status-warning">
              Общий статический промокод — подтвердите телефон пациента
            </p>
            <p class="mt-1 text-xs leading-relaxed text-ink">
              Код <strong class="font-mono">{{ lookupResult.query.toUpperCase() }}</strong> выдан
              нескольким участникам. Введите телефон пациента (или последние 4+ цифры), чтобы найти
              именно его сертификат.
            </p>
            <div class="mt-3 max-w-sm">
              <UiInput
                v-model="staticPhoneQuery"
                type="tel"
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
        <ShieldAlert class="mt-0.5 h-5 w-5 shrink-0 text-status-danger" />
        <div>
          <h2 class="text-sm font-semibold text-status-danger">
            Тестовый код — погашение запрещено
          </h2>
          <p class="mt-1 text-xs leading-relaxed text-ink">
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
      <!-- Empty Match -->
      <div
        v-if="lookupResult.matches.length === 0 && !searching"
        class="rounded-card border border-border bg-surface px-6 py-10 text-center"
      >
        <p class="text-sm font-semibold text-ink">Сертификат не найден</p>
        <p class="mt-1 text-xs text-ink-secondary">
          Проверьте правильность кода или введите последние 4–7 цифр номера телефона пациента.
        </p>
      </div>

      <!-- Active ISSUED Vouchers (Nearest Expiry First) -->
      <div v-if="activeMatches.length > 0" class="space-y-3">
        <div class="flex items-center justify-between">
          <h2 class="text-sm font-semibold text-ink">
            Действующие сертификаты ({{ activeMatches.length }})
          </h2>
          <span class="hidden text-xs text-ink-secondary sm:inline">Сначала истекающие</span>
        </div>

        <article
          v-for="item in activeMatches"
          :key="item.entitlementId"
          class="rounded-card border border-border bg-surface p-5"
        >
          <div class="flex flex-wrap items-start justify-between gap-4">
            <div class="min-w-0 basis-full sm:flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <UiBadge tone="success" dot size="md">Действует</UiBadge>
                <span class="font-mono text-sm font-semibold text-ink">{{ item.code }}</span>
                <UiBadge v-if="item.codeMode === 'STATIC'" tone="neutral" size="sm">
                  Общий код
                </UiBadge>
              </div>

              <h3 class="mt-2 text-base font-semibold text-ink">
                {{ formatPrizeHeading(item.prizeNominal, item.prizeTitle) }}
              </h3>

              <div
                class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-secondary"
              >
                <span class="font-medium text-ink">{{ item.customerName }}</span>
                <span class="tabular-nums">{{ item.phoneFormatted }}</span>
                <span>{{ item.campaignName }}</span>
              </div>
            </div>

            <div class="flex shrink-0 flex-wrap items-center gap-2">
              <UiButton variant="primary" size="lg" @click="openRedeemDialog(item)">
                <TicketCheck class="h-4 w-4" />
                <span>Погасить подарок</span>
              </UiButton>
              <NuxtLink
                v-if="isAdmin"
                :to="`/admin/leads/${item.leadOpaqueId}`"
                class="inline-flex h-11 items-center gap-1 rounded-control border border-border-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-elevated"
              >
                <span>Карточка</span>
                <ArrowUpRight class="h-3.5 w-3.5" />
              </NuxtLink>
            </div>
          </div>

          <!-- Frozen Terms Box -->
          <div
            class="mt-4 grid grid-cols-1 gap-2 rounded-control border border-border bg-canvas px-3.5 py-3 text-xs sm:grid-cols-2"
          >
            <p class="text-ink-secondary">
              <strong class="font-medium text-ink">Услуги:</strong> {{ item.eligibleServices }}
            </p>
            <p class="flex items-center gap-1.5 text-ink-secondary tabular-nums">
              <CalendarClock class="h-3.5 w-3.5 shrink-0 text-accent" />
              <span>
                <strong class="font-medium text-ink">Действует до:</strong>
                {{ item.expiresAtMsk }}
              </span>
            </p>
            <p class="text-ink-secondary">
              <strong class="font-medium text-ink">Условия:</strong>
              <template v-if="item.minCheckRub">
                при чеке от {{ formatRuNumber(item.minCheckRub) }} ₽,
              </template>
              {{ item.minAge }}+, {{ item.singleUse ? 'разовое применение' : 'многоразовый' }},
              {{ item.nonStackable ? 'не суммируется с другими акциями' : 'суммируется' }}
            </p>
            <p v-if="item.staffNote" class="text-ink-secondary">
              <strong class="font-medium text-ink">Заметка клиники:</strong> {{ item.staffNote }}
            </p>
          </div>
        </article>
      </div>

      <!-- Historical Vouchers (Collapsed if active exist) -->
      <div v-if="historicalMatches.length > 0" class="mt-5">
        <button
          type="button"
          class="flex w-full items-center justify-between rounded-control border border-border bg-surface px-4 py-2.5 text-xs font-medium text-ink-secondary hover:bg-canvas"
          @click="showHistorical = !showHistorical"
        >
          <span>
            Неактивные / архивные сертификаты по запросу ({{ historicalMatches.length }})
          </span>
          <ChevronUp v-if="showHistorical" class="h-4 w-4" />
          <ChevronDown v-else class="h-4 w-4" />
        </button>

        <div v-if="showHistorical" class="mt-2.5 space-y-2.5">
          <article
            v-for="item in historicalMatches"
            :key="item.entitlementId"
            class="rounded-card border border-border bg-surface/80 p-4"
          >
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-2">
                  <UiBadge :tone="statusMeta(item.status).tone" dot size="sm">
                    {{ statusMeta(item.status).label }}
                  </UiBadge>
                  <span class="font-mono text-xs font-semibold text-ink">{{ item.code }}</span>
                  <span class="text-xs text-ink-secondary">{{ item.campaignName }}</span>
                </div>
                <p class="mt-1.5 text-sm font-medium text-ink">
                  {{ formatPrizeHeading(item.prizeNominal, item.prizeTitle) }}
                </p>
                <p class="mt-1 text-xs text-ink-secondary tabular-nums">
                  {{ item.customerName }} · {{ item.phoneFormatted }}
                </p>

                <p
                  v-if="item.status === 'REDEEMED'"
                  class="mt-2 inline-flex items-center gap-1.5 text-xs text-ink-secondary"
                >
                  <CheckCircle2 class="h-3.5 w-3.5 text-ink-muted" />
                  <span>
                    Погашен {{ item.redeemedAtMsk }}
                    <template v-if="item.redeemedBy"> ({{ item.redeemedBy }})</template>
                    <template v-if="item.redemptionNote"> · «{{ item.redemptionNote }}»</template>
                  </span>
                </p>
                <p
                  v-else-if="item.status === 'EXPIRED'"
                  class="mt-2 inline-flex items-center gap-1.5 text-xs text-status-warning"
                >
                  <Clock class="h-3.5 w-3.5" />
                  <span>
                    Срок истёк {{ item.expiresAtMsk }}. Продление доступно администратору.
                  </span>
                </p>
                <p
                  v-else-if="item.status === 'VOIDED'"
                  class="mt-2 inline-flex items-center gap-1.5 text-xs text-status-danger"
                >
                  <AlertTriangle class="h-3.5 w-3.5" />
                  <span>Аннулирован{{ item.voidReason ? `: ${item.voidReason}` : '' }}</span>
                </p>
              </div>

              <NuxtLink
                v-if="isAdmin"
                :to="`/admin/leads/${item.leadOpaqueId}`"
                class="inline-flex h-8 shrink-0 items-center gap-1 rounded-control border border-border-strong bg-surface px-2.5 text-xs font-medium text-ink hover:bg-surface-elevated"
              >
                <span>Карточка</span>
                <ArrowUpRight class="h-3.5 w-3.5" />
              </NuxtLink>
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
        staticPhoneQuery.trim().length >= 4
      "
      class="mt-5"
    >
      <div
        v-if="lookupResult.matches.length === 0 && !searching"
        class="rounded-card border border-border bg-surface px-6 py-8 text-center"
      >
        <p class="text-sm font-semibold text-ink">Сертификат с этим кодом и телефоном не найден</p>
        <p class="mt-1 text-xs text-ink-secondary">
          Уточните номер телефона, который пациент указывал при участии в акции.
        </p>
      </div>

      <div v-else class="space-y-3">
        <article
          v-for="item in lookupResult.matches"
          :key="item.entitlementId"
          class="rounded-card border border-border bg-surface p-5 shadow-[var(--shadow-card)]"
        >
          <div class="flex flex-wrap items-start justify-between gap-4">
            <div class="min-w-0 basis-full sm:flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <UiBadge :tone="statusMeta(item.status).tone" dot size="md">
                  {{ statusMeta(item.status).label }}
                </UiBadge>
                <span class="font-mono text-sm font-semibold text-ink">{{ item.code }}</span>
              </div>
              <h3 class="mt-2 text-base font-semibold text-ink">
                {{ formatPrizeHeading(item.prizeNominal, item.prizeTitle) }}
              </h3>
              <p class="mt-1 text-xs text-ink-secondary tabular-nums">
                {{ item.customerName }} · {{ item.phoneFormatted }} · до {{ item.expiresAtMsk }}
              </p>
            </div>

            <UiButton
              v-if="item.status === 'ISSUED'"
              variant="primary"
              size="lg"
              @click="openRedeemDialog(item)"
            >
              <TicketCheck class="h-4 w-4" />
              <span>Погасить подарок</span>
            </UiButton>
          </div>
        </article>
      </div>
    </section>

    <!-- Collapsible My Shift Redemptions -->
    <section class="mt-8 rounded-card border border-border bg-surface">
      <button
        type="button"
        class="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left"
        @click="showShiftLog = !showShiftLog"
      >
        <div class="flex items-center gap-2">
          <History class="h-4 w-4 text-accent" />
          <span class="text-xs font-semibold text-ink">Мои погашения за смену (16 ч)</span>
          <span
            class="rounded-full bg-surface-elevated px-2 py-0.5 text-[11px] font-medium text-ink-secondary tabular-nums"
          >
            {{ shiftItems.length }}
          </span>
        </div>
        <ChevronUp v-if="showShiftLog" class="h-4 w-4 text-ink-secondary" />
        <ChevronDown v-else class="h-4 w-4 text-ink-secondary" />
      </button>

      <div v-if="showShiftLog" class="border-t border-border px-5 py-4">
        <p v-if="shiftLoading" class="text-xs text-ink-secondary">Загружаем историю смены…</p>
        <p v-else-if="shiftItems.length === 0" class="text-xs text-ink-secondary">
          За текущую смену вы ещё не погашали сертификаты.
        </p>
        <div v-else class="divide-y divide-surface-subtle text-xs">
          <div
            v-for="s in shiftItems"
            :key="s.entitlementId"
            class="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
          >
            <div class="min-w-0">
              <p class="font-medium text-ink">
                <span class="font-mono">{{ s.code }}</span> · {{ s.prizeNominal }} —
                {{ s.customerName }}
              </p>
              <p class="mt-0.5 text-[11px] text-ink-secondary">
                {{ s.campaignName }}
                <template v-if="s.note"> · {{ s.note }}</template>
              </p>
            </div>
            <span class="text-[11px] text-ink-secondary tabular-nums">{{ s.redeemedAtMsk }}</span>
          </div>
        </div>
      </div>
    </section>

    <!-- Atomic Redemption Confirmation Dialog -->
    <UiDialog
      :open="Boolean(redeemModalItem)"
      title="Подтверждение погашения подарка"
      description="Действие фиксируется в журнале клиники. Отменить погашение сможет только администратор."
      size="sm"
      @update:open="
        (val) => {
          if (!val) redeemModalItem = null
        }
      "
    >
      <div v-if="redeemModalItem" class="space-y-4">
        <div class="rounded-control border border-border bg-canvas p-3.5 text-xs">
          <p class="font-mono text-sm font-semibold text-ink">{{ redeemModalItem.code }}</p>
          <p class="mt-1 font-medium text-ink">
            {{ formatPrizeHeading(redeemModalItem.prizeNominal, redeemModalItem.prizeTitle) }}
          </p>
          <p class="mt-1 text-ink-secondary tabular-nums">
            {{ redeemModalItem.customerName }} · {{ redeemModalItem.phoneFormatted }}
          </p>
          <p class="mt-1 text-ink-secondary">Услуги: {{ redeemModalItem.eligibleServices }}</p>
        </div>

        <UiTextarea
          v-model="redeemNote"
          label="Заметка администратора (необязательно)"
          placeholder="Например: применён на визите у косметолога, номер чека SQNS…"
          :rows="2"
          :maxlength="400"
        />

        <p
          v-if="redeemError"
          role="alert"
          class="rounded-control border border-status-danger-border bg-status-danger-bg px-3 py-2 text-xs font-medium text-status-danger"
        >
          {{ redeemError }}
        </p>
      </div>

      <template #footer>
        <UiButton variant="secondary" size="sm" @click="redeemModalItem = null">Отмена</UiButton>
        <UiButton variant="primary" size="sm" :loading="redeeming" @click="confirmRedeem">
          Подтвердить погашение
        </UiButton>
      </template>
    </UiDialog>
  </AdminShell>
</template>
