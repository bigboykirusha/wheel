<script setup lang="ts">
import { ArrowLeft, Phone, RefreshCw, ShieldAlert, Trash2 } from '@lucide/vue'
import AdminShell from '~/components/admin/AdminShell.vue'
import UiBadge from '~/components/ui/UiBadge.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiDialog from '~/components/ui/UiDialog.vue'
import UiEmptyState from '~/components/ui/UiEmptyState.vue'
import UiSkeleton from '~/components/ui/UiSkeleton.vue'
import { extractApiErrorMessage } from '~/composables/useStaffAuth'
import { useToast } from '~/composables/useToast'
import { formatPrizeHeading } from '~~/shared/constants/presets'
import CertificateTerms from '~/components/admin/CertificateTerms.vue'
import { mediumName, placementName } from '~~/shared/constants/placements'
import {
  formatAuditActionRu,
  formatDeviceTypeRu,
  formatTelegramDeliveryStatusRu,
} from '~~/shared/domain/audit-labels'
import { formatEntitlementStatusRu } from '~~/shared/domain/entitlement-state'
import type { LeadDetailDTO } from '~~/shared/domain/lead-detail'
import LeadConsentProof from '~/components/admin/leads/LeadConsentProof.vue'
import LeadFollowUp from '~/components/admin/leads/LeadFollowUp.vue'
import LeadCertificateActions from '~/components/admin/leads/LeadCertificateActions.vue'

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

const lead = computed(() => (res.value?.lead.opaqueId === opaqueId.value ? res.value.lead : null))
const leadTitle = computed(() => {
  const item = lead.value
  if (!item) return ''
  if (item.customerName) return item.customerName
  return item.canonicalPhone ? 'Гость ·· ' + item.canonicalPhone.slice(-4) : 'Гость без номера'
})

useSeoMeta({ title: 'Заявка — Re’Me Clinic' })

const eraseOpen = ref(false)

const actionBusy = ref(false)
const retryingTg = ref(false)

watch(opaqueId, () => {
  eraseOpen.value = false
})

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
        'Проверьте рабочий чат в настройках или обратитесь к администратору сервера.'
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

/** Erasure scrubs free text to a marker; show it in words, not as a technical token. */
function humanReason(reason: string | null | undefined): string {
  return reason === '[ERASED]' ? 'удалена вместе с персональными данными' : reason || ''
}

const claimedBy = {
  phone: 'на сайте, по телефону',
  telegram: 'в боте Telegram',
  max: 'в боте MAX',
} as const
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

    <div v-if="loading && !lead" class="space-y-4">
      <div class="rounded-card border border-border bg-surface p-6">
        <UiSkeleton height-class="h-6" width-class="w-64" />
        <UiSkeleton class="mt-3" height-class="h-4" width-class="w-40" />
      </div>
    </div>

    <UiEmptyState
      v-else-if="loadError && loadError.statusCode !== 404"
      tone="danger"
      title="Не удалось загрузить заявку"
      description="Проверьте соединение и попробуйте ещё раз."
    >
      <UiButton variant="secondary" size="sm" @click="refresh()">Повторить</UiButton>
    </UiEmptyState>
    <UiEmptyState
      v-else-if="!lead"
      title="Заявка не найдена"
      description="Проверьте ссылку или вернитесь в общий список заявок."
    >
      <UiButton to="/admin/leads">К списку заявок</UiButton>
    </UiEmptyState>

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
                  {{ leadTitle }}
                </h1>
                <UiBadge :tone="formatEntitlementStatusRu(lead.status).tone" dot size="md">
                  {{ formatEntitlementStatusRu(lead.status).label }}
                </UiBadge>
              </div>

              <div
                class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-body wrap-anywhere"
              >
                <span
                  v-if="!lead.isErased && lead.canonicalPhone"
                  class="inline-flex items-center gap-1.5 font-medium tabular-nums"
                >
                  <Phone aria-hidden="true" class="size-4" />
                  <span>{{ lead.phoneFormatted }}</span>
                </span>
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
              <p v-if="lead.giftChannel" class="mt-1 text-label text-ink-secondary">
                Получил подарок:
                <span class="font-medium text-ink">{{ claimedBy[lead.giftChannel] }}</span>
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
                {{ lead.codeMode === 'STATIC' ? 'Общий' : 'Индивидуальный' }}
              </p>
            </div>
          </div>
        </section>

        <!-- Frozen Terms & Audited Entitlement Controls -->
        <section class="rounded-card border border-border bg-surface p-5">
          <div class="flex flex-col items-start gap-3">
            <h2 class="text-body-lg font-semibold wrap-anywhere text-ink">
              {{ formatPrizeHeading(lead.prizeNominal, lead.prizeTitle) }}
            </h2>
            <CertificateTerms :item="lead" class="text-data" />

            <LeadCertificateActions
              v-if="!lead.isErased && lead.status !== 'VOIDED'"
              :key="lead.entitlementId"
              :lead="lead"
              @saved="refresh()"
            />
          </div>

          <dl
            v-if="lead.redeemedAtMsk || lead.voidedAtMsk"
            class="mt-4 grid grid-cols-1 gap-3 border-t border-border pt-4 text-body wrap-anywhere sm:grid-cols-2"
          >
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

        <LeadFollowUp :key="lead.opaqueId" :lead="lead" @saved="refresh()" />
      </div>

      <!-- Telegram Deliveries + Attribution + Personal data -->
      <aside class="min-w-0 space-y-5" aria-label="Каналы и персональные данные">
        <section class="rounded-card border border-border bg-surface p-5">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-body-lg font-semibold text-ink">Оповещение в чат клиники</h2>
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
            <LeadConsentProof v-if="!lead.isErased" :lead="lead" />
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

    <!-- Single-Lead 152-FZ Erasure Dialog -->
    <UiDialog
      v-if="lead && !lead.isErased"
      v-model:open="eraseOpen"
      :dismissible="!actionBusy"
      title="Удалить персональные данные по 152‑ФЗ?"
      description="Действие необратимо. Открытые сертификаты будут аннулированы. Удалим контакты и очистим местную очередь уведомлений. Уже доставленные сообщения останутся в Telegram."
      size="sm"
    >
      <p class="mb-3 text-body font-medium text-ink">
        {{ leadTitle }} ·
        <span class="font-mono tabular-nums">{{ lead.code }}</span>
      </p>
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
        <UiButton variant="secondary" size="lg" :disabled="actionBusy" @click="eraseOpen = false"
          >Отмена</UiButton
        >
        <UiButton variant="danger" size="lg" :loading="actionBusy" @click="handleEraseLead">
          Удалить навсегда
        </UiButton>
      </template>
    </UiDialog>
  </AdminShell>
</template>
