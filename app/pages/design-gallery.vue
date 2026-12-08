<script setup lang="ts">
import PreviewStageFrame, {
  type PreviewViewport,
} from '~/components/campaign/PreviewStageFrame.vue'
import {
  Archive,
  Copy,
  ExternalLink,
  LogOut,
  MoreHorizontal,
  Pause,
  SearchX,
  SlidersHorizontal,
  Settings2,
  Square,
} from '@lucide/vue'
import UiBadge from '~/components/ui/UiBadge.vue'
import UiButton from '~/components/ui/UiButton.vue'
import UiCheckbox from '~/components/ui/UiCheckbox.vue'
import UiDialog from '~/components/ui/UiDialog.vue'
import UiEmptyState from '~/components/ui/UiEmptyState.vue'
import UiInput from '~/components/ui/UiInput.vue'
import UiPopover from '~/components/ui/UiPopover.vue'
import QrCodeSvg from '~/components/ui/QrCodeSvg.vue'
import UiMenu, { type MenuItem } from '~/components/ui/UiMenu.vue'
import UiSelect from '~/components/ui/UiSelect.vue'
import UiStockGauge from '~/components/ui/UiStockGauge.vue'
import UiSwitch from '~/components/ui/UiSwitch.vue'
import UiTabs from '~/components/ui/UiTabs.vue'
import UiTextarea from '~/components/ui/UiTextarea.vue'
import { useToast } from '~/composables/useToast'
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
const endDialogOpen = ref(false)
const name = ref('')
const search = ref('REME-7K')
const note = ref('')
const consent = ref(false)
const alerts = ref(true)
const tab = ref('all')
const filter = ref('archived')
const section = ref('staff')
const pane = ref('settings')
const segment = ref('week')
const lastMenuAction = ref('—')
const { push } = useToast()

// Density is media-driven (`dense:`), so the gallery says which scale this screen gets.
const dense = ref(false)
onMounted(() => {
  const query = window.matchMedia('(min-width: 64rem) and (hover: hover) and (pointer: fine)')
  dense.value = query.matches
  const update = (event: MediaQueryListEvent) => {
    dense.value = event.matches
  }
  query.addEventListener('change', update)
  onScopeDispose(() => query.removeEventListener('change', update))
  if (window.innerWidth < 768) viewport.value = window.innerWidth <= 360 ? '360' : '390'
})

const typeScale = [
  { token: 'text-caption', spec: '12 / 16', use: 'Мета, бейджи, подсказки' },
  { token: 'text-legal', spec: '12 / 18', use: 'Юридический текст' },
  { token: 'text-label', spec: '13 / 18', use: 'Подписи полей, вкладки, колонки' },
  { token: 'text-body', spec: '16 / 24', use: 'Текст кабинета, кнопки' },
  { token: 'text-body-lg', spec: '16 / 24', use: 'Текст акции, поля ввода, заголовки карточек' },
  { token: 'text-section', spec: '18 / 26', use: 'Заголовок диалога, одиночный подзаголовок' },
  { token: 'text-title', spec: '24 / 30', use: 'Заголовок страницы' },
  { token: 'text-title-lg', spec: '30 / 36', use: 'Заголовок страницы от 768px' },
]

const rowMenu: MenuItem[] = [
  { id: 'open', label: 'Открыть страницу', icon: ExternalLink },
  { id: 'pause', label: 'Поставить на паузу', icon: Pause },
  { id: 'clone', label: 'Дублировать', icon: Copy },
  { id: 'archive', label: 'В архив', icon: Archive, disabled: true },
  { id: 'end', label: 'Завершить…', icon: Square, tone: 'danger', separatorBefore: true },
]

const staffMenu: MenuItem[] = [{ id: 'signout', label: 'Выйти', icon: LogOut }]

const viewMenu = computed<MenuItem[]>(() => [
  {
    id: 'wheel',
    label: 'Колесо',
    checked: screenState.value === 'wheel',
    radio: true,
    heading: 'Экран пациента',
  },
  { id: 'result', label: 'Сертификат', checked: screenState.value === 'result', radio: true },
])

function onRowMenu(id: string) {
  lastMenuAction.value = rowMenu.find((item) => item.id === id)?.label ?? id
  if (id === 'end') endDialogOpen.value = true
}
const presetId = ref('brandbook-olive')
const screenState = ref<PublicScreenState>('wheel')
const resultStatus = ref<EntitlementStatus>('ISSUED')
const viewport = ref<PreviewViewport>('desktop')
const sectorCount = ref('6')
const presetOptions = CURATED_PRESETS.map(({ id, name }) => ({ value: id, label: name }))
const sectorOptions = ['2', '6', '8', '12'].map((count) => ({ value: count, label: count }))
const examplePrizes = [6000, 4000, 3000, 2000, 1500, 1000, 900, 800, 700, 600, 500, 300]
// Real service names: the wheel shrinks a long word instead of breaking it.
const exampleServices = [
  'Консультация',
  'Биоревитализация',
  'Чистка лица',
  'Массаж 45 минут',
  'Пилинг',
  'Мезотерапия',
  'Уход Re’Me',
  'Микротоки',
  'Карбокситерапия',
  'Скидка 15%',
  'Дарсонваль',
  'Маска',
]
const labelSet = ref<'amounts' | 'services'>('amounts')

