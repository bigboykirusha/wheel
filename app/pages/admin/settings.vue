<script setup lang="ts">
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  KeyRound,
  Plus,
  Send,
  ShieldAlert,
  Trash2,
  UserPlus,
} from '@lucide/vue'
import AdminShell from '~/components/admin/AdminShell.vue'
import UiBadge from '~/components/ui/UiBadge.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiDialog from '~/components/ui/UiDialog.vue'
import UiEmptyState from '~/components/ui/UiEmptyState.vue'
import UiInput from '~/components/ui/UiInput.vue'
import UiSelect from '~/components/ui/UiSelect.vue'
import UiSkeleton from '~/components/ui/UiSkeleton.vue'
import UiSwitch from '~/components/ui/UiSwitch.vue'
import UiTabs from '~/components/ui/UiTabs.vue'
import UiTextarea from '~/components/ui/UiTextarea.vue'
import { extractApiErrorMessage, useStaffAuth } from '~/composables/useStaffAuth'
import { useToast } from '~/composables/useToast'
import type { StaffRole } from '~~/shared/constants/domain'
import {
  formatAuditActionRu,
  formatAuditCategoryRu,
  formatAuditEntityRu,
} from '~~/shared/domain/audit-labels'
import { formatEntitlementStatusRu } from '~~/shared/domain/entitlement-state'

interface ClinicSettingsDTO {
  telegramEnabled: boolean
  telegramChatIds: string[]
  telegramIncludePii: boolean
  telegramIncludeUtm: boolean
  telegramBotConfigured: boolean
  lastTelegramTestAtMsk: string | null
  lastTelegramTestStatus: string
  yandexMetricaId: string
  vkPixelId: string
  defaultSqnsBookingUrl: string
  clinicIpAllowlist: string
  dataRetentionDays: number
}

interface StaffItemDTO {
  id: string
  name: string
  email: string
  role: StaffRole
  isActive: boolean
  lastLoginMsk: string
}

interface AuditEntryDTO {
  id: number
  category: 'CONFIG' | 'ENTITLEMENT' | 'ACCESS' | 'AUTH'
  action: string
  actorName: string
  actorRole: string
  entityType: string
  entityId: string
  reason: string
  timestampMsk: string
}

interface DsarPreviewDTO {
  canonicalPhone: string
  phoneFormatted: string
  activeEntitlementCount: number
  matches: Array<{
    leadId: string
    opaqueId: string
    customerName: string
    campaignName: string
    code: string
    status: string
  }>
}

definePageMeta({
  layout: false,
  middleware: ['staff-auth'],
})

useSeoMeta({
  title: 'Настройки клиники — Re’Me Clinic',
})

const toast = useToast()
const { adminOrigin } = useStaffAuth()
const activeTab = ref<'integrations' | 'staff' | 'audit' | 'privacy'>('integrations')
const securityAdvancedOpen = ref(false)

const settingsTabs = [
  { id: 'integrations', label: 'Уведомления и сайт' },
  { id: 'staff', label: 'Сотрудники' },
  { id: 'audit', label: 'Журнал действий' },
  { id: 'privacy', label: 'Персональные данные' },
]

// 1. Clinic Settings
const { data: settingsRes, refresh: refreshSettings } = await useFetch<{
  settings: ClinicSettingsDTO
}>('/api/admin/settings', {
  headers: import.meta.server
    ? useRequestHeaders(['cookie', 'host', 'x-forwarded-for', 'x-real-ip'])
    : undefined,
})

const form = reactive({
  telegramEnabled: false,
  chatIdsText: '',
  telegramIncludePii: false,
  telegramIncludeUtm: false,
  yandexMetricaId: '',
  vkPixelId: '',
  defaultSqnsBookingUrl: '',
  clinicIpAllowlist: '',
  dataRetentionDays: 365,
})

const initialTelegramPii = ref(false)
const piiConfirmDialogOpen = ref(false)
const piiConfirmedInSession = ref(false)
const savingSettings = ref(false)
const savingRetention = ref(false)
const testingTelegram = ref(false)
const telegramTestOutput = ref<string | null>(null)

watch(
  () => settingsRes.value?.settings,
  (s) => {
    if (!s) return
    form.telegramEnabled = s.telegramEnabled
    form.chatIdsText = s.telegramChatIds.join('\n')
    form.telegramIncludePii = s.telegramIncludePii
    form.telegramIncludeUtm = s.telegramIncludeUtm
    form.yandexMetricaId = s.yandexMetricaId
    form.vkPixelId = s.vkPixelId
    form.defaultSqnsBookingUrl = s.defaultSqnsBookingUrl
    form.clinicIpAllowlist = s.clinicIpAllowlist
    form.dataRetentionDays = s.dataRetentionDays
    initialTelegramPii.value = s.telegramIncludePii
    piiConfirmedInSession.value = s.telegramIncludePii
  },
  { immediate: true }
)

