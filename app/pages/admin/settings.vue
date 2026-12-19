<script setup lang="ts">
import { ArrowRight, ChevronDown, ChevronRight, Send } from '@lucide/vue'
import AdminShell from '~/components/admin/AdminShell.vue'
import UiBadge from '~/components/ui/UiBadge.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiEmptyState from '~/components/ui/UiEmptyState.vue'
import UiInput from '~/components/ui/UiInput.vue'
import UiSwitch from '~/components/ui/UiSwitch.vue'
import { settingsTabs } from '~/utils/settingsTabs'
import UiTabs from '~/components/ui/UiTabs.vue'
import UiTextarea from '~/components/ui/UiTextarea.vue'
import { extractApiErrorMessage, useStaffAuth } from '~/composables/useStaffAuth'
import { useToast } from '~/composables/useToast'
import StaffSettings from '~/components/admin/settings/StaffSettings.vue'
import AuditLog from '~/components/admin/settings/AuditLog.vue'
import PrivacySettings from '~/components/admin/settings/PrivacySettings.vue'
import { formatLeadWonTelegramText, normalizeTelegramChatIds } from '~~/shared/domain/telegram'
import { updateClinicSettingsSchema } from '~~/shared/schemas/admin'

interface ClinicSettingsDTO {
  revision: number
  telegramEnabled: boolean
  telegramChatIds: string[]

