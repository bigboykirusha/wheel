<script setup lang="ts">
import {
  ArrowLeft,
  CalendarClock,
  FileCheck2,
  Phone,
  Printer,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  TicketCheck,
  Trash2,
  XCircle,
} from '@lucide/vue'
import AdminShell from '~/components/admin/AdminShell.vue'
import UiBadge from '~/components/ui/UiBadge.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiDialog from '~/components/ui/UiDialog.vue'
import UiInput from '~/components/ui/UiInput.vue'
import UiSelect from '~/components/ui/UiSelect.vue'
import UiSkeleton from '~/components/ui/UiSkeleton.vue'
import UiTextarea from '~/components/ui/UiTextarea.vue'
import { extractApiErrorMessage } from '~/composables/useStaffAuth'
import { useToast } from '~/composables/useToast'
import { formatRuNumber } from '~~/shared/constants/presets'
import type { EntitlementEffectiveStatus, FollowUpStatus } from '~~/shared/constants/domain'
import {
  formatAuditActionRu,
  formatDeviceTypeRu,
  formatTelegramDeliveryStatusRu,
} from '~~/shared/domain/audit-labels'
import { formatMskDateYmd } from '~~/shared/domain/msk'

interface LeadDetailDTO {
  leadId: string
  opaqueId: string
  entitlementId: string
  campaignId: string
  campaignName: string
  campaignSlug: string
  campaignStatus: string
  customerName: string
  canonicalPhone: string
  phoneFormatted: string
  email: string
  messenger: string
  visitType: string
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
  followUpStatus: FollowUpStatus
  staffNote: string
  issuedAtMsk: string
  expiresAtMs: number
  expiresAtMsk: string
  originalExpiresAtMsk: string
  redeemedAtMsk: string | null
  redeemedBy: string | null
  redemptionNote: string | null
  voidedAtMsk: string | null
  voidedBy: string | null
  voidReason: string | null
  isErased: boolean
  erasedAtMsk: string | null
  attribution: {
    utmSource: string
    utmMedium: string
    utmCampaign: string
    entryUrl: string
    deviceType: string
  }
  consentSnapshot: {
    pdnAccepted: boolean
    marketingAccepted: boolean
    pdnConsentText: string
    marketingConsentText: string
    pdnConsentUrl: string
    privacyPolicyUrl: string
    advertisingConsentUrl: string
    policySha256: string
    capturedAtMsk: string
    ipAddress: string
    userAgent: string
  }
  deliveries: Array<{
    id: string
    eventType: string
    chatId: string
    status: string
    attemptCount: number
    maxAttempts: number
    sentAtMsk: string | null
    updatedAtMsk: string
    lastHttpStatus: number | null
    lastError: string | null
  }>
  audit: Array<{
    id: number
    category: string
    action: string
    actorName: string
    actorRole: string
    reason: string | null
    diff: Record<string, unknown> | null
    timestampMsk: string
  }>
}

definePageMeta({
  layout: false,
  middleware: ['staff-auth'],
})

const route = useRoute()
const opaqueId = computed(() => String(route.params.opaqueId || ''))
const toast = useToast()

const {
  data: res,
  pending: loading,
  error: loadError,
  refresh,
} = await useFetch<{ lead: LeadDetailDTO }>(() => `/api/admin/leads/${opaqueId.value}`, {
  headers: import.meta.server ? useRequestHeaders(['cookie']) : undefined,
})

const lead = computed(() => res.value?.lead ?? null)

useSeoMeta({
  title: () =>
    lead.value
      ? `${lead.value.customerName} · ${lead.value.code} — Re’Me Clinic`
      : 'Заявка — Re’Me Clinic',
})

// Follow-up editor
const followUpStatus = ref<FollowUpStatus>('NEW')
const staffNote = ref('')
const savingFollowUp = ref(false)

watch(
  lead,
  (val) => {
    if (!val) return
    followUpStatus.value = val.followUpStatus
    staffNote.value = val.staffNote
  },
  { immediate: true }
)