function onToggleTelegramPii(nextVal: boolean) {
  if (nextVal && !initialTelegramPii.value && !piiConfirmedInSession.value) {
    piiConfirmDialogOpen.value = true
    return
  }
  form.telegramIncludePii = nextVal
}

function confirmEnableTelegramPii() {
  piiConfirmedInSession.value = true
  form.telegramIncludePii = true
  piiConfirmDialogOpen.value = false
}

const telegramPreviewText = computed(() => {
  const linkLine = `Карточка заявки: ${adminOrigin.value}/admin/leads/ld_a92c…`
  if (form.telegramIncludePii) {
    return [
      'Новый сертификат Re’Me Clinic',
      '',
      'Акция: BELLARTI «Белая коза»',
      'Подарок: 5 000 ₽ — на биоревитализацию',
      'Пациент: Анна С.',
      'Телефон: +7 (926) 123-45-67',
      ...(form.telegramIncludeUtm ? ['Источник: vk_ads / stories'] : []),
      '',
      linkLine,
    ].join('\n')
  }
  return [
    'Новый сертификат Re’Me Clinic',
    '',
    'Акция: BELLARTI «Белая коза»',
    'Подарок: 5 000 ₽ — на биоревитализацию',
    ...(form.telegramIncludeUtm ? ['Источник: vk_ads / stories'] : []),
    '',
    linkLine,
  ].join('\n')
})

async function saveSettings() {
  if (savingSettings.value) return
  savingSettings.value = true
  try {
    const chatIds = form.chatIdsText
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean)

    await $fetch('/api/admin/settings', {
      method: 'PATCH',
      body: {
        telegramEnabled: form.telegramEnabled,
        telegramChatIds: chatIds,
        telegramIncludePii: form.telegramIncludePii,
        telegramIncludePiiConfirmed: form.telegramIncludePii ? piiConfirmedInSession.value : false,
        telegramIncludeUtm: form.telegramIncludeUtm,
        yandexMetricaId: form.yandexMetricaId.trim(),
        vkPixelId: form.vkPixelId.trim(),
        defaultSqnsBookingUrl: form.defaultSqnsBookingUrl.trim(),
        clinicIpAllowlist: form.clinicIpAllowlist.trim(),
      },
    })
    toast.success('Настройки сохранены')
    await refreshSettings()
  } catch (err) {
    toast.error('Не удалось сохранить настройки', extractApiErrorMessage(err))
  } finally {
    savingSettings.value = false
  }
}

async function saveRetentionOnly() {
  if (savingRetention.value) return
  savingRetention.value = true
  try {
    await $fetch('/api/admin/settings', {
      method: 'PATCH',
      body: {
        dataRetentionDays: Number(form.dataRetentionDays) || 365,
      },
    })
    toast.success('Срок хранения сохранён')
    await refreshAudit()
  } catch (err) {
    toast.error('Не удалось сохранить срок хранения', extractApiErrorMessage(err))
  } finally {
    savingRetention.value = false
  }
}

async function runTelegramTest() {
  if (testingTelegram.value) return
  testingTelegram.value = true
  telegramTestOutput.value = null
  try {
    const res = await $fetch<{
      ok: boolean
      status: string
      testedAtMsk: string
      results: Array<{ chatId: string; ok: boolean; error: string | null }>
    }>('/api/admin/settings/telegram-test', {
      method: 'POST',
    })
    await refreshSettings()
    if (res.ok) {
      telegramTestOutput.value = `Доставлено (${res.testedAtMsk})`
      toast.success('Тестовое сообщение отправлено в Telegram')
    } else {
      const firstErr = res.results.find((r) => !r.ok)?.error || 'Ошибка доставки'
      telegramTestOutput.value = `Ошибка доставки: ${firstErr}`
      toast.error('Проверка Telegram завершилась с ошибкой', firstErr)
    }
  } catch (err) {
    const msg = extractApiErrorMessage(err)
    telegramTestOutput.value = msg
    toast.error('Проверка не выполнена', msg)
  } finally {
    testingTelegram.value = false
  }
}

// 2. Staff Management
const { data: staffRes, refresh: refreshStaff } = await useFetch<{ staff: StaffItemDTO[] }>(
  '/api/admin/staff',
  {
    headers: import.meta.server
      ? useRequestHeaders(['cookie', 'host', 'x-forwarded-for', 'x-real-ip'])
      : undefined,
  }
)
const staffList = computed(() => staffRes.value?.staff ?? [])

const createStaffOpen = ref(false)
const newStaffName = ref('')
const newStaffEmail = ref('')
const newStaffRole = ref<StaffRole>('reception')
const newStaffPassword = ref('')
const staffBusy = ref(false)

const resetPwdTarget = ref<StaffItemDTO | null>(null)
/** Who the password dialog names, kept while it animates out. */
const resetPwdLabel = ref('')
watch(resetPwdTarget, (target) => {
  if (target) resetPwdLabel.value = `${target.name} (${target.email})`
})
const resetPwdValue = ref('')

