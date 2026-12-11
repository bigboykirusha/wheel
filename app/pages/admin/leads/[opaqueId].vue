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
import { formatPrizeHeading, formatRuNumber } from '~~/shared/constants/presets'
import type { EntitlementEffectiveStatus, FollowUpStatus } from '~~/shared/constants/domain'
import { mediumName, placementName } from '~~/shared/constants/placements'
import {
  formatAuditActionRu,
  formatDeviceTypeRu,
  formatTelegramDeliveryStatusRu,
} from '~~/shared/domain/audit-labels'
import { formatEntitlementStatusRu } from '~~/shared/domain/entitlement-state'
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
    marketingChangedAtMsk: string | null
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

const returnQueue = useLeadQueueReturn()
onBeforeRouteLeave((to) => {
  if (to.name !== 'admin-leads') returnQueue.value = null
})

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
  headers: import.meta.server
    ? useRequestHeaders(['cookie', 'host', 'x-forwarded-for', 'x-real-ip'])
    : undefined,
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
let lastSyncedFollowUp: { opaqueId: string; status: FollowUpStatus; note: string } | null = null

watch(
  lead,
  (val) => {
    if (!val) return
    const switchingLead = lastSyncedFollowUp?.opaqueId !== val.opaqueId
    const dirty =
      lastSyncedFollowUp !== null &&
      (followUpStatus.value !== lastSyncedFollowUp.status ||
        staffNote.value !== lastSyncedFollowUp.note)
    if (switchingLead || !dirty) {
      followUpStatus.value = val.followUpStatus
      staffNote.value = val.staffNote
      lastSyncedFollowUp = {
        opaqueId: val.opaqueId,
        status: val.followUpStatus,
        note: val.staffNote,
      }
    }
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
    lastSyncedFollowUp = {
      opaqueId: lead.value.opaqueId,
      status: followUpStatus.value,
      note: staffNote.value,
    }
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
  try {
    const out = await $fetch<{
      ok?: boolean
      processed?: number
      sent?: number
      failed?: number
      rescheduled?: number
    }>(`/api/admin/leads/${lead.value.opaqueId}/telegram-retry`, { method: 'POST' })
    if ((out.failed ?? 0) > 0 && (out.sent ?? 0) === 0) {
      toast.error(
        'Не удалось отправить уведомление в Telegram',
        'Проверьте токен бота и ID чата в настройках.'
      )
    } else if ((out.failed ?? 0) > 0) {
      toast.error(
        'Не все чаты получили уведомление',
        `Отправлено: ${out.sent ?? 0}, ошибок: ${out.failed ?? 0}.`
      )
    } else if ((out.sent ?? 0) > 0) {
      toast.success('Уведомление отправлено в Telegram')
    } else if ((out.rescheduled ?? 0) > 0) {
      toast.info('Отправка поставлена в очередь', 'Повторная попытка выполнится автоматически.')
    } else {
      toast.info('Нет ожидающих уведомлений для отправки')
    }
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
    toast.info('Персональные данные удалены по 152‑ФЗ', 'Открытые сертификаты аннулированы.')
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

/** Erasure scrubs free text to a marker; show it in words, not as a technical token. */
function humanReason(reason: string | null | undefined): string {
  return reason === '[ERASED]' ? 'удалена вместе с персональными данными' : reason || ''
}
</script>

<template>
  <AdminShell active-section="leads">
    <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
      <NuxtLink
        to="/admin/leads"
        class="inline-flex min-h-11 items-center gap-1.5 text-body font-medium text-ink-secondary dense:min-h-9 hover:text-ink"
      >
        <ArrowLeft aria-hidden="true" class="size-4" />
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
      <p class="mt-1 text-label text-ink-secondary">
        Проверьте ссылку или вернитесь в общий список заявок.
      </p>
      <div class="mt-4">
        <UiButton to="/admin/leads">К списку заявок</UiButton>
      </div>
    </div>

    <!-- Two columns from lg: the lead and its certificate on the left, channel details on the right;
         the action log runs full width. DOM order equals reading order on a phone. -->
    <div
      v-else
      class="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,22rem)] lg:items-start"
    >
      <!-- 152-FZ Erased Notice -->
      <div
        v-if="lead.isErased"
        class="rounded-card border lg:col-span-2 border-status-warning-border bg-status-warning-bg p-4 text-label text-status-warning"
      >
        <p class="font-semibold">Персональные данные удалены по 152‑ФЗ ({{ lead.erasedAtMsk }})</p>
        <p class="mt-1 text-ink">
          Контактные данные, заметки, IP/User-Agent и тексты уведомлений очищены. Сохранены только
          обезличенные статистические показатели и запись аудита.
        </p>
      </div>

      <div class="min-w-0 space-y-5">
        <!-- Contact + Certificate Header -->
        <section class="rounded-card border border-border bg-surface p-5">
          <div class="flex flex-wrap items-start justify-between gap-4">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <h1 class="min-w-0 text-title font-semibold wrap-anywhere text-ink">
                  {{ lead.customerName }}
                </h1>
                <UiBadge :tone="formatEntitlementStatusRu(lead.status).tone" dot size="md">
                  {{ formatEntitlementStatusRu(lead.status).label }}
                </UiBadge>
              </div>

              <div
                class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-body wrap-anywhere"
              >
                <a
                  v-if="!lead.isErased && lead.canonicalPhone"
                  :href="`tel:${lead.canonicalPhone}`"
                  class="inline-flex min-h-11 items-center gap-1.5 font-medium text-accent tabular-nums dense:min-h-9 hover:underline"
                >
                  <Phone aria-hidden="true" class="size-4" />
                  <span>{{ lead.phoneFormatted }}</span>
                </a>
                <span v-else class="text-ink-secondary">{{ lead.phoneFormatted }}</span>
                <span v-if="lead.email" class="text-label text-ink-secondary">{{
                  lead.email
                }}</span>
                <span v-if="lead.messenger" class="text-label text-ink-secondary">
                  Мессенджер: {{ lead.messenger }}
                </span>
                <span v-if="lead.visitType" class="text-label text-ink-secondary">
                  Визит: {{ lead.visitType }}
                </span>
              </div>

              <p class="mt-2 text-label text-ink-secondary">
                Акция:
                <NuxtLink
                  :to="`/admin/campaigns/${lead.campaignId}/edit`"
                  class="font-medium text-ink hover:text-accent hover:underline"
                >
                  {{ lead.campaignName }}
                </NuxtLink>
                · Выдан {{ lead.issuedAtMsk }}
              </p>
            </div>

            <div
              class="max-w-full rounded-control bg-surface-subtle px-3.5 py-2 text-right wrap-anywhere"
            >
              <p class="text-label text-ink-secondary">Код сертификата</p>
              <p class="font-mono text-body-lg font-semibold tracking-wider text-ink">
                {{ lead.code }}
              </p>
              <p class="text-label text-ink-secondary">
                {{ lead.codeMode === 'STATIC' ? 'Общий статический' : 'Индивидуальный' }}
              </p>
            </div>
          </div>
        </section>

        <!-- Frozen Terms & Audited Entitlement Controls -->
        <section class="rounded-card border border-border bg-surface p-5">
          <!-- Actions always sit under the prize, whatever the status, so the eye finds them. -->
          <div class="flex flex-col items-start gap-3">
            <div>
              <h2 class="text-body-lg font-semibold wrap-anywhere text-ink">
                {{ formatPrizeHeading(lead.prizeNominal, lead.prizeTitle) }}
              </h2>
              <p class="mt-0.5 text-label text-ink-secondary">
                Условия зафиксированы на момент выдачи и не меняются при редактировании акции.
              </p>
            </div>

            <!-- Audited actions. Phones: «Погасить» across the card, then two equal halves. -->
            <div
              v-if="!lead.isErased"
              class="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center"
            >
              <UiButton
                v-if="lead.status === 'ISSUED'"
                variant="primary"
                size="sm"
                class="max-sm:col-span-2"
                @click="redeemOpen = true"
              >
                <TicketCheck aria-hidden="true" class="size-4" />
                <span>Погасить</span>
              </UiButton>
              <UiButton
                v-if="lead.status === 'ISSUED' || lead.status === 'EXPIRED'"
                variant="secondary"
                size="sm"
                @click="openExtend"
              >
                <CalendarClock aria-hidden="true" class="size-4" />
                <!-- A phone half-width cell fits «Продлить»; the name stays «Продлить срок». -->
                <span>Продлить<span class="max-sm:sr-only"> срок</span></span>
              </UiButton>
              <UiButton
                v-if="lead.status === 'ISSUED' || lead.status === 'EXPIRED'"
                variant="danger-quiet"
                size="sm"
                @click="voidOpen = true"
              >
                <XCircle aria-hidden="true" class="size-4" />
                <span>Аннулировать</span>
              </UiButton>
              <UiButton
                v-if="lead.status === 'REDEEMED'"
                variant="secondary"
                size="sm"
                class="max-sm:col-span-2"
                @click="unredeemOpen = true"
              >
                <RotateCcw aria-hidden="true" class="size-4" />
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
              <dt class="text-label text-ink-secondary">
                {{ lead.status === 'EXPIRED' ? 'Истёк' : 'Действует до' }}
              </dt>
              <dd class="mt-0.5 font-medium text-ink tabular-nums">
                {{ lead.expiresAtMsk }}
                <span
                  v-if="lead.originalExpiresAtMsk !== lead.expiresAtMsk"
                  class="block text-label font-normal text-ink-secondary"
                >
                  Исходно: {{ lead.originalExpiresAtMsk }}
                </span>
              </dd>
            </div>
            <div>
              <dt class="text-label text-ink-secondary">Ограничения</dt>
              <dd class="mt-0.5 text-ink">
                <template v-if="lead.minCheckRub"
                  >Чек от {{ formatRuNumber(lead.minCheckRub) }} ₽ · </template
                >{{ lead.minAge }}+ · {{ lead.singleUse ? 'разовое применение' : 'многоразовый' }} ·
                {{ lead.nonStackable ? 'не\u00A0суммируется' : 'суммируется' }}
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
              <!-- The badge carries the status colour; the event's facts stay ink. -->
              <dd class="mt-0.5 text-ink tabular-nums">
                {{ lead.voidedAtMsk }} ({{ lead.voidedBy || 'администратор' }})
                <span v-if="lead.voidReason" class="block text-ink"
                  >Причина: {{ humanReason(lead.voidReason) }}</span
                >
              </dd>
            </div>
          </dl>
        </section>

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
              hint="Не вносите медицинские диагнозы и клинические сведения (152‑ФЗ)."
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
      </div>

      <!-- Telegram Deliveries + Attribution + Personal data -->
      <aside class="min-w-0 space-y-5" aria-label="Каналы и персональные данные">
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
              <RefreshCw aria-hidden="true" class="size-4" />
              <span>{{ lead.deliveries.length ? 'Повторить' : 'Отправить' }}</span>
            </UiButton>
          </div>

          <div v-if="lead.deliveries.length === 0" class="mt-3 text-label text-ink-secondary">
            Уведомления Telegram не формировались (канал был отключён или без Chat ID).
          </div>
          <div v-else class="mt-3 divide-y divide-surface-subtle text-label">
            <div v-for="d in lead.deliveries" :key="d.id" class="py-2.5 first:pt-0 last:pb-0">
              <div class="flex items-center justify-between gap-2">
                <span class="font-mono text-label text-ink">Чат {{ d.chatId }}</span>
                <UiBadge :tone="formatTelegramDeliveryStatusRu(d.status).tone" size="sm">
                  {{ formatTelegramDeliveryStatusRu(d.status).label }}
                </UiBadge>
              </div>
              <p class="mt-1 text-label text-ink-secondary tabular-nums">
                Обновлено: {{ d.updatedAtMsk }} · попыток: {{ d.attemptCount }} из
                {{ d.maxAttempts }}
              </p>
              <p v-if="d.lastError" class="mt-1 text-label wrap-anywhere text-status-danger">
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
                {{ placementName(lead.attribution.utmSource) }}
              </dd>
            </div>
            <div>
              <dt class="text-label text-ink-secondary">Канал</dt>
              <dd class="font-medium text-ink">{{ mediumName(lead.attribution.utmMedium) }}</dd>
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

        <section class="rounded-card border border-border bg-surface p-5">
          <h2 class="mb-3 text-body-lg font-semibold text-ink">Персональные данные</h2>
          <div class="flex flex-wrap items-center gap-2">
            <UiButton variant="secondary" size="sm" @click="consentOpen = true">
              <FileCheck2 aria-hidden="true" class="size-4" />
              <span>Подтверждение согласия</span>
            </UiButton>
            <UiButton
              v-if="!lead.isErased"
              variant="danger-quiet"
              size="sm"
              @click="eraseOpen = true"
            >
              <Trash2 aria-hidden="true" class="size-4" />
              <span>Удалить персональные данные</span>
            </UiButton>
          </div>
        </section>
      </aside>

      <!-- Audit Trail Slice -->
      <section class="rounded-card border border-border bg-surface p-5 lg:col-span-2">
        <h2 class="text-body-lg font-semibold text-ink">Журнал действий по сертификату</h2>
        <p v-if="lead.audit.length === 0" class="mt-2 text-label text-ink-secondary">
          Событий по этому сертификату пока нет.
        </p>
        <div v-else class="mt-3 divide-y divide-surface-subtle text-label">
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
              <p v-if="a.reason" class="mt-0.5 text-ink-secondary">
                Причина: {{ humanReason(a.reason) }}
              </p>
            </div>
            <span class="text-label text-ink-secondary tabular-nums">{{ a.timestampMsk }}</span>
          </div>
        </div>
      </section>
    </div>

    <!-- Redeem Dialog -->
    <UiDialog v-model:open="redeemOpen" title="Погасить сертификат" size="sm">
      <UiTextarea
        v-model="redeemNote"
        label="Заметка администратора"
        optional-label="необязательно"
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
      <form id="extend-entitlement-form" class="space-y-3" @submit.prevent="handleExtend">
        <UiInput
          v-model="extendDate"
          type="date"
          :min="formatMskDateYmd(Math.max(Date.now(), (lead?.expiresAtMs ?? 0) + 86_400_000))"
          :max="formatMskDateYmd(Date.now() + 366 * 86_400_000)"
          label="Новая дата окончания (МСК)"
          hint="Позже текущего срока, не дальше года вперёд"
          size="md"
        />
        <UiTextarea
          v-model="extendReason"
          label="Причина продления"
          required
          placeholder="Например: перенос записи пациента по просьбе"
          :rows="2"
        />
      </form>
      <template #footer>
        <UiButton variant="secondary" size="lg" @click="extendOpen = false">Отмена</UiButton>
        <UiButton
          form="extend-entitlement-form"
          type="submit"
          variant="primary"
          size="lg"
          :loading="actionBusy"
        >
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
        label="Причина аннулирования"
        required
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
        label="Причина отмены погашения"
        required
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
    <UiDialog v-model:open="consentOpen" title="Подтверждение согласия" size="md">
      <div v-if="lead" class="consent-proof space-y-2.5 text-label">
        <div class="flex items-center justify-between gap-2">
          <span class="text-ink-secondary">Согласие на обработку ПДн (152‑ФЗ)</span>
          <UiBadge :tone="lead.consentSnapshot.pdnAccepted ? 'success' : 'danger'" size="sm">
            {{ lead.consentSnapshot.pdnAccepted ? 'Получено' : 'Нет' }}
          </UiBadge>
        </div>
        <p v-if="lead.consentSnapshot.pdnConsentText" class="text-ink-secondary">
          {{ lead.consentSnapshot.pdnConsentText }}
        </p>
        <div class="flex items-center justify-between gap-2">
          <span class="text-ink-secondary">Согласие на рекламные сообщения</span>
          <UiBadge :tone="lead.consentSnapshot.marketingAccepted ? 'success' : 'neutral'" size="sm">
            {{ lead.consentSnapshot.marketingAccepted ? 'Получено' : 'Не дано' }}
          </UiBadge>
        </div>
        <p v-if="lead.consentSnapshot.marketingConsentText" class="text-ink-secondary">
          {{ lead.consentSnapshot.marketingConsentText }}
        </p>
        <p v-if="lead.consentSnapshot.marketingChangedAtMsk" class="text-ink-secondary">
          {{
            lead.consentSnapshot.marketingAccepted
              ? 'Дано на сертификате'
              : 'Отозвано на сертификате'
          }}
          {{ lead.consentSnapshot.marketingChangedAtMsk }} МСК
        </p>
        <div class="space-y-1 border-t border-border pt-2.5">
          <p><strong>Дата фиксации (МСК):</strong> {{ lead.consentSnapshot.capturedAtMsk }}</p>
          <p>
            <strong>ID заявки:</strong> <span class="font-mono">{{ lead.opaqueId }}</span>
          </p>
          <p>
            <strong>Код сертификата:</strong> <span class="font-mono">{{ lead.code }}</span>
          </p>
          <p><strong>IP-адрес:</strong> {{ lead.consentSnapshot.ipAddress }}</p>
          <p class="break-all"><strong>User-Agent:</strong> {{ lead.consentSnapshot.userAgent }}</p>
          <p class="break-all">
            <strong>SHA-256 реквизитов согласий и условий акции:</strong>
            {{ ' ' }}<span class="font-mono">{{ lead.consentSnapshot.policySha256 }}</span>
          </p>
          <p class="break-all">
            <strong>Согласие ПДн:</strong> {{ lead.consentSnapshot.pdnConsentUrl }}
          </p>
          <p class="break-all">
            <strong>Политика конфиденциальности:</strong>
            {{ ' ' }}{{ lead.consentSnapshot.privacyPolicyUrl }}
          </p>
          <p class="break-all">
            <strong>Рекламное согласие:</strong> {{ lead.consentSnapshot.advertisingConsentUrl }}
          </p>
        </div>
      </div>

      <template #footer>
        <UiButton variant="secondary" size="lg" class="no-print" @click="consentOpen = false">
          Закрыть
        </UiButton>
        <UiButton variant="primary" size="lg" class="no-print" @click="printConsent">
          <Printer aria-hidden="true" class="size-4" />
          <span>Печать / PDF</span>
        </UiButton>
      </template>
    </UiDialog>

    <!-- Single-Lead 152-FZ Erasure Dialog -->
    <UiDialog
      v-model:open="eraseOpen"
      title="Удалить персональные данные по 152‑ФЗ?"
      description="Действие необратимо. Все открытые сертификаты этой заявки будут аннулированы, контактные данные и тексты Telegram-сообщений будут полностью очищены."
      size="sm"
    >
      <div
        class="rounded-control border border-status-danger-border bg-status-danger-bg p-3 text-label text-status-danger"
      >
        <div class="flex items-start gap-2">
          <ShieldAlert aria-hidden="true" class="mt-0.5 size-4 shrink-0" />
          <span>
            Будут удалены имя, телефон, email, заметки, IP/User-Agent и очищена очередь Telegram.
            Обезличенная запись в журнале аудита сохранится.
          </span>
        </div>
      </div>
      <template #footer>
        <UiButton variant="secondary" size="lg" @click="eraseOpen = false">Отмена</UiButton>
        <UiButton variant="danger" size="lg" :loading="actionBusy" @click="handleEraseLead">
          Удалить навсегда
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