const followUpOptions = [
  { value: 'NEW', label: 'Новая заявка' },
  { value: 'CONTACTED', label: 'Связались с пациентом' },
  { value: 'BOOKED', label: 'Записан на приём' },
  { value: 'WON', label: 'Визит состоялся' },
  { value: 'LOST', label: 'Отказ / не актуально' },
]

// Action dialogs
const redeemOpen = ref(false)
const redeemNote = ref('')

const extendOpen = ref(false)
const extendDate = ref('')
const extendReason = ref('')

const voidOpen = ref(false)
const voidReason = ref('')

const unredeemOpen = ref(false)
const unredeemReason = ref('')

const consentOpen = ref(false)
const eraseOpen = ref(false)

const actionBusy = ref(false)
const retryingTg = ref(false)

function openExtend() {
  if (!lead.value) return
  const baseMs = Math.max(Date.now(), lead.value.expiresAtMs) + 14 * 86_400_000
  extendDate.value = formatMskDateYmd(baseMs)
  extendReason.value = ''
  extendOpen.value = true
}

async function saveFollowUp() {
  if (!lead.value || savingFollowUp.value) return
  savingFollowUp.value = true
  try {
    await $fetch(`/api/admin/leads/${lead.value.opaqueId}/followup`, {
      method: 'PATCH',
      body: {
        followUpStatus: followUpStatus.value,
        followUpNote: staffNote.value,
      },
    })
    toast.success('Статус и заметка сохранены')
    await refresh()
  } catch (err) {
    toast.error('Не удалось сохранить', extractApiErrorMessage(err))
  } finally {
    savingFollowUp.value = false
  }
}

async function handleRedeem() {
  if (!lead.value || actionBusy.value) return
  actionBusy.value = true
  try {
    await $fetch(`/api/admin/entitlements/${lead.value.entitlementId}/redeem`, {
      method: 'POST',
      body: { note: redeemNote.value.trim() },
    })
    redeemOpen.value = false
    redeemNote.value = ''
    toast.success('Сертификат погашен')
    await refresh()
  } catch (err) {
    toast.error('Не удалось погасить', extractApiErrorMessage(err))
  } finally {
    actionBusy.value = false
  }
}

async function handleExtend() {
  if (!lead.value || actionBusy.value) return
  if (extendReason.value.trim().length < 3) {
    toast.error('Укажите причину продления (минимум 3 символа)')
    return
  }
  actionBusy.value = true
  try {
    await $fetch(`/api/admin/entitlements/${lead.value.entitlementId}/extend`, {
      method: 'POST',
      body: {
        newExpiresDate: extendDate.value,
        reason: extendReason.value.trim(),
      },
    })
    extendOpen.value = false
    toast.success('Срок действия продлён', 'Исходная дата сохранена в истории условий.')
    await refresh()
  } catch (err) {
    toast.error('Не удалось продлить срок', extractApiErrorMessage(err))
  } finally {
    actionBusy.value = false
  }
}

async function handleVoid() {
  if (!lead.value || actionBusy.value) return
  if (voidReason.value.trim().length < 3) {
    toast.error('Укажите причину аннулирования (минимум 3 символа)')
    return
  }
  actionBusy.value = true
  try {
    await $fetch(`/api/admin/entitlements/${lead.value.entitlementId}/void`, {
      method: 'POST',
      body: { reason: voidReason.value.trim() },
    })
    voidOpen.value = false
    voidReason.value = ''
    toast.info('Сертификат аннулирован', 'Он больше не откроется в браузере пациента.')
    await refresh()
  } catch (err) {
    toast.error('Не удалось аннулировать', extractApiErrorMessage(err))
  } finally {
    actionBusy.value = false
  }
}