const roleOptions = [
  { value: 'reception', label: 'Ресепшн — только проверка и погашение сертификатов' },
  {
    value: 'admin_marketer',
    label: 'Администратор — полный доступ к акциям, заявкам и настройкам',
  },
]

async function handleCreateStaff() {
  if (staffBusy.value) return
  staffBusy.value = true
  try {
    await $fetch('/api/admin/staff', {
      method: 'POST',
      body: {
        name: newStaffName.value.trim(),
        email: newStaffEmail.value.trim(),
        role: newStaffRole.value,
        password: newStaffPassword.value,
      },
    })
    createStaffOpen.value = false
    newStaffName.value = ''
    newStaffEmail.value = ''
    newStaffRole.value = 'reception'
    newStaffPassword.value = ''
    toast.success('Сотрудник добавлен')
    await refreshStaff()
  } catch (err) {
    toast.error('Не удалось добавить сотрудника', extractApiErrorMessage(err))
  } finally {
    staffBusy.value = false
  }
}

async function patchStaff(member: StaffItemDTO, body: Record<string, unknown>, successMsg: string) {
  if (staffBusy.value) return false
  staffBusy.value = true
  try {
    await $fetch(`/api/admin/staff/${member.id}`, {
      method: 'PATCH',
      body,
    })
    toast.success(successMsg)
    await refreshStaff()
    return true
  } catch (err) {
    toast.error('Операция не выполнена', extractApiErrorMessage(err))
    return false
  } finally {
    staffBusy.value = false
  }
}

async function handleResetPassword() {
  if (!resetPwdTarget.value || staffBusy.value) return
  const saved = await patchStaff(
    resetPwdTarget.value,
    { newPassword: resetPwdValue.value },
    'Пароль обновлён, активные сессии сотрудника завершены'
  )
  if (!saved) return
  resetPwdTarget.value = null
  resetPwdValue.value = ''
}

// 3. Audit Log
const auditCategory = ref<'ALL' | 'CONFIG' | 'ENTITLEMENT' | 'ACCESS' | 'AUTH'>('ALL')
const auditSearch = ref('')
const auditCategoryTabs = [
  { id: 'ALL', label: 'Все' },
  { id: 'ENTITLEMENT', label: 'Сертификаты' },
  { id: 'CONFIG', label: 'Акции и настройки' },
  { id: 'AUTH', label: 'Вход и сотрудники' },
  { id: 'ACCESS', label: 'Выгрузки и данные' },
]

const auditQuery = computed(() => ({
  category: auditCategory.value !== 'ALL' ? auditCategory.value : undefined,
  search: auditSearch.value.trim() || undefined,
  limit: 80,
}))

const {
  data: auditRes,
  pending: auditLoading,
  error: auditError,
  refresh: refreshAudit,
} = await useFetch<{ entries: AuditEntryDTO[] }>('/api/admin/audit-logs', {
  query: auditQuery,
  headers: import.meta.server
    ? useRequestHeaders(['cookie', 'host', 'x-forwarded-for', 'x-real-ip'])
    : undefined,
  watch: [auditQuery],
})
const auditEntries = computed(() => auditRes.value?.entries ?? [])

// 4. Privacy & Erasure by Phone
const dsarPhone = ref('')
const dsarPreview = ref<DsarPreviewDTO | null>(null)
const dsarLoading = ref(false)
const dsarConfirmOpen = ref(false)
const dsarErasing = ref(false)

const retentionOptions = [
  { value: '90', label: '90 дней' },
  { value: '180', label: '180 дней' },
  { value: '365', label: '365 дней (рекомендуется)' },
  { value: '730', label: '730 дней (2 года)' },
]

const retentionSelectValue = computed({
  get: () => String(form.dataRetentionDays),
  set: (v: string) => {
    form.dataRetentionDays = Number(v) || 365
  },
})

async function previewDsarPhone() {
  if (!dsarPhone.value.trim() || dsarLoading.value) return
  dsarLoading.value = true
  dsarPreview.value = null
  try {
    dsarPreview.value = await $fetch<DsarPreviewDTO>('/api/admin/privacy/erase-preview', {
      method: 'POST',
      body: { phone: dsarPhone.value.trim() },
    })
  } catch (err) {
    toast.error('Ошибка поиска по номеру', extractApiErrorMessage(err))
  } finally {
    dsarLoading.value = false
  }
}

async function confirmDsarErase() {
  if (!dsarPreview.value || dsarErasing.value) return
  dsarErasing.value = true
  try {
    const res = await $fetch<{
      erasedLeads: number
      voidedEntitlements: number
      scrubbedDeliveries: number
    }>('/api/admin/privacy/erase-by-phone', {
      method: 'POST',
      body: { phone: dsarPreview.value.canonicalPhone, confirmVoidActive: true },
    })
    dsarConfirmOpen.value = false
    dsarPreview.value = null
    dsarPhone.value = ''
    toast.success(
      'Персональные данные удалены',
      `Заявок очищено: ${res.erasedLeads}, сертификатов аннулировано: ${res.voidedEntitlements}`
    )
    await refreshAudit()
  } catch (err) {
    toast.error('Не удалось удалить данные', extractApiErrorMessage(err))
  } finally {
    dsarErasing.value = false
  }
}