const campaign = computed<CampaignViewModel>(() => {
  const preset = getPresetById(presetId.value)
  return {
    id: 'gallery',
    slug: 'example',
    name: 'Пример акции',
    status: 'ACTIVE',
    isGuaranteedPrize: true,
    startsAtLabel: '01.12.2026',
    countdownLabel: 'Акция до 31 декабря',
    expiresDisplay: '21 день',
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
    showSaveCertificate: false,
    sectors: examplePrizes.slice(0, Number(sectorCount.value)).map((amount, index) => ({
      id: String(amount),
      shortLabel:
        labelSet.value === 'services'
          ? exampleServices[index]!
          : amount.toLocaleString('ru-RU') + ' ₽',
      fullTitle: 'Сертификат на уходовые процедуры',
      serviceLine: 'на уходовые процедуры',
      colorHex: preset.wedgePalette[index % preset.wedgePalette.length]!,
      status: 'ACTIVE',
      weight: 10,
      stockCap: index === 2 ? 2 : null,
      issuedCount: index === 2 ? 2 : 0,
      codeMode: 'AUTO_GENERATED',
      eligibleServices: 'Уходовые процедуры',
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
  }
})
</script>

<template>
  <main data-surface="admin" class="min-h-dvh bg-canvas py-8 text-ink">
    <div class="mx-auto max-w-frame space-y-10 px-frame-gutter md:px-frame-gutter-wide">
      <header class="border-b border-border pb-5">
        <h1 class="text-title font-semibold md:text-title-lg">Компоненты Re’Me Clinic</h1>
        <p class="mt-2 max-w-2xl text-body text-ink-secondary">
          Одна линейка для страницы акции и кабинета: рамка, шкала текста и шкала контролов.
          Контролы 44 px; 36 px только при точном указателе от 1024 px. Пациент на странице акции
          получает свою шкалу: поля 48 px, главная кнопка 52 px (в компактной форме 44 и 48 px), у
          чекбокса согласия есть состояние ошибки. На этом экране:
          <strong class="font-semibold text-ink" data-testid="density"
            >{{ dense ? 'плотная шкала, 36 px' : 'сенсорная шкала, 44 px' }}.</strong
          >
        </p>
      </header>

      <section aria-labelledby="gallery-type" class="space-y-4">
        <h2 id="gallery-type" class="text-section font-semibold">Шкала текста</h2>
        <dl class="divide-y divide-border rounded-card border border-border bg-surface">
          <div
            v-for="row in typeScale"
            :key="row.token"
            class="grid gap-1 px-4 py-3 md:grid-cols-[10rem_6rem_minmax(0,1fr)] md:items-baseline md:gap-4"
          >
            <dt class="font-mono text-caption text-ink-secondary">{{ row.token }}</dt>
            <dd class="text-caption text-ink-muted tabular-nums">{{ row.spec }}</dd>
            <dd :class="row.token" class="min-w-0 text-ink">{{ row.use }}</dd>
          </div>
        </dl>
      </section>

      <section aria-labelledby="gallery-actions" class="space-y-4">
        <h2 id="gallery-actions" class="text-section font-semibold">Действия</h2>
        <p class="text-body text-ink-secondary">
          Одно главное действие на экран. lg — подтверждения и главное действие рабочего экрана,
          всегда 44 px. Загрузка не меняет ширину кнопки.
        </p>
        <div class="space-y-3 rounded-card border border-border bg-surface p-4">
          <div
            v-for="size in ['sm', 'md', 'lg'] as const"
            :key="size"
            class="flex flex-wrap items-center gap-2"
          >
            <span class="w-8 font-mono text-caption text-ink-muted">{{ size }}</span>
            <UiButton :size="size" @click="dialogOpen = true">Опубликовать</UiButton>
            <UiButton :size="size" variant="secondary">Сохранить черновик</UiButton>
            <UiButton :size="size" variant="ghost">Отмена</UiButton>
            <UiButton :size="size" variant="danger">Аннулировать</UiButton>
            <UiButton :size="size" disabled>Недоступно</UiButton>
            <UiButton :size="size" variant="secondary" loading>Сохранение</UiButton>
            <UiButton :size="size" variant="secondary" icon-only aria-label="Настройки">
              <Settings2 aria-hidden="true" class="size-4" />
            </UiButton>
          </div>
        </div>
      </section>

      <section class="grid gap-6 md:grid-cols-2" aria-labelledby="gallery-fields">
        <div class="space-y-3">
          <h2 id="gallery-fields" class="text-section font-semibold">Поля</h2>
          <UiInput
            v-model="search"
            type="search"
            aria-label="Код сертификата или телефон"
            placeholder="Код или телефон"
            size="md"
            mono
          />
          <UiInput
            v-model="name"
            label="Название акции"
            placeholder="Например, весенние уходы"
            hint="Название видно сотрудникам клиники."
            optional-label="Необязательно"
          />
          <UiInput
            model-value="+7 900"
            type="tel"
            label="Телефон"
            error="Введите номер полностью."
          />
          <UiInput model-value="REME-7KQ2M9PX" label="Код (только чтение)" disabled mono />
          <UiSelect
            v-model="segment"
            label="Период"
            :options="[
              { value: 'week', label: 'Неделя' },
              { value: 'month', label: 'Месяц' },
            ]"
          />
          <UiSelect
            model-value=""
            label="Акция (ошибка)"
            error="Выберите акцию из списка."
            :options="[{ value: '', label: 'Не выбрана' }]"
          />
          <UiSelect
            model-value="week"
            label="Период (недоступно)"
            disabled
            :options="[{ value: 'week', label: 'Неделя' }]"
          />
          <UiTextarea
            v-model="note"
            label="Заметка администратора"
            placeholder="Например: применён на визите у косметолога"
            :rows="2"
            :maxlength="400"
          />
        </div>

        <div class="space-y-3">
          <h2 class="text-section font-semibold">Подтверждения</h2>
          <UiCheckbox v-model="consent">Подтверждение сотрудника</UiCheckbox>
          <UiCheckbox :model-value="true" disabled>Недоступный пункт</UiCheckbox>
          <UiSwitch
            v-model="alerts"
            label="Уведомления Telegram"
            description="Без персональных данных пациента."
          />
          <UiSwitch :model-value="false" label="Недоступный переключатель" disabled />

          <h2 class="pt-4 text-section font-semibold">Статусы</h2>
          <div class="flex flex-wrap gap-2">
            <UiBadge dot tone="success">Действует</UiBadge>
            <UiBadge dot tone="warning">На паузе</UiBadge>
            <UiBadge dot tone="danger">Аннулирован</UiBadge>
            <UiBadge dot tone="brand">Тестовый</UiBadge>
            <UiBadge dot>Черновик</UiBadge>
            <UiBadge size="sm">Архив</UiBadge>
          </div>
          <div class="flex flex-wrap gap-6">
            <UiStockGauge label="Осталось" :remaining="9" :cap="12" />
            <UiStockGauge label="Мало" :remaining="2" :cap="12" />
            <UiStockGauge label="Нет" :remaining="0" :cap="12" />
          </div>
          <div class="flex flex-wrap gap-2">
            <UiButton
              size="sm"
              variant="secondary"
              @click="
                push({ title: 'Подарок погашен', description: 'REME-7KQ2M9PX', tone: 'success' })
              "
            >
              Показать уведомление
            </UiButton>
          </div>
        </div>
      </section>

      <section aria-labelledby="gallery-nav" class="space-y-4">
        <h2 id="gallery-nav" class="text-section font-semibold">Навигация и меню</h2>
        <div class="grid gap-6 md:grid-cols-2">
          <div class="min-w-0 space-y-4">
            <UiTabs
              v-model="tab"
              :items="[
                { id: 'all', label: 'Все', count: 12 },
                { id: 'active', label: 'Активные', count: 3 },
              ]"
              aria-label="Статус акции"
            />
            <!-- Narrow box: the edge fade appears only on the side that hides tabs. -->
            <p class="text-caption text-ink-secondary">
              Фильтр в узком контейнере прокручивается; край затухает только со стороны скрытых
              вкладок.
            </p>
            <div class="max-w-[17rem]">
              <UiTabs
                v-model="filter"
                :items="[
                  { id: 'all', label: 'Все', count: 12 },
                  { id: 'active', label: 'Активные', count: 3 },
                  { id: 'paused', label: 'На паузе', count: 1 },
                  { id: 'ended', label: 'Завершённые', count: 6 },
                  { id: 'archived', label: 'Архив', count: 2 },
                ]"
                aria-label="Фильтр акций, узкий контейнер"
              />
            </div>
            <p class="text-caption text-ink-secondary">
              Разделы настроек на узком экране тоже прокручиваются в одну строку с затуханием края.
            </p>
            <div class="max-w-[21rem]">
              <UiTabs
                v-model="section"
                :items="[
                  { id: 'integrations', label: 'Уведомления и сайт' },
                  { id: 'staff', label: 'Сотрудники' },
                  { id: 'audit', label: 'Журнал действий' },
                  { id: 'privacy', label: 'Персональные данные' },
                ]"
                aria-label="Разделы настроек, узкий контейнер"
              />
            </div>
            <p class="text-caption text-ink-secondary">
              Переключатель вида на телефоне занимает строку целиком и делит её поровну.
            </p>
            <div class="max-w-[22.5rem]">
              <UiTabs
                v-model="pane"
                variant="segmented"
                stretch
                :items="[
                  { id: 'settings', label: 'Настройки' },
                  { id: 'preview', label: 'Предпросмотр' },
                ]"
                aria-label="Рабочая область, на всю ширину"
              />
            </div>
            <UiTabs
              v-model="segment"
              variant="segmented"
              :items="[
                { id: 'week', label: 'Неделя' },
                { id: 'month', label: 'Месяц' },
                { id: 'all', label: 'Всё время', disabled: true },
              ]"
              aria-label="Период"
            />
          </div>

          <div class="space-y-4">
            <div class="flex flex-wrap items-center gap-2">
              <UiButton size="sm" variant="secondary">Настроить</UiButton>
              <UiButton size="sm" variant="secondary">Ссылка и Tilda</UiButton>
              <UiMenu
                :items="rowMenu"
                label="Ещё действия: Весенние уходы"
                :icon="MoreHorizontal"
                icon-only
                @select="onRowMenu"
              />
              <UiPopover align="start">
                <template #trigger
                  ><UiButton variant="secondary" size="sm">QR-код</UiButton></template
                >
                <QrCodeSvg
                  seed="https://wheel.reme-clinic.ru"
                  label="QR-код страницы акции"
                  class="mx-auto size-32"
                />
              </UiPopover>
              <UiMenu
                :items="viewMenu"
                label="Вид"
                :icon="SlidersHorizontal"
                @select="
                  (id) => {
                    if (id === 'wheel' || id === 'result') screenState = id
                  }
                "
              />
              <UiMenu :items="staffMenu" label="Анна Петрова" variant="ghost" @select="() => {}">
                <template #header>
                  <span class="block text-body font-semibold text-ink">Анна Петрова</span>
                  <span class="block text-caption text-ink-secondary">Ресепшн</span>
                </template>
              </UiMenu>
            </div>
            <p class="text-caption text-ink-secondary" aria-live="polite">
              Последнее действие меню: {{ lastMenuAction }}
            </p>
          </div>
        </div>
      </section>

      <section aria-labelledby="gallery-empty" class="space-y-4">
        <h2 id="gallery-empty" class="text-section font-semibold">Пустые состояния</h2>
        <div class="grid gap-4 md:grid-cols-2">
          <UiEmptyState
            title="Заявки не найдены"
            description="Измените поиск или сбросьте фильтры."
          >
            <UiButton size="sm" variant="secondary">Сбросить фильтры</UiButton>
          </UiEmptyState>
          <UiEmptyState
            :icon="SearchX"
            tone="danger"
            title="Не удалось загрузить список"
            description="Проверьте соединение и повторите."
          >
            <UiButton size="sm" variant="secondary">Повторить</UiButton>
          </UiEmptyState>
        </div>
      </section>

      <section aria-labelledby="gallery-campaign">
        <h2 id="gallery-campaign" class="text-section font-semibold">Страница акции</h2>
        <div class="my-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <UiSelect v-model="presetId" label="Оформление" :options="presetOptions" />
          <UiSelect
            v-model="viewport"
            label="Экран"
            :options="[
              { value: 'desktop', label: '1200 × 900' },
              { value: '390', label: '390 × 664' },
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
          <template v-else>
            <UiSelect v-model="sectorCount" label="Секторы" :options="sectorOptions" />
            <UiSelect
              v-model="labelSet"
              label="Подписи призов"
              :options="[
                { value: 'amounts', label: 'Суммы' },
                { value: 'services', label: 'Названия услуг' },
              ]"
            />
          </template>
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
        <UiButton size="lg" variant="secondary" @click="dialogOpen = false">Отмена</UiButton>
        <UiButton size="lg" @click="dialogOpen = false">Подтвердить</UiButton>
      </template>
    </UiDialog>

    <UiDialog
      v-model:open="endDialogOpen"
      title="Завершить «Весенние уходы»?"
      description="Страница акции перестанет принимать участие. Выданные сертификаты продолжат действовать."
      size="sm"
    >
      <template #footer>
        <UiButton size="lg" variant="secondary" @click="endDialogOpen = false">Отмена</UiButton>
        <UiButton size="lg" variant="danger" @click="endDialogOpen = false">
          Завершить акцию
        </UiButton>
      </template>
    </UiDialog>
  </main>
</template>
