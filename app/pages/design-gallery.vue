<script setup lang="ts">
import PreviewStageFrame, {
  type PreviewViewport,
} from '~/components/campaign/PreviewStageFrame.vue'
import UiBadge from '~/components/ui/UiBadge.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiCheckbox from '~/components/ui/UiCheckbox.vue'
import UiDialog from '~/components/ui/UiDialog.vue'
import UiEmptyState from '~/components/ui/UiEmptyState.vue'
import UiInput from '~/components/ui/UiInput.vue'
import UiSelect from '~/components/ui/UiSelect.vue'
import UiStockGauge from '~/components/ui/UiStockGauge.vue'
import UiSwitch from '~/components/ui/UiSwitch.vue'
import UiTabs from '~/components/ui/UiTabs.vue'
import {
  CURATED_PRESETS,
  getPresetById,
  type CampaignViewModel,
  type EntitlementStatus,
  type PublicScreenState,
} from '~~/shared/constants/presets'

definePageMeta({ layout: false })
useSeoMeta({ title: 'Компоненты Re’Me Clinic', robots: 'noindex, nofollow' })

const dialogOpen = ref(false)
const name = ref('')
const consent = ref(false)
const alerts = ref(true)
const tab = ref('all')
const presetId = ref('brandbook-olive')
const screenState = ref<PublicScreenState>('wheel')
const resultStatus = ref<EntitlementStatus>('ISSUED')
const viewport = ref<PreviewViewport>('desktop')
const sectorCount = ref('6')
const presetOptions = CURATED_PRESETS.map(({ id, name }) => ({ value: id, label: name }))
const sectorOptions = ['2', '6', '8', '12'].map((count) => ({ value: count, label: count }))
const examplePrizes = [6000, 4000, 3000, 2000, 1500, 1000, 900, 800, 700, 600, 500, 300]

const campaign = computed<CampaignViewModel>(() => {
  const preset = getPresetById(presetId.value)
  return {
    id: 'gallery',
    slug: 'example',
    name: 'Пример акции',
    status: 'ACTIVE',
    isArchived: false,
    isGuaranteedPrize: true,
    startsAtLabel: '01.12.2026',
    endsAtLabel: '31.12.2026',
    countdownLabel: 'до 31 декабря',
    expiresDisplay: '21 день',
    validityMode: 'RELATIVE_DAYS',
    validityRelativeDays: 21,
    showCountdown: true,
    exhaustedMode: 'MARK_DEPLETED',
    transferability: 'PHONE_BOUND',
    minAge: 18,
    singleUse: true,
    nonStackable: true,
    presetId: preset.id,
    rimStyle: preset.rimStyle,
    eyebrow: 'Подарки Re’Me Clinic',
    headline: 'Подарочный сертификат на уход',
    subtitle: 'Оставьте номер телефона и узнайте, какой сертификат вам достанется.',
    ctaLabel: 'Крутить колесо',
    resultHeadline: 'Подарочный сертификат',
    resultDescription: 'Покажите код администратору при визите.',
    sqnsBookingUrl: '#',
    showLogo: true,
    showCelebration: false,
    showResultQr: false,
    showSaveCertificate: true,
    accentColor: preset.accentColor,
    metaTitle: '',
    metaDescription: '',
    sectors: examplePrizes.slice(0, Number(sectorCount.value)).map((amount, index) => ({
      id: String(amount),
      shortLabel: amount.toLocaleString('ru-RU') + ' ₽',
      fullTitle: 'Сертификат на уходовые процедуры',
      serviceLine: 'на уходовые процедуры',
      prizeType: 'FIXED_DISCOUNT',
      prizeValue: String(amount),
      colorHex: preset.wedgePalette[index % preset.wedgePalette.length]!,
      status: 'ACTIVE',
      displayOrder: index,
      weight: 10,
      stockCap: index === 2 ? 2 : null,
      issuedCount: index === 2 ? 2 : 0,
      codeMode: 'AUTO_GENERATED',
      codePrefix: 'TEST-',
      eligibleServices: 'Уходовые процедуры',
      lowStockThreshold: 2,
    })),
    formFields: [
      {
        id: 'phone',
        key: 'phone',
        label: 'Номер телефона',
        type: 'tel',
        placeholder: '+7 (900) 000-00-00',
        enabled: true,
        required: true,
      },
    ],
    spinsCount: 0,
    redeemedCount: 0,
    updatedAtLabel: '',
  }
})
</script>