// The Tilda mock-up page exists only in development builds (see nuxt.config.ts).
const showTildaMockup = import.meta.dev
</script>

<template>
  <AdminShell active-section="settings" page-title="Настройки клиники">
    <UiTabs
      v-model="activeTab"
      :items="settingsTabs"
      variant="underline"
      aria-label="Разделы настроек"
    />

    <!-- TAB 1: TELEGRAM, ANALYTICS & TILDA -->
    <section
      v-if="activeTab === 'integrations'"
      class="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-12"
    >
      <div class="space-y-5 lg:col-span-7">
        <div class="rounded-card border border-border bg-surface p-5">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 class="text-body-lg font-semibold text-ink">Уведомления в Telegram</h2>
              <p class="mt-0.5 text-caption text-ink-secondary">
                Оповещения о новых выданных подарках и остатках тиража в рабочий чат клиники.
              </p>
            </div>
            <!-- Without a token the callout below says it once; the badge only confirms success. -->
            <UiBadge
              v-if="settingsRes?.settings.telegramBotConfigured"
              tone="success"
              dot
              size="sm"
            >
              Бот подключён
            </UiBadge>
          </div>
          <p
            v-if="settingsRes && !settingsRes.settings.telegramBotConfigured"
            class="mt-3 rounded-control border border-status-warning-border bg-status-warning-bg px-3 py-2 text-label text-status-warning"
          >
            <strong class="font-semibold">Токен бота не задан.</strong> Укажите
            <code class="font-mono">TELEGRAM_BOT_TOKEN</code> в файле окружения сервера (<code
              class="font-mono"
              >/etc/reme-wheel/reme-wheel.env</code
            >
            или локальном <code class="font-mono">.env</code>) и перезапустите сервис.
          </p>

          <div class="mt-4 space-y-4">
            <UiSwitch
              v-model="form.telegramEnabled"
              label="Отправлять уведомления о новых сертификатах"
              description="Даже если Telegram временно недоступен, пациент всё равно сразу получит свой подарок."
            />

            <UiTextarea
              v-model="form.chatIdsText"
              label="ID рабочих чатов или групп (по одному в строке)"
              placeholder="-1001234567890"
              :rows="2"
              :spellcheck="false"
              hint="Можно указать до 10 чатов клиники."
            />

            <UiSwitch
              :model-value="form.telegramIncludePii"
              label="Передавать имя и телефон пациента в сообщении (по умолчанию выключено)"
              description="В безопасном режиме сообщение содержит только название подарка и ссылку на карточку заявки."
              @update:model-value="onToggleTelegramPii"
            />

            <UiSwitch
              v-model="form.telegramIncludeUtm"
              label="Показывать источник перехода (рекламную метку)"
            />

            <div class="flex flex-wrap items-center gap-x-3 gap-y-2 pt-1">
              <UiButton
                variant="secondary"
                size="sm"
                :loading="testingTelegram"
                @click="runTelegramTest"
              >
                <Send aria-hidden="true" class="size-4" />
                <span>Проверить отправку</span>
              </UiButton>
              <p class="text-caption text-ink-secondary">Проверка берёт сохранённые настройки.</p>
            </div>

            <div
              v-if="telegramTestOutput || settingsRes?.settings.lastTelegramTestAtMsk"
              class="rounded-control bg-surface-subtle px-3 py-2 text-caption text-ink-secondary"
            >
              <p v-if="telegramTestOutput" class="font-medium text-ink">{{ telegramTestOutput }}</p>
              <p v-if="settingsRes?.settings.lastTelegramTestAtMsk" class="tabular-nums">
                Последняя проверка: {{ settingsRes.settings.lastTelegramTestAtMsk }} ({{
                  settingsRes.settings.lastTelegramTestStatus === 'OK' ? 'успешно' : 'ошибка'
                }})
              </p>
            </div>
          </div>
        </div>

        <div class="rounded-card border border-border bg-surface p-5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="text-body-lg font-semibold text-ink">Онлайн-запись SQNS и счётчики</h2>
              <p class="mt-0.5 text-caption text-ink-secondary">
                Счётчики аналитики включаются на странице акции только после согласия посетителя на
                cookie.
              </p>
            </div>
            <NuxtLink
              v-if="showTildaMockup"
              to="/admin/tilda-playground"
              external
              class="inline-flex min-h-11 items-center gap-1 rounded-control text-label font-medium text-accent dense:min-h-9 hover:underline"
            >
              <span>Проверка интеграции с Tilda</span>
              <ArrowRight aria-hidden="true" class="size-4" />
            </NuxtLink>
          </div>

          <div class="mt-4 space-y-3">
            <UiInput
              v-model="form.defaultSqnsBookingUrl"
              type="url"
              inputmode="url"
              autocomplete="off"
              :spellcheck="false"
              label="Основная ссылка онлайн-записи SQNS"
              placeholder="https://app3.sqns.ru/booking/…"
              size="sm"
            />

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <UiInput
                v-model="form.yandexMetricaId"
                inputmode="numeric"
                autocomplete="off"
                :spellcheck="false"
                label="Номер счётчика Яндекс.Метрики"
                placeholder="Только цифры"
                size="sm"
              />
              <UiInput
                v-model="form.vkPixelId"
                inputmode="numeric"
                autocomplete="off"
                :spellcheck="false"
                label="ID пикселя VK Рекламы"
                placeholder="Только цифры"
                size="sm"
              />
            </div>

            <div class="border-t border-border pt-3">
              <button
                type="button"
                class="flex min-h-11 w-full items-center justify-between rounded-control text-left text-label font-medium text-ink-secondary transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus dense:min-h-9 hover:text-ink"
                :aria-expanded="securityAdvancedOpen"
                aria-controls="security-advanced-panel"
                @click="securityAdvancedOpen = !securityAdvancedOpen"
              >
                <span class="inline-flex items-center gap-1.5">
                  <ChevronDown
                    v-if="securityAdvancedOpen"
                    class="size-4 shrink-0"
                    aria-hidden="true"
                  />
                  <ChevronRight v-else class="size-4 shrink-0" aria-hidden="true" />
                  Дополнительная сетевая защита (ограничение входа по IP)
                </span>
              </button>

              <div v-if="securityAdvancedOpen" id="security-advanced-panel" class="mt-2">
                <UiTextarea
                  v-model="form.clinicIpAllowlist"
                  label="Разрешённые IP-адреса для входа сотрудников"
                  optional-label="необязательно"
                  placeholder="Оставьте пустым для входа из любой сети"
                  :rows="2"
                  :spellcheck="false"
                  hint="Указывайте только если у клиники фиксированный внешний IP-адрес."
                />
              </div>
            </div>
          </div>
        </div>

        <!-- One form, one save: both cards above are saved together. -->
        <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
          <UiButton variant="primary" size="lg" :loading="savingSettings" @click="saveSettings">
            Сохранить настройки
          </UiButton>
          <p class="text-label text-ink-secondary">Сохраняет Telegram и онлайн-запись вместе.</p>
        </div>
      </div>

      <!-- Telegram Live Preview -->
      <!-- A side note, not a third card: the message itself is the only box here. -->
      <aside class="lg:col-span-5">
        <div class="lg:sticky lg:top-6 lg:pt-5">
          <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <h2 class="text-body-lg font-semibold text-ink">Пример сообщения в Telegram</h2>
            <UiBadge :tone="form.telegramIncludePii ? 'warning' : 'success'" dot size="sm">
              {{ form.telegramIncludePii ? 'С контактами' : 'Без личных данных' }}
            </UiBadge>
          </div>
          <pre
            class="mt-3 whitespace-pre-wrap rounded-card border border-border bg-surface p-4 font-sans text-label leading-relaxed text-ink"
            >{{ telegramPreviewText }}</pre>
          <p class="mt-3 text-caption text-ink-secondary">
            По ссылке из сообщения сотрудник сразу попадает в карточку заявки, где видны телефон для
            звонка и кнопки работы с сертификатом.
          </p>
        </div>
      </aside>
    </section>

    <!-- TAB 2: STAFF -->
    <section v-else-if="activeTab === 'staff'" class="mt-6 space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-body-lg font-semibold text-ink">Сотрудники клиники</h2>
          <p class="text-caption text-ink-secondary">
            Вход в кабинет доступен только добавленным здесь сотрудникам по рабочей почте и паролю.
          </p>
        </div>
        <UiButton variant="primary" size="sm" @click="createStaffOpen = true">
          <UserPlus aria-hidden="true" class="size-4" />
          <span>Добавить сотрудника</span>
        </UiButton>
      </div>

      <div class="overflow-hidden rounded-card border border-border bg-surface">
        <table class="block w-full border-collapse text-left lg:table" role="table">
          <thead class="sr-only lg:not-sr-only lg:table-header-group" role="rowgroup">
            <tr
              role="row"
              class="border-b border-border bg-canvas text-label font-medium text-ink-secondary"
            >
              <th scope="col" role="columnheader" class="py-2.5 pr-3 pl-5 font-medium">
                Сотрудник
              </th>
              <th scope="col" role="columnheader" class="px-3 py-2.5 font-medium">Роль</th>
              <th scope="col" role="columnheader" class="px-3 py-2.5 font-medium">Статус</th>
              <th scope="col" role="columnheader" class="px-3 py-2.5 font-medium">
                Последний вход
              </th>
              <th scope="col" role="columnheader" class="py-2.5 pr-5 pl-3 text-right font-medium">
                Действия
              </th>
            </tr>
          </thead>
          <tbody
            class="block divide-y divide-surface-subtle text-label lg:table-row-group"
            role="rowgroup"
          >
            <tr
              v-for="m in staffList"
              :key="m.id"
              class="flex flex-wrap items-center gap-x-2 gap-y-3 p-4 lg:table-row lg:p-0"
              role="row"
            >
              <!-- Phones: name, then role and status side by side, then the last sign-in. -->
              <td
                role="cell"
                class="w-full min-w-0 wrap-anywhere lg:w-auto lg:py-3 lg:pr-3 lg:pl-5"
              >
                <p class="font-medium text-ink">{{ m.name }}</p>
                <p class="text-caption text-ink-secondary">{{ m.email }}</p>
              </td>
              <td role="cell" class="text-caption lg:px-3 lg:py-3">
                <UiBadge :tone="m.role === 'admin_marketer' ? 'brand' : 'neutral'" size="sm">
                  {{ m.role === 'admin_marketer' ? 'Администратор' : 'Ресепшн' }}
                </UiBadge>
              </td>
              <td role="cell" class="lg:px-3 lg:py-3">
                <UiBadge :tone="m.isActive ? 'success' : 'danger'" dot size="sm">
                  {{ m.isActive ? 'Активен' : 'Отключён' }}
                </UiBadge>
              </td>
              <td
                role="cell"
                class="w-full text-caption text-ink-secondary tabular-nums lg:w-auto lg:px-3 lg:py-3"
              >
                <span aria-hidden="true" class="lg:hidden">Последний вход · </span>
                {{ m.lastLoginMsk }}
              </td>
              <td role="cell" class="w-full lg:w-auto lg:py-3 lg:pr-5 lg:pl-3 lg:text-right">
                <div class="flex flex-wrap items-center gap-2 lg:inline-flex lg:flex-nowrap">
                  <UiButton
                    variant="secondary"
                    size="sm"
                    :disabled="staffBusy"
                    @click="
                      () => {
                        resetPwdTarget = m
                        resetPwdValue = ''
                      }
                    "
                  >
                    <KeyRound aria-hidden="true" class="size-4" />
                    <span>Сменить пароль</span>
                  </UiButton>
                  <UiButton
                    :variant="m.isActive ? 'danger' : 'secondary'"
                    size="sm"
                    :disabled="staffBusy"
                    @click="
                      patchStaff(
                        m,
                        { isActive: !m.isActive },
                        m.isActive ? 'Доступ сотрудника отключён' : 'Доступ восстановлен'
                      )
                    "
                  >
                    {{ m.isActive ? 'Отключить' : 'Включить' }}
                  </UiButton>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- TAB 3: AUDIT LOG (HUMAN-READABLE RUSSIAN LABELS) -->
    <section v-else-if="activeTab === 'audit'" class="mt-6 space-y-4">
      <div class="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
        <UiTabs
          v-model="auditCategory"
          :items="auditCategoryTabs"
          variant="segmented"
          size="sm"
          wrap
          aria-label="Категория событий"
        />
        <UiInput
          v-model="auditSearch"
          type="search"
          aria-label="Поиск по журналу действий"
          placeholder="Сотрудник, причина…"
          class="sm:w-64"
        />
      </div>

      <div
        v-if="auditLoading"
        class="space-y-2 rounded-card border border-border bg-surface p-4"
        role="status"
        aria-label="Загрузка журнала"
      >
        <UiSkeleton v-for="n in 4" :key="n" height-class="h-9" />
      </div>
      <UiEmptyState
        v-else-if="auditError"
        tone="danger"
        title="Не удалось загрузить журнал действий"
        description="Проверьте соединение и попробуйте ещё раз."
      >
        <template #action>
          <UiButton variant="secondary" size="sm" @click="refreshAudit()">Повторить</UiButton>
        </template>
      </UiEmptyState>
      <UiEmptyState
        v-else-if="auditEntries.length === 0"
        title="Записей по выбранному фильтру нет"
      />
      <div v-else class="overflow-hidden rounded-card border border-border bg-surface">
        <table class="block w-full border-collapse text-left lg:table" role="table">
          <thead class="sr-only lg:not-sr-only lg:table-header-group" role="rowgroup">
            <tr
              role="row"
              class="border-b border-border bg-canvas text-label font-medium text-ink-secondary"
            >
              <th scope="col" role="columnheader" class="py-2.5 pr-3 pl-5 font-medium">
                Время (МСК)
              </th>
              <th scope="col" role="columnheader" class="px-3 py-2.5 font-medium">Событие</th>
              <th scope="col" role="columnheader" class="px-3 py-2.5 font-medium">Сотрудник</th>
              <th scope="col" role="columnheader" class="px-3 py-2.5 font-medium">Раздел</th>
              <th scope="col" role="columnheader" class="py-2.5 pr-5 pl-3 font-medium">
                Комментарий
              </th>
            </tr>
          </thead>
          <tbody
            class="block divide-y divide-surface-subtle text-label lg:table-row-group"
            role="rowgroup"
          >
            <tr
              v-for="e in auditEntries"
              :key="e.id"
              class="grid grid-cols-2 gap-x-3 gap-y-2 p-4 lg:table-row lg:p-0"
              role="row"
            >
              <td
                role="cell"
                class="col-span-2 text-caption text-ink-secondary tabular-nums lg:py-3 lg:pr-3 lg:pl-5 lg:whitespace-nowrap"
              >
                {{ e.timestampMsk }}
              </td>
              <td role="cell" class="col-span-2 min-w-0 lg:px-3 lg:py-3">
                <div class="flex flex-wrap items-center gap-1.5">
                  <UiBadge tone="neutral" size="sm">{{
                    formatAuditCategoryRu(e.category)
                  }}</UiBadge>
                  <span class="font-medium text-ink">{{ formatAuditActionRu(e.action) }}</span>
                </div>
              </td>
              <td role="cell" class="min-w-0 wrap-anywhere text-ink lg:px-3 lg:py-3">
                <span aria-hidden="true" class="block text-caption text-ink-secondary lg:hidden"
                  >Сотрудник</span
                >
                {{ e.actorName }}
              </td>
              <td role="cell" class="min-w-0 wrap-anywhere text-ink-secondary lg:px-3 lg:py-3">
                <span aria-hidden="true" class="block text-caption lg:hidden">Раздел</span>
                {{ formatAuditEntityRu(e.entityType) }}
              </td>
              <td
                role="cell"
                class="col-span-2 min-w-0 wrap-anywhere text-ink-secondary lg:py-3 lg:pr-5 lg:pl-3"
                :class="{ 'max-lg:sr-only': !e.reason }"
              >
                <span v-if="e.reason" aria-hidden="true" class="block text-caption lg:hidden"
                  >Комментарий</span
                >
                <span v-if="e.reason">{{ e.reason }}</span>
                <span v-else>—</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- TAB 4: PRIVACY & DATA ERASURE -->
    <section v-else class="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-12">
      <div class="rounded-card border border-border bg-surface p-5 lg:col-span-5">
        <h2 class="text-body-lg font-semibold text-ink">Хранение контактных данных</h2>
        <p class="mt-1 text-caption leading-relaxed text-ink-secondary">
          Сервис хранит только контакты участников акций и выданные сертификаты — медицинские карты
          и диагнозы здесь не ведутся.
        </p>

        <div class="mt-4 space-y-3">
          <UiSelect
            v-model="retentionSelectValue"
            label="Срок хранения заявок"
            :options="retentionOptions"
          />
          <UiButton
            variant="secondary"
            size="sm"
            :loading="savingRetention"
            @click="saveRetentionOnly"
          >
            Сохранить срок хранения
          </UiButton>
        </div>
      </div>

      <div class="rounded-card border border-border bg-surface p-5 lg:col-span-7">
        <h2 class="text-body-lg font-semibold text-ink">Удаление данных пациента по запросу</h2>
        <p class="mt-1 text-caption leading-relaxed text-ink-secondary">
          Если пациент обратился с просьбой удалить свои персональные данные, введите его номер
          телефона. Вы увидите найденные заявки и сможете полностью очистить контакты.
        </p>

        <form class="mt-4 flex flex-col gap-2 sm:flex-row" @submit.prevent="previewDsarPhone">
          <div class="flex-1">
            <UiInput
              v-model="dsarPhone"
              type="tel"
              autocomplete="off"
              placeholder="+7 (926) 123-45-67"
              size="md"
              aria-label="Телефон пациента для поиска записей"
            />
          </div>
          <UiButton type="submit" variant="secondary" size="md" :loading="dsarLoading">
            Найти записи
          </UiButton>
        </form>

        <div v-if="dsarPreview" class="mt-4 rounded-control bg-surface-subtle p-4 text-caption">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <p class="font-semibold text-ink tabular-nums">
              Номер: {{ dsarPreview.phoneFormatted }} — найдено заявок:
              {{ dsarPreview.matches.length }}
            </p>
            <UiBadge v-if="dsarPreview.activeEntitlementCount > 0" tone="warning" size="sm">
              Действующих сертификатов: {{ dsarPreview.activeEntitlementCount }}
            </UiBadge>
          </div>

          <p v-if="dsarPreview.matches.length === 0" class="mt-2 text-ink-secondary">
            Персональных данных по этому номеру не найдено.
          </p>

          <template v-else>
            <ul class="mt-3 divide-y divide-surface-subtle">
              <li
                v-for="m in dsarPreview.matches"
                :key="m.leadId"
                class="flex items-center justify-between gap-2 py-1.5"
              >
                <span class="min-w-0 wrap-anywhere">
                  <strong>{{ m.customerName }}</strong> · {{ m.campaignName }} ·
                  <span class="font-mono">{{ m.code }}</span>
                </span>
                <UiBadge :tone="formatEntitlementStatusRu(m.status).tone" size="sm">
                  {{ formatEntitlementStatusRu(m.status).label }}
                </UiBadge>
              </li>
            </ul>

            <div class="mt-4 flex justify-end">
              <UiButton variant="danger-quiet" size="sm" @click="dsarConfirmOpen = true">
                <Trash2 aria-hidden="true" class="size-4" />
                <span>Удалить данные по номеру</span>
              </UiButton>
            </div>
          </template>
        </div>
      </div>
    </section>

    <!-- Explicit Telegram PII Confirmation Modal -->
    <UiDialog
      v-model:open="piiConfirmDialogOpen"
      title="Передавать имя и телефон пациента в Telegram?"
      description="По умолчанию сообщения в Telegram не содержат телефона и имени пациента."
      size="sm"
    >
      <div
        class="rounded-control border border-status-warning-border bg-status-warning-bg p-3 text-caption text-ink"
      >
        <div class="flex items-start gap-2">
          <AlertTriangle aria-hidden="true" class="mt-0.5 size-4 shrink-0 text-status-warning" />
          <span>
            Включайте передачу контактов в Telegram только если доступ к чату есть исключительно у
            уполномоченных сотрудников клиники Re’Me.
          </span>
        </div>
      </div>
      <template #footer>
        <UiButton variant="secondary" size="lg" @click="piiConfirmDialogOpen = false">
          Оставить безопасный режим
        </UiButton>
        <UiButton variant="primary" size="lg" @click="confirmEnableTelegramPii">
          Включить передачу контактов
        </UiButton>
      </template>
    </UiDialog>

    <!-- Create Staff Dialog -->
    <UiDialog v-model:open="createStaffOpen" title="Новый сотрудник клиники" size="sm">
      <form id="create-staff-form" class="space-y-3" @submit.prevent="handleCreateStaff">
        <UiInput
          v-model="newStaffName"
          label="Имя и фамилия"
          placeholder="Мария Иванова"
          autocomplete="off"
          size="md"
          required
        />
        <UiInput
          v-model="newStaffEmail"
          type="email"
          inputmode="email"
          autocomplete="off"
          :spellcheck="false"
          label="Рабочая почта"
          placeholder="maria@reme-clinic.ru"
          size="md"
          required
        />
        <UiSelect v-model="newStaffRole" label="Уровень доступа" :options="roleOptions" />
        <UiInput
          v-model="newStaffPassword"
          type="password"
          autocomplete="new-password"
          label="Пароль для входа"
          hint="Не менее 12 символов."
          size="md"
          required
        />
      </form>
      <template #footer>
        <UiButton variant="secondary" size="lg" @click="createStaffOpen = false">Отмена</UiButton>
        <UiButton
          form="create-staff-form"
          type="submit"
          variant="primary"
          size="lg"
          :loading="staffBusy"
        >
          <Plus aria-hidden="true" class="size-4" />
          <span>Добавить</span>
        </UiButton>
      </template>
    </UiDialog>

    <!-- Reset Staff Password Dialog -->
    <UiDialog
      :open="Boolean(resetPwdTarget)"
      title="Сменить пароль сотрудника"
      :description="resetPwdLabel"
      size="sm"
      @update:open="(v) => !v && (resetPwdTarget = null)"
    >
      <form id="reset-staff-pwd-form" @submit.prevent="handleResetPassword">
        <UiInput
          v-model="resetPwdValue"
          type="password"
          autocomplete="new-password"
          label="Новый пароль"
          hint="Не менее 12 символов. Открытые сессии сотрудника будут завершены."
          size="md"
          required
        />
      </form>
      <template #footer>
        <UiButton variant="secondary" size="lg" @click="resetPwdTarget = null">Отмена</UiButton>
        <UiButton
          form="reset-staff-pwd-form"
          type="submit"
          variant="primary"
          size="lg"
          :loading="staffBusy"
        >
          Сохранить пароль
        </UiButton>
      </template>
    </UiDialog>

    <!-- Phone Erase Confirmation -->
    <UiDialog
      v-model:open="dsarConfirmOpen"
      title="Удалить данные пациента?"
      description="Действующие сертификаты по этому номеру будут аннулированы, а имя, телефон и тексты уведомлений удалены без возможности восстановления."
      size="sm"
    >
      <div
        v-if="dsarPreview"
        class="rounded-control border border-status-danger-border bg-status-danger-bg p-3 text-caption text-status-danger"
      >
        <div class="flex items-start gap-2">
          <ShieldAlert aria-hidden="true" class="mt-0.5 size-4 shrink-0" />
          <span>
            Телефон <strong>{{ dsarPreview.phoneFormatted }}</strong> · заявок:
            {{ dsarPreview.matches.length }} · действующих сертификатов к аннулированию:
            {{ dsarPreview.activeEntitlementCount }}.
          </span>
        </div>
      </div>
      <template #footer>
        <UiButton variant="secondary" size="lg" @click="dsarConfirmOpen = false">Отмена</UiButton>
        <UiButton variant="danger" size="lg" :loading="dsarErasing" @click="confirmDsarErase">
          Удалить безвозвратно
        </UiButton>
      </template>
    </UiDialog>
  </AdminShell>
</template>