  telegramBotConfigured: boolean
  lastTelegramTestAtMsk: string | null
  lastTelegramTestStatus: string
  yandexMetricaId: string
  vkPixelId: string
  defaultSqnsBookingUrl: string
  clinicIpAllowlist: string
  dataRetentionDays: number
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

// 1. Clinic Settings
const {
  data: settingsRes,
  status: settingsStatus,
  refresh: refreshSettings,
} = await useFetch<{
  settings: ClinicSettingsDTO
  guestBots?: Array<{
    channel: 'telegram' | 'max'
    address: string | null
    lastSentAtMsk: string | null
    liveCampaigns: number
  }>
}>('/api/admin/settings', {
  headers: import.meta.server
    ? useRequestHeaders(['cookie', 'host', 'x-forwarded-for', 'x-real-ip'])
    : undefined,
})

const form = reactive({
  telegramEnabled: false,
  chatIdsText: '',

  yandexMetricaId: '',
  vkPixelId: '',
  defaultSqnsBookingUrl: '',
  clinicIpAllowlist: '',
})
const retentionDays = ref(365)
const revision = ref(0)
const savedChatIds = ref<string[]>([])
const savedTelegramEnabled = ref(false)
const chatIds = computed(() => normalizeTelegramChatIds(form.chatIdsText.split(/[\n,;]+/)))
const telegramChanged = computed(
  () =>
    form.telegramEnabled !== savedTelegramEnabled.value ||
    chatIds.value.join('\n') !== savedChatIds.value.join('\n')
)

const savingSettings = ref(false)
const testingTelegram = ref(false)
const telegramTestOutput = ref<string | null>(null)
const testUnavailable = computed(() => {
  if (!settingsRes.value?.settings.telegramBotConfigured)
    return 'Для проверки нужен токен бота на сервере.'
  if (telegramChanged.value) return 'Сначала сохраните изменения Telegram.'
  if (!chatIds.value.length) return 'Добавьте рабочий чат и сохраните настройки.'
  return ''
})

watch(telegramChanged, () => {
  telegramTestOutput.value = null
})

watch(
  () => settingsRes.value?.settings,
  (s) => {
    if (!s) return
    revision.value = s.revision
    savedChatIds.value = s.telegramChatIds
    savedTelegramEnabled.value = s.telegramEnabled
    form.telegramEnabled = s.telegramEnabled
    form.chatIdsText = s.telegramChatIds.join('\n')

    form.yandexMetricaId = s.yandexMetricaId
    form.vkPixelId = s.vkPixelId
    form.defaultSqnsBookingUrl = s.defaultSqnsBookingUrl
    form.clinicIpAllowlist = s.clinicIpAllowlist
    retentionDays.value = s.dataRetentionDays
  },
  { immediate: true }
)

const telegramPreviewText = computed(() =>
  formatLeadWonTelegramText({
    campaignName: 'BELLARTI «Белая коза»',
    prizeTitle: 'на биоревитализацию',
    shortLabel: '5 000 ₽',
    issuedAtMs: Date.UTC(2026, 11, 15, 12, 30),
    leadOpaqueId: 'ld_a92c…',
    appOrigin: adminOrigin.value,
  })
)

async function saveSettings() {
  if (savingSettings.value || testingTelegram.value || !settingsRes.value) return
  savingSettings.value = true
  try {
    const input = updateClinicSettingsSchema.safeParse({
      revision: revision.value,
      telegramEnabled: form.telegramEnabled,
      telegramChatIds: chatIds.value,

      yandexMetricaId: form.yandexMetricaId.trim(),
      vkPixelId: form.vkPixelId.trim(),
      defaultSqnsBookingUrl: form.defaultSqnsBookingUrl.trim(),
      clinicIpAllowlist: form.clinicIpAllowlist.trim(),
    })
    if (!input.success) {
      toast.error('Проверьте настройки', input.error.issues[0]?.message)
      return
    }
    const sent = JSON.stringify(form)
    const result = await $fetch<{ revision: number }>('/api/admin/settings', {
      method: 'PATCH',
      body: input.data,
    })
    revision.value = result.revision
    const saved = input.data.telegramChatIds ?? []
    if (saved.join('\n') !== savedChatIds.value.join('\n')) {
      settingsRes.value.settings.lastTelegramTestAtMsk = null
      settingsRes.value.settings.lastTelegramTestStatus = 'NONE'
      telegramTestOutput.value = null
    }
    savedChatIds.value = saved
    savedTelegramEnabled.value = !!input.data.telegramEnabled
    if (sent === JSON.stringify(form)) {
      form.chatIdsText = saved.join('\n')
      toast.success('Настройки сохранены')
    } else
      toast.info(
        'Есть несохранённые изменения',
        'Сохраните правки, которые внесли во время отправки.'
      )
  } catch (err) {
    toast.error('Не удалось сохранить настройки', extractApiErrorMessage(err))
  } finally {
    savingSettings.value = false
  }
}

async function runTelegramTest() {
  if (testingTelegram.value || savingSettings.value || testUnavailable.value) return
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
      body: { revision: revision.value },
    })
    if (telegramChanged.value) return
    if (res.ok) {
      telegramTestOutput.value = `Доставлено (${res.testedAtMsk})`
      toast.success('Тестовое сообщение отправлено в Telegram')
    } else {
      const firstErr = res.results.find((r) => !r.ok)?.error || 'Ошибка доставки'
      telegramTestOutput.value = `Ошибка доставки (${res.testedAtMsk}): ${firstErr}`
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

// The Tilda mock-up page exists only in development builds (see nuxt.config.ts).
const showTildaMockup = import.meta.dev
</script>

<template>
  <AdminShell active-section="settings" page-title="Настройки клиники">
    <UiTabs
      v-model="activeTab"
      :items="settingsTabs"
      variant="underline"
      wrap
      aria-label="Разделы настроек"
    />

    <UiEmptyState
      v-if="!settingsRes && (activeTab === 'integrations' || activeTab === 'privacy')"
      class="mt-6"
      tone="danger"
      title="Не удалось загрузить настройки клиники"
      description="Проверьте соединение и повторите попытку."
      role="alert"
    >
      <UiButton
        variant="secondary"
        :loading="settingsStatus === 'pending'"
        @click="refreshSettings()"
      >
        Повторить загрузку
      </UiButton>
    </UiEmptyState>
    <!-- TAB 1: TELEGRAM, ANALYTICS & TILDA -->
    <section
      v-else-if="activeTab === 'integrations'"
      class="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-12"
    >
      <div class="space-y-5 lg:col-span-7">
        <section
          v-if="settingsRes?.guestBots"
          class="rounded-card border border-border bg-surface p-5"
          aria-labelledby="guest-bots"
        >
          <h2 id="guest-bots" class="text-body-lg font-semibold text-ink">Боты для гостей</h2>
          <p class="mt-0.5 text-caption text-ink-secondary">
            Через них гости забирают подарок в мессенджере. Способ получения выбирается в акции.
          </p>
          <ul class="mt-3 divide-y divide-border">
            <li
              v-for="bot in settingsRes.guestBots"
              :key="bot.channel"
              class="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 py-3 last:pb-0"
            >
              <div class="min-w-0">
                <p class="text-body font-medium wrap-anywhere text-ink">
                  {{ bot.channel === 'telegram' ? 'Telegram' : 'MAX' }}
                  <span v-if="bot.address" class="font-normal text-ink-secondary">
                    · {{ bot.address }}</span
                  >
                </p>
                <p class="text-label text-pretty text-ink-secondary">
                  <template v-if="!bot.address">
                    Не настроен на сервере: проверьте имя бота, токен и секрет вебхука.
                  </template>
                  <template v-else-if="bot.lastSentAtMsk">
                    Последний подарок отправлен {{ bot.lastSentAtMsk }}.
                  </template>
                  <template v-else>Подарков через этого бота ещё не было.</template>
                  {{
                    bot.liveCampaigns
                      ? ' Выбран в акциях и черновиках: ' + bot.liveCampaigns + '.'
                      : ''
                  }}
                </p>
              </div>
              <UiBadge
                :tone="bot.address ? 'success' : bot.liveCampaigns ? 'danger' : 'neutral'"
                dot
                size="sm"
              >
                {{
                  bot.address
                    ? 'Подключён'
                    : bot.liveCampaigns
                      ? 'Не подключён, а акции его ждут'
                      : 'Не подключён'
                }}
              </UiBadge>
            </li>
          </ul>
        </section>
        <div class="rounded-card border border-border bg-surface p-5">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 class="text-body-lg font-semibold text-ink">
                Уведомления сотрудникам в Telegram
              </h2>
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
            <code class="font-mono">TELEGRAM_BOT_TOKEN</code> на сервере и перезапустите сервис.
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

            <p class="text-caption text-ink-secondary">
              Контакты, промокод и рекламные метки остаются в кабинете. В сообщении есть ссылка на
              заявку для сотрудников.
            </p>

            <div class="flex flex-wrap items-center gap-x-3 gap-y-2 pt-1">
              <UiButton
                variant="secondary"
                size="sm"
                :loading="testingTelegram"
                :disabled="savingSettings || !!testUnavailable"
                @click="runTelegramTest"
              >
                <Send aria-hidden="true" class="size-4" />
                <span>Проверить отправку</span>
              </UiButton>
              <p class="text-caption text-ink-secondary">
                {{ testUnavailable || 'Проверка отправит сообщение в сохранённые чаты.' }}
              </p>
            </div>

            <div
              v-if="
                !telegramChanged &&
                (telegramTestOutput || settingsRes?.settings.lastTelegramTestAtMsk)
              "
              class="rounded-control bg-surface-subtle px-3 py-2 text-caption text-ink-secondary"
            >
              <p v-if="telegramTestOutput" class="font-medium text-ink">{{ telegramTestOutput }}</p>
              <p v-else-if="settingsRes?.settings.lastTelegramTestAtMsk" class="tabular-nums">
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
          <UiButton
            variant="primary"
            size="lg"
            :loading="savingSettings"
            :disabled="testingTelegram"
            @click="saveSettings"
          >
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
            <UiBadge tone="success" dot size="sm">Без личных данных</UiBadge>
          </div>
          <pre
            class="mt-3 whitespace-pre-wrap wrap-anywhere rounded-card border border-border bg-surface p-4 font-sans text-label leading-relaxed text-ink"
            >{{ telegramPreviewText }}</pre>
          <p class="mt-3 text-caption text-ink-secondary">
            По ссылке из сообщения сотрудник сразу попадает в карточку заявки, где видны телефон для
            звонка и кнопки работы с сертификатом.
          </p>
        </div>
      </aside>
    </section>

    <StaffSettings v-else-if="activeTab === 'staff'" />
    <AuditLog v-else-if="activeTab === 'audit'" />
    <PrivacySettings v-else v-model="retentionDays" v-model:revision="revision" />
  </AdminShell>
</template>