async function handleUnredeem() {
  if (!lead.value || actionBusy.value) return
  if (unredeemReason.value.trim().length < 3) {
    toast.error('Укажите причину отмены погашения (минимум 3 символа)')
    return
  }
  actionBusy.value = true
  try {
    await $fetch(`/api/admin/entitlements/${lead.value.entitlementId}/unredeem`, {
      method: 'POST',
      body: { reason: unredeemReason.value.trim() },
    })
    unredeemOpen.value = false
    unredeemReason.value = ''
    toast.success('Погашение отменено', 'Событие зафиксировано в журнале аудита.')
    await refresh()
  } catch (err) {
    toast.error('Не удалось отменить погашение', extractApiErrorMessage(err))
  } finally {
    actionBusy.value = false
  }
}

async function handleTelegramRetry() {
  if (!lead.value || retryingTg.value) return
  retryingTg.value = true
  const firstSend = lead.value.deliveries.length === 0
  try {
    const out = await $fetch<{ ok?: boolean; queued?: number }>(
      `/api/admin/leads/${lead.value.opaqueId}/telegram-retry`,
      { method: 'POST' }
    )
    toast.success(
      firstSend ? 'Отправка запущена' : 'Повторная отправка запущена',
      out.queued ? `Поставлено в очередь: ${out.queued}` : undefined
    )
    await refresh()
  } catch (err) {
    toast.error('Не удалось повторить отправку', extractApiErrorMessage(err))
  } finally {
    retryingTg.value = false
  }
}

async function handleEraseLead() {
  if (!lead.value || actionBusy.value) return
  actionBusy.value = true
  try {
    await $fetch(`/api/admin/leads/${lead.value.opaqueId}/erase`, {
      method: 'POST',
    })
    eraseOpen.value = false
    toast.info('Персональные данные удалены по 152-ФЗ', 'Открытые сертификаты аннулированы.')
    await refresh()
  } catch (err) {
    toast.error('Ошибка удаления ПДн', extractApiErrorMessage(err))
  } finally {
    actionBusy.value = false
  }
}

function printConsent() {
  if (import.meta.client) {
    window.print()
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
      return { label: 'Погашен', tone: 'neutral' as const }
    case 'EXPIRED':
      return { label: 'Истёк', tone: 'warning' as const }
    default:
      return { label: 'Аннулирован', tone: 'danger' as const }
  }
}
</script>