<template>
  <main data-surface="admin" class="min-h-dvh bg-canvas px-4 py-8 text-ink sm:px-8">
    <div class="mx-auto max-w-[1120px] space-y-8">
      <h1 class="border-b border-border pb-5 text-3xl font-semibold tracking-tight">
        Компоненты Re’Me Clinic
      </h1>

      <section class="grid gap-6 md:grid-cols-2" aria-label="Компоненты кабинета">
        <div class="space-y-4">
          <h2 class="text-base font-semibold">Действия и статусы</h2>
          <div class="flex flex-wrap gap-2">
            <UiButton @click="dialogOpen = true">Опубликовать</UiButton>
            <UiButton variant="secondary">Сохранить черновик</UiButton>
            <UiButton variant="ghost">Отмена</UiButton>
            <UiButton variant="danger" disabled>Аннулировать</UiButton>
            <UiButton variant="secondary" loading>Сохранение</UiButton>
          </div>
          <div class="flex flex-wrap gap-2">
            <UiBadge dot tone="success">Действует</UiBadge>
            <UiBadge dot tone="warning">На паузе</UiBadge>
            <UiBadge dot tone="danger">Аннулирован</UiBadge>
            <UiBadge dot>Черновик</UiBadge>
          </div>
          <UiTabs
            v-model="tab"
            :items="[
              { id: 'all', label: 'Все', count: 12 },
              { id: 'active', label: 'Активные', count: 3 },
            ]"
            aria-label="Статус кампании"
          />
          <UiStockGauge label="Сертификаты" :remaining="2" :cap="12" />
        </div>

        <div class="space-y-3">
          <h2 class="text-base font-semibold">Поля и подтверждения</h2>
          <UiInput
            v-model="name"
            label="Название кампании"
            placeholder="Например, весенние уходы"
            hint="Название видно сотрудникам клиники."
          />
          <UiInput
            model-value="+7 900"
            type="tel"
            label="Телефон"
            error="Введите номер полностью."
          />
          <UiCheckbox v-model="consent">Подтверждение сотрудника</UiCheckbox>
          <UiSwitch v-model="alerts" label="Уведомления Telegram" />
        </div>
      </section>

      <UiEmptyState title="Заявки не найдены" description="Измените поиск или сбросьте фильтры." />

      <section aria-labelledby="gallery-campaign">
        <h2 id="gallery-campaign" class="text-xl font-semibold">Страница акции</h2>
        <div class="my-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <UiSelect v-model="presetId" label="Оформление" :options="presetOptions" />
          <UiSelect
            v-model="viewport"
            label="Экран"
            :options="[
              { value: 'desktop', label: '1200 × 900' },
              { value: '390', label: '390 × 844' },
              { value: '360', label: '360 × 640' },
            ]"
          />
          <UiSelect
            v-model="screenState"
            label="Состояние"
            :options="[
              { value: 'wheel', label: 'Участие' },
              { value: 'result', label: 'Сертификат' },
              { value: 'loading', label: 'Загрузка' },
              { value: 'prestart', label: 'Скоро начнётся' },
              { value: 'paused', label: 'На паузе' },
              { value: 'ended', label: 'Завершена' },
              { value: 'exhausted', label: 'Призы разобраны' },
              { value: 'already-participated', label: 'Повторное участие' },
              { value: 'maintenance', label: 'Временно недоступна' },
            ]"
          />
          <UiSelect
            v-if="screenState === 'result'"
            v-model="resultStatus"
            label="Статус сертификата"
            :options="[
              { value: 'ISSUED', label: 'Действует' },
              { value: 'REDEEMED', label: 'Погашен' },
              { value: 'EXPIRED', label: 'Истёк срок' },
              { value: 'VOIDED', label: 'Аннулирован' },
            ]"
          />
          <UiSelect v-else v-model="sectorCount" label="Секторы" :options="sectorOptions" />
        </div>
        <div class="h-[min(78dvh,46rem)] bg-surface-elevated p-3">
          <PreviewStageFrame
            :campaign="campaign"
            :viewport="viewport"
            :screen-state="screenState"
            :result-status="resultStatus"
            :is-test-mode="screenState === 'result'"
            @spin-complete="screenState = 'result'"
            @reset-result="screenState = 'wheel'"
          />
        </div>
      </section>
    </div>

    <UiDialog
      v-model:open="dialogOpen"
      title="Публикация кампании"
      description="Пример окна подтверждения."
      size="sm"
    >
      <template #footer>
        <UiButton variant="secondary" @click="dialogOpen = false">Отмена</UiButton>
        <UiButton @click="dialogOpen = false">Подтвердить</UiButton>
      </template>
    </UiDialog>
  </main>
</template>