<template>
  <AdminShell active-section="leads" narrow>
    <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
      <NuxtLink
        to="/admin/leads"
        class="inline-flex min-h-11 items-center gap-1.5 text-body font-medium text-ink-secondary dense:min-h-9 [@media(hover:hover)]:hover:text-ink"
      >
        <ArrowLeft class="size-4" />
        <span>Все заявки</span>
      </NuxtLink>
    </div>

    <div v-if="loading" class="space-y-4">
      <div class="rounded-card border border-border bg-surface p-6">
        <UiSkeleton height-class="h-6" width-class="w-64" />
        <UiSkeleton class="mt-3" height-class="h-4" width-class="w-40" />
      </div>
    </div>

    <div
      v-else-if="loadError || !lead"
      class="rounded-card border border-border bg-surface p-8 text-center"
    >
      <p class="text-body-lg font-semibold text-ink">Заявка не найдена</p>
      <p class="mt-1 text-caption text-ink-secondary">
        Проверьте ссылку или вернитесь в общий список заявок.
      </p>
      <div class="mt-4">
        <NuxtLink
          to="/admin/leads"
          class="inline-flex min-h-11 items-center rounded-control bg-accent px-4 text-body font-medium text-accent-ink dense:min-h-9"
        >
          К списку заявок
        </NuxtLink>
      </div>
    </div>

    <div v-else class="space-y-5">
      <!-- 152-FZ Erased Notice -->
      <div
        v-if="lead.isErased"
        class="rounded-card border border-status-warning-border bg-status-warning-bg p-4 text-caption text-status-warning"
      >
        <p class="font-semibold">Персональные данные удалены по 152-ФЗ ({{ lead.erasedAtMsk }})</p>
        <p class="mt-1 text-ink">
          Контактные данные, заметки, IP/User-Agent и тексты уведомлений очищены. Сохранены только
          обезличенные статистические показатели и запись аудита.
        </p>
      </div>

      <!-- Contact + Certificate Header -->
      <section class="rounded-card border border-border bg-surface p-5">
        <div class="flex flex-wrap items-start justify-between gap-4">
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <h1 class="min-w-0 text-title font-semibold wrap-anywhere text-ink">
                {{ lead.customerName }}
              </h1>
              <UiBadge :tone="statusMeta(lead.status).tone" dot size="md">
                {{ statusMeta(lead.status).label }}
              </UiBadge>
            </div>

            <div class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-body wrap-anywhere">
              <a
                v-if="!lead.isErased && lead.canonicalPhone"
                :href="`tel:${lead.canonicalPhone}`"
                class="inline-flex min-h-11 items-center gap-1.5 font-medium text-accent tabular-nums dense:min-h-9 [@media(hover:hover)]:hover:underline"
              >
                <Phone class="size-4" />
                <span>{{ lead.phoneFormatted }}</span>
              </a>
              <span v-else class="text-ink-secondary">{{ lead.phoneFormatted }}</span>
              <span v-if="lead.email" class="text-caption text-ink-secondary">{{
                lead.email
              }}</span>
              <span v-if="lead.messenger" class="text-caption text-ink-secondary">
                Мессенджер: {{ lead.messenger }}
              </span>
              <span v-if="lead.visitType" class="text-caption text-ink-secondary">
                Визит: {{ lead.visitType }}
              </span>
            </div>

            <p class="mt-2 text-caption text-ink-secondary">
              Акция:
              <NuxtLink
                :to="`/admin/campaigns/${lead.campaignId}/edit`"
                class="font-medium text-ink [@media(hover:hover)]:hover:text-accent [@media(hover:hover)]:hover:underline"
              >
                {{ lead.campaignName }}
              </NuxtLink>
              · Выдан {{ lead.issuedAtMsk }}
            </p>
          </div>

          <div
            class="max-w-full rounded-control border border-border bg-canvas px-3.5 py-2 text-right wrap-anywhere"
          >
            <p class="text-caption text-ink-secondary">Код сертификата</p>
            <p class="font-mono text-body-lg font-semibold tracking-wider text-ink">
              {{ lead.code }}
            </p>
            <p class="text-caption text-ink-muted">
              {{ lead.codeMode === 'STATIC' ? 'Общий статический' : 'Индивидуальный' }}
            </p>
          </div>
        </div>
      </section>

      <!-- Frozen Terms & Audited Entitlement Controls -->
      <section class="rounded-card border border-border bg-surface p-5">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 class="text-body-lg font-semibold wrap-anywhere text-ink">
              {{ formatPrizeHeading(lead.prizeNominal, lead.prizeTitle) }}
            </h2>
            <p class="mt-0.5 text-caption text-ink-secondary">
              Условия зафиксированы на момент выдачи и не меняются при редактировании кампании.
            </p>
          </div>

          <!-- Audited Action Buttons -->
          <div v-if="!lead.isErased" class="flex flex-wrap items-center gap-2">
            <UiButton
              v-if="lead.status === 'ISSUED'"
              variant="primary"
              size="sm"
              @click="redeemOpen = true"
            >
              <TicketCheck class="size-4" />
              <span>Погасить</span>
            </UiButton>
            <UiButton
              v-if="lead.status === 'ISSUED' || lead.status === 'EXPIRED'"
              variant="secondary"
              size="sm"
              @click="openExtend"
            >
              <CalendarClock class="size-4" />
              <span>Продлить срок</span>
            </UiButton>
            <UiButton
              v-if="lead.status === 'ISSUED' || lead.status === 'EXPIRED'"
              variant="danger"
              size="sm"
              @click="voidOpen = true"
            >
              <XCircle class="size-4" />
              <span>Аннулировать</span>
            </UiButton>
            <UiButton
              v-if="lead.status === 'REDEEMED'"
              variant="secondary"
              size="sm"
              @click="unredeemOpen = true"
            >
              <RotateCcw class="size-4" />
              <span>Отменить погашение</span>
            </UiButton>
          </div>
        </div>

        <dl
          class="mt-4 grid grid-cols-1 gap-3 border-t border-border pt-4 text-body wrap-anywhere sm:grid-cols-2"
        >
          <div>
            <dt class="text-label text-ink-secondary">Доступные услуги</dt>
            <dd class="mt-0.5 font-medium text-ink">{{ lead.eligibleServices }}</dd>
          </div>
          <div>
            <dt class="text-label text-ink-secondary">Действует до (МСК)</dt>
            <dd class="mt-0.5 font-medium text-ink tabular-nums">
              {{ lead.expiresAtMsk }}
              <span
                v-if="lead.originalExpiresAtMsk !== lead.expiresAtMsk"
                class="block text-caption font-normal text-ink-secondary"
              >
                Исходно: {{ lead.originalExpiresAtMsk }}
              </span>
            </dd>
          </div>
          <div>
            <dt class="text-label text-ink-secondary">Ограничения</dt>
            <dd class="mt-0.5 text-ink">
              <template v-if="lead.minCheckRub">
                Чек от {{ formatRuNumber(lead.minCheckRub) }} ₽,
              </template>
              {{ lead.minAge }}+, {{ lead.singleUse ? 'разовое применение' : 'многоразовый' }},
              {{ lead.nonStackable ? 'не суммируется' : 'суммируется' }}
            </dd>
          </div>
          <div v-if="lead.redeemedAtMsk">
            <dt class="text-label text-ink-secondary">Погашение</dt>
            <dd class="mt-0.5 text-ink tabular-nums">
              {{ lead.redeemedAtMsk }} ({{ lead.redeemedBy || 'сотрудник' }})
              <span v-if="lead.redemptionNote" class="block text-ink-secondary">
                «{{ lead.redemptionNote }}»
              </span>
            </dd>
          </div>
          <div v-if="lead.voidedAtMsk">
            <dt class="text-label text-ink-secondary">Аннулирование</dt>
            <dd class="mt-0.5 text-status-danger tabular-nums">
              {{ lead.voidedAtMsk }} ({{ lead.voidedBy || 'администратор' }})
              <span v-if="lead.voidReason" class="block text-ink"
                >Причина: {{ lead.voidReason }}</span
              >
            </dd>
          </div>
        </dl>
      </section>

      <!-- 2-Column Grid: Follow-up & Attribution / Telegram -->
      <div class="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <!-- Follow-up -->
        <section class="rounded-card border border-border bg-surface p-5">
          <h2 class="text-body-lg font-semibold text-ink">Обработка заявки</h2>
          <div class="mt-3 space-y-3">
            <UiSelect
              v-model="followUpStatus"
              label="Этап работы"
              :options="followUpOptions"
              :disabled="lead.isErased"
            />
            <UiTextarea
              v-model="staffNote"
              label="Внутренняя заметка клиники"
              placeholder="Договорились о записи на четверг, уточнить удобное время…"
              :rows="3"
              :maxlength="1000"
              :disabled="lead.isErased"
              hint="Не вносите медицинские диагнозы и клинические сведения (152-ФЗ)."
            />
            <UiButton
              variant="secondary"
              size="sm"
              :disabled="lead.isErased"
              :loading="savingFollowUp"
              @click="saveFollowUp"
            >
              Сохранить изменения
            </UiButton>
          </div>
        </section>

        <!-- Telegram Deliveries + Attribution -->
        <div class="min-w-0 space-y-5">
          <section class="rounded-card border border-border bg-surface p-5">
            <div class="flex items-center justify-between gap-2">
              <h2 class="text-body-lg font-semibold text-ink">Доставка в Telegram</h2>
              <UiButton
                v-if="!lead.isErased"
                variant="secondary"
                size="sm"
                :loading="retryingTg"
                @click="handleTelegramRetry"
              >
                <RefreshCw class="size-4" />
                <span>{{ lead.deliveries.length ? 'Повторить' : 'Отправить' }}</span>
              </UiButton>
            </div>

            <div v-if="lead.deliveries.length === 0" class="mt-3 text-caption text-ink-secondary">
              Уведомления Telegram не формировались (канал был отключён или без Chat ID).
            </div>
            <div v-else class="mt-3 divide-y divide-surface-subtle text-caption">
              <div v-for="d in lead.deliveries" :key="d.id" class="py-2.5 first:pt-0 last:pb-0">
                <div class="flex items-center justify-between gap-2">
                  <span class="font-mono text-caption text-ink">Чат {{ d.chatId }}</span>
                  <UiBadge :tone="formatTelegramDeliveryStatusRu(d.status).tone" size="sm">
                    {{ formatTelegramDeliveryStatusRu(d.status).label }}
                  </UiBadge>
                </div>
                <p class="mt-1 text-caption text-ink-secondary tabular-nums">
                  Обновлено: {{ d.updatedAtMsk }} · попыток: {{ d.attemptCount }} из
                  {{ d.maxAttempts }}
                </p>
                <p v-if="d.lastError" class="mt-1 text-caption wrap-anywhere text-status-danger">
                  {{ d.lastError }}
                </p>
              </div>
            </div>
          </section>

          <section class="rounded-card border border-border bg-surface p-5">
            <h2 class="text-body-lg font-semibold text-ink">Откуда пришёл участник</h2>
            <dl class="mt-3 grid grid-cols-2 gap-2.5 text-body wrap-anywhere">
              <div>
                <dt class="text-label text-ink-secondary">Источник</dt>
                <dd class="font-medium text-ink">
                  {{
                    lead.attribution.utmSource === 'direct'
                      ? 'Прямой переход'
                      : lead.attribution.utmSource
                  }}
                </dd>
              </div>
              <div>
                <dt class="text-label text-ink-secondary">Канал</dt>
                <dd class="font-medium text-ink">{{ lead.attribution.utmMedium }}</dd>
              </div>
              <div>
                <dt class="text-label text-ink-secondary">Рекламная кампания</dt>
                <dd class="font-medium text-ink">{{ lead.attribution.utmCampaign }}</dd>
              </div>
              <div>
                <dt class="text-label text-ink-secondary">Устройство</dt>
                <dd class="font-medium text-ink">
                  {{ formatDeviceTypeRu(lead.attribution.deviceType) }}
                </dd>
              </div>
            </dl>
          </section>
        </div>
      </div>

      <section class="border-t border-border pt-4">
        <h2 class="mb-3 text-body-lg font-semibold text-ink">Персональные данные</h2>
        <div class="flex flex-wrap items-center gap-2">
          <UiButton variant="secondary" size="sm" @click="consentOpen = true">
            <FileCheck2 class="size-4" />
            <span>Подтверждение согласия</span>
          </UiButton>
          <UiButton v-if="!lead.isErased" variant="danger" size="sm" @click="eraseOpen = true">
            <Trash2 class="size-4" />
            <span>Удалить персональные данные</span>
          </UiButton>
        </div>
      </section>

      <!-- Audit Trail Slice -->
      <section class="rounded-card border border-border bg-surface p-5">
        <h2 class="text-body-lg font-semibold text-ink">Журнал действий по сертификату</h2>
        <p v-if="lead.audit.length === 0" class="mt-2 text-caption text-ink-secondary">
          Событий по этому сертификату пока нет.
        </p>
        <div v-else class="mt-3 divide-y divide-surface-subtle text-caption">
          <div
            v-for="a in lead.audit"
            :key="a.id"
            class="flex flex-wrap items-start justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
          >
            <div>
              <p class="font-medium text-ink">
                <span class="text-accent">{{ formatAuditActionRu(a.action) }}</span> ·
                {{ a.actorName }}
              </p>
              <p v-if="a.reason" class="mt-0.5 text-ink-secondary">Причина: {{ a.reason }}</p>
            </div>
            <span class="text-caption text-ink-secondary tabular-nums">{{ a.timestampMsk }}</span>
          </div>
        </div>
      </section>
    </div>

    <!-- Redeem Dialog -->
    <UiDialog v-model:open="redeemOpen" title="Погасить сертификат" size="sm">
      <UiTextarea
        v-model="redeemNote"
        label="Заметка администратора (необязательно)"
        placeholder="Например: применён на процедуре Bellarti"
        :rows="2"
      />
      <template #footer>
        <UiButton variant="secondary" size="lg" @click="redeemOpen = false">Отмена</UiButton>
        <UiButton variant="primary" size="lg" :loading="actionBusy" @click="handleRedeem">
          Погасить
        </UiButton>
      </template>
    </UiDialog>

    <!-- Extend Dialog -->
    <UiDialog
      v-model:open="extendOpen"
      title="Продлить срок действия"
      description="Новый срок действует включительно до 23:59 МСК выбранной даты. Требуется причина для аудита."
      size="sm"
    >
      <div class="space-y-3">
        <UiInput v-model="extendDate" type="date" label="Новая дата окончания (МСК)" size="md" />
        <UiTextarea
          v-model="extendReason"
          label="Причина продления *"
          placeholder="Например: перенос записи пациента по просьбе"
          :rows="2"
        />
      </div>
      <template #footer>
        <UiButton variant="secondary" size="lg" @click="extendOpen = false">Отмена</UiButton>
        <UiButton variant="primary" size="lg" :loading="actionBusy" @click="handleExtend">
          Продлить срок
        </UiButton>
      </template>
    </UiDialog>

    <!-- Void Dialog -->
    <UiDialog
      v-model:open="voidOpen"
      title="Аннулировать сертификат"
      description="Остаток тиража не возвращается, повторное участие по номеру не открывается, а сертификат перестанет отображаться у пациента."
      size="sm"
    >
      <UiTextarea
        v-model="voidReason"
        label="Причина аннулирования *"
        placeholder="Например: дублирующее обращение или ошибка участия"
        :rows="2"
      />
      <template #footer>
        <UiButton variant="secondary" size="lg" @click="voidOpen = false">Отмена</UiButton>
        <UiButton variant="danger" size="lg" :loading="actionBusy" @click="handleVoid">
          Аннулировать
        </UiButton>
      </template>
    </UiDialog>

    <!-- Unredeem Dialog -->
    <UiDialog
      v-model:open="unredeemOpen"
      title="Отменить погашение"
      description="Сертификат вернётся в статус «Действует» (или «Истёк», если срок уже прошёл). Событие записывается в журнал аудита."
      size="sm"
    >
      <UiTextarea
        v-model="unredeemReason"
        label="Причина отмены погашения *"
        placeholder="Например: ошибочное погашение не того сертификата"
        :rows="2"
      />
      <template #footer>
        <UiButton variant="secondary" size="lg" @click="unredeemOpen = false">Отмена</UiButton>
        <UiButton variant="primary" size="lg" :loading="actionBusy" @click="handleUnredeem">
          Отменить погашение
        </UiButton>
      </template>
    </UiDialog>

    <!-- 152-FZ / 156-FZ Consent Proof Dialog -->
    <UiDialog
      v-model:open="consentOpen"
      title="Доказательство согласия (152-ФЗ / 156-ФЗ)"
      size="md"
    >
      <div v-if="lead" class="consent-proof space-y-3 text-caption">
        <div class="rounded-control border border-border bg-canvas p-4 space-y-2">
          <div class="flex items-center justify-between gap-2">
            <span class="text-ink-secondary">Согласие на обработку ПДн (152-ФЗ)</span>
            <UiBadge :tone="lead.consentSnapshot.pdnAccepted ? 'success' : 'danger'" size="sm">
              {{ lead.consentSnapshot.pdnAccepted ? 'Получено' : 'Нет' }}
            </UiBadge>
          </div>
          <p v-if="lead.consentSnapshot.pdnConsentText" class="text-ink-secondary">
            {{ lead.consentSnapshot.pdnConsentText }}
          </p>
          <div class="flex items-center justify-between gap-2">
            <span class="text-ink-secondary">Согласие на рекламные сообщения</span>
            <UiBadge
              :tone="lead.consentSnapshot.marketingAccepted ? 'success' : 'neutral'"
              size="sm"
            >
              {{ lead.consentSnapshot.marketingAccepted ? 'Получено' : 'Не дано' }}
            </UiBadge>
          </div>
          <p v-if="lead.consentSnapshot.marketingConsentText" class="text-ink-secondary">
            {{ lead.consentSnapshot.marketingConsentText }}
          </p>
          <div class="border-t border-border pt-2 space-y-1">
            <p><strong>Дата фиксации (МСК):</strong> {{ lead.consentSnapshot.capturedAtMsk }}</p>
            <p>
              <strong>ID заявки:</strong> <span class="font-mono">{{ lead.opaqueId }}</span>
            </p>
            <p>
              <strong>Код сертификата:</strong> <span class="font-mono">{{ lead.code }}</span>
            </p>
            <p><strong>IP-адрес:</strong> {{ lead.consentSnapshot.ipAddress }}</p>
            <p class="break-all">
              <strong>User-Agent:</strong> {{ lead.consentSnapshot.userAgent }}
            </p>
            <p class="break-all">
              <strong>SHA-256 реквизитов согласий и условий акции:</strong>
              <span class="font-mono">{{ lead.consentSnapshot.policySha256 }}</span>
            </p>
            <p class="break-all">
              <strong>Согласие ПДн:</strong> {{ lead.consentSnapshot.pdnConsentUrl }}
            </p>
            <p class="break-all">
              <strong>Политика конфиденциальности:</strong>
              {{ lead.consentSnapshot.privacyPolicyUrl }}
            </p>
            <p class="break-all">
              <strong>Рекламное согласие:</strong> {{ lead.consentSnapshot.advertisingConsentUrl }}
            </p>
          </div>
        </div>
      </div>

      <template #footer>
        <UiButton variant="secondary" size="lg" class="no-print" @click="consentOpen = false">
          Закрыть
        </UiButton>
        <UiButton variant="primary" size="lg" class="no-print" @click="printConsent">
          <Printer class="size-4" />
          <span>Печать / PDF</span>
        </UiButton>
      </template>
    </UiDialog>

    <!-- Single-Lead 152-FZ Erasure Dialog -->
    <UiDialog
      v-model:open="eraseOpen"
      title="Удалить персональные данные по 152-ФЗ?"
      description="Действие необратимо. Все открытые сертификаты этой заявки будут аннулированы, контактные данные и тексты Telegram-сообщений будут полностью очищены."
      size="sm"
    >
      <div
        class="rounded-control border border-status-danger-border bg-status-danger-bg p-3 text-caption text-status-danger"
      >
        <div class="flex items-start gap-2">
          <ShieldAlert class="mt-0.5 size-4 shrink-0" />
          <span>
            Будут удалены имя, телефон, email, заметки, IP/User-Agent и очищена очередь Telegram.
            Обезличенная запись в журнале аудита сохранится.
          </span>
        </div>
      </div>
      <template #footer>
        <UiButton variant="secondary" size="lg" @click="eraseOpen = false">Отмена</UiButton>
        <UiButton variant="danger" size="lg" :loading="actionBusy" @click="handleEraseLead">
          Удалить ПДн безвозвратно
        </UiButton>
      </template>
    </UiDialog>
  </AdminShell>
</template>

<style>
@media print {
  body:has(.consent-proof) > :not(:has(.consent-proof)) {
    display: none !important;
  }

  body:has(.consent-proof) {
    overflow: visible !important;
  }

  [role='dialog']:has(.consent-proof) {
    position: static;
    display: block;
    width: auto;
    max-width: none;
    max-height: none;
    overflow: visible;
    translate: none;
    border: 0;
    box-shadow: none;
  }

  [role='dialog']:has(.consent-proof) :is([data-dialog-close], :has(> .no-print)) {
    display: none;
  }

  [role='dialog'] :has(> .consent-proof) {
    overflow: visible;
  }
}
</style>
