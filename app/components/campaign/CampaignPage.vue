<script setup lang="ts">
import {
  ArrowRight,
  ArrowUpRight,
  Clock,
  Gift,
  PauseCircle,
  Phone,
  RotateCcw,
  ShieldCheck,
  Wrench,
} from '@lucide/vue'
import RemeMark from '~/components/brand/RemeMark.vue'
import CertificateCard from '~/components/campaign/CertificateCard.vue'
import UiDialog from '~/components/ui/UiDialog.vue'
import UiSkeleton from '~/components/ui/UiSkeleton.vue'
import WheelStage from '~/components/wheel/WheelStage.vue'
import { formatRuPhoneInput, isValidRuPhone } from '~/utils/clipboard'
import {
  getPresetById,
  type CampaignFormFieldView,
  type CampaignSectorView,
  type CampaignViewModel,
  type EntitlementStatus,
  type PublicScreenState,
} from '~~/shared/constants/presets'
import { resolveVisibleWheelSectors } from '~~/shared/domain/wheel'
import type { EntitlementViewDTO } from '~~/shared/schemas/public'

export interface SpinSubmitPayload {
  phone: string
  name: string
  messenger: string
  email: string
  visitType: string
  pdnConsent: true
  marketingConsent: boolean
  companyWebsite: string
}

export type SpinSubmitResult =
  | {
      ok: true
      winningSectorId: string
      landingOffsetRatio: number
      entitlement: EntitlementViewDTO
      replayed: boolean
    }
  | {
      ok: false
      code: string
      message: string
      nextState?: PublicScreenState
    }

const props = withDefaults(
  defineProps<{
    campaign: CampaignViewModel
    mode?: 'standalone' | 'preview'
    embedded?: boolean
    screenState?: PublicScreenState
    resultStatus?: EntitlementStatus
    wonSectorId?: string | null
    wonCode?: string
    entitlement?: EntitlementViewDTO | null
    onSubmitSpin?: (payload: SpinSubmitPayload) => Promise<SpinSubmitResult>
    isTestMode?: boolean
    simulateDepleted?: boolean
    legalStressTest?: boolean
    showCookieBar?: boolean
    showSafeArea360?: boolean
    interactiveWedges?: boolean
    directSelect?: boolean
    selectedSectorId?: string | null
    showXRay?: boolean
  }>(),
  {
    mode: 'standalone',
    embedded: false,
    screenState: 'wheel',
    resultStatus: 'ISSUED',
    wonSectorId: null,
    wonCode: 'TEST-0000',
    entitlement: null,
    onSubmitSpin: undefined,
    isTestMode: false,
    simulateDepleted: false,
    legalStressTest: false,
    showCookieBar: true,
    showSafeArea360: false,
    interactiveWedges: false,
    directSelect: false,
    selectedSectorId: null,
    showXRay: false,
  }
)

const emit = defineEmits<{
  selectSector: [sectorId: string]
  focusZone: [zone: 'campaign' | 'appearance' | 'sectors' | 'form' | 'result']
  spinStart: []
  spinComplete: [
    payload: {
      sectorId: string
      code: string
      isTest: boolean
      phone: string
      entitlement?: EntitlementViewDTO
    },
  ]
  stateChange: [nextState: PublicScreenState]
  resetResult: []
  acceptCookies: []
  declineCookies: []
  sqnsClick: []
}>()

const rootRef = ref<HTMLElement | null>(null)
const wheelRegion = ref<HTMLElement | null>(null)
const participationForm = ref<HTMLFormElement | null>(null)
const wheelStageRef = ref<InstanceType<typeof WheelStage> | null>(null)

const rulesOpen = ref(false)
const localPhone = ref('')
const contact = reactive({ name: '', messenger: '', email: '', visit_type: '' })
const autocomplete: Partial<Record<CampaignFormFieldView['key'], string>> = {
  name: 'given-name',
  email: 'email',
}
const honeypotValue = ref('')
const pdnAccepted = ref(false)
const marketingAccepted = ref(false)
/** Per-field validation messages, shown all at once after one submit. */
const fieldErrors = ref<Record<string, string>>({})
/** A form-level message without a field (server or network). */
const formError = ref<string | null>(null)
const announcement = ref('')
const showCelebration = ref(false)
const localSubmitting = ref(false)
const localSpinning = ref(false)
const cookieVisible = ref(props.showCookieBar)

watch(
  () => props.showCookieBar,
  (val) => {
    cookieVisible.value = val
  }
)

watch(
  () => props.campaign.formFields,
  (fields) => {
    const visit = fields.find((f) => f.key === 'visit_type')
    if (visit?.options?.length && !contact.visit_type) {
      contact.visit_type = visit.options[0]!
    }
  },
  { immediate: true }
)

const preset = computed(() => getPresetById(props.campaign.presetId))
const isDarkPreset = computed(() => preset.value.tone === 'dark')
const isPillCta = computed(
  () =>
    props.campaign.presetId === 'warm-travertine' || props.campaign.presetId === 'warm-terracotta'
)

const effectiveSectors = computed<CampaignSectorView[]>(() => {
  if (!props.simulateDepleted) return props.campaign.sectors
  return props.campaign.sectors.map((s, idx) =>
    idx === 2 ? { ...s, stockCap: 15, issuedCount: 15 } : s
  )
})

const visibleSectors = computed(() =>
  resolveVisibleWheelSectors(effectiveSectors.value, props.campaign.exhaustedMode)
)

const effectiveWonSector = computed<CampaignSectorView>(() => {
  const targetId = props.entitlement?.sectorId || props.wonSectorId || props.selectedSectorId
  if (targetId) {
    const found = props.campaign.sectors.find((s) => s.id === targetId)
    if (found) return found
  }
  return props.campaign.sectors[0]!
})

const effectiveCode = computed(() => {
  if (props.isTestMode) return 'TEST-0000'
  if (props.entitlement?.code) return props.entitlement.code
  if (effectiveWonSector.value.codeMode === 'STATIC' && effectiveWonSector.value.staticCode) {
    return effectiveWonSector.value.staticCode
  }
  return props.wonCode
})

const isResultActive = computed(() => props.screenState === 'result')
const isLocked = computed(() => localSubmitting.value || localSpinning.value)

const pdnUrl = computed(
  () => props.campaign.pdnConsentUrl || 'https://reme-clinic.ru/personal-data-consent'
)
const privacyUrl = computed(
  () => props.campaign.privacyPolicyUrl || 'https://reme-clinic.ru/privacy-policy'
)
const advertisingUrl = computed(
  () => props.campaign.advertisingConsentUrl || 'https://reme-clinic.ru/advertising-consent'
)
const medicalDisclaimer = computed(
  () =>
    props.campaign.medicalDisclaimerText ||
    'Имеются противопоказания. Необходима консультация специалиста.'
)
const organizerLine = computed(
  () =>
    props.campaign.organizerLegalLine ||
    'ООО «РАЗВИТИЕ» · ИНН 7728309333 · Лицензия на осуществление медицинской деятельности № Л041-01137-77/00654513 · Москва, пр-д Берёзовой Рощи, д. 10 (м. ЦСКА), ежедневно 10:00–21:00.'
)

/** Preview-only test draw (never used for real patient draws — INV-1.1 / INV-10.2) */
function pickPreviewTestIndex(): number {
  const list = visibleSectors.value
  const eligible = list.map((s, idx) => ({ s, idx })).filter((item) => !item.s.isDepleted)
  if (eligible.length === 0) return 0
  const total = eligible.reduce((sum, item) => sum + item.s.weight, 0)
  let r = Math.random() * total
  for (const item of eligible) {
    r -= item.s.weight
    if (r <= 0) return item.idx
  }
  return eligible[0]!.idx
}

function fieldErrorId(field: string) {
  return `cmp-${props.campaign.id}-${field}-error`
}

function clearFieldError(field: string) {
  if (!(field in fieldErrors.value)) return
  fieldErrors.value = Object.fromEntries(
    Object.entries(fieldErrors.value).filter(([key]) => key !== field)
  )
}

function announce(text: string) {
  // Reset first so the same summary is announced again on a repeated submit.
  announcement.value = ''
  void nextTick(() => {
    announcement.value = text
  })
}

function pluralRu(count: number, one: string, few: string, many: string) {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few
  return many
}

function onPhoneInput(event: Event) {
  const input = event.target as HTMLInputElement
  const formatted = formatRuPhoneInput(input.value)
  localPhone.value = formatted
  if (input.value !== formatted) input.value = formatted
  clearFieldError('phone')
}

function validateForm(): Record<string, string> {
  const errors: Record<string, string> = {}
  if (!isValidRuPhone(localPhone.value)) {
    errors.phone = 'Введите корректный номер телефона (например, +7 999 123-45-67)'
  }
  const nameField = props.campaign.formFields.find((f) => f.key === 'name')
  if (nameField?.enabled && nameField.required && !contact.name.trim()) {
    errors.name = 'Укажите ваше имя'
  }
  const messengerField = props.campaign.formFields.find((f) => f.key === 'messenger')
  if (messengerField?.enabled && messengerField.required && !contact.messenger.trim()) {
    errors.messenger = 'Укажите контакт в Telegram или MAX'
  }
  const emailField = props.campaign.formFields.find((f) => f.key === 'email')
  if (emailField?.enabled && (emailField.required || contact.email.trim())) {
    const cleanEmail = contact.email.trim()
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      errors.email = 'Введите корректный адрес электронной почты'
    }
  }
  if (!pdnAccepted.value) {
    errors.pdn = 'Отметьте согласие на обработку персональных данных'
  }
  return errors
}

/** Whether `el` is wholly inside the top-level viewport; inside a frame only an observer can tell. */
function fullyVisible(el: HTMLElement) {
  return new Promise<boolean>((resolve) => {
    const observer = new IntersectionObserver(([entry]) => {
      observer.disconnect()
      resolve((entry?.intersectionRatio ?? 0) > 0.98)
    })
    observer.observe(el)
  })
}

/** Focus the first invalid control in DOM order, scrolling only if its label is out of view. */
function focusFirstInvalid(errors: Record<string, string>) {
  void nextTick(async () => {
    const controls = Array.from(participationForm.value?.elements ?? [])
    const control = controls.find(
      (el): el is HTMLInputElement =>
        el instanceof HTMLInputElement && Boolean(el.name) && Boolean(errors[el.name])
    )
    if (!control) return
    const holder = control.closest<HTMLElement>('.campaign-field, .campaign-consent') ?? control
    // In a Tilda frame the frame's own viewport says nothing (an inline block grows to its
    // content): ask against the host page. Scroll instantly, centred clear of a sticky host
    // header, then focus natively, so the browser still scrolls the host if our scroll could not
    // cross the origin boundary.
    if (window.self !== window.top) {
      if (!(await fullyVisible(holder))) holder.scrollIntoView({ block: 'center' })
      control.focus()
      return
    }
    const bounds = holder.getBoundingClientRect()
    const viewportHeight = window.visualViewport?.height ?? window.innerHeight
    if (bounds.top < 0 || bounds.bottom > viewportHeight) {
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      holder.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' })
    }
    control.focus({ preventScroll: true })
  })
}

watch(
  () => props.screenState,
  (state, previous) => {
    if (props.mode === 'standalone' && previous === 'wheel' && state !== 'wheel') {
      rootRef.value?.querySelector<HTMLElement>('main h1')?.focus()
    }
  },
  { flush: 'post' }
)

function runPreviewTestSpin(forcedIndex?: number) {
  if (isLocked.value) return
  const list = visibleSectors.value
  const winIdx = forcedIndex ?? pickPreviewTestIndex()
  const chosen = list[winIdx] ?? list[0]
  if (!chosen) return

  localSpinning.value = true
  showCelebration.value = false
  announcement.value = 'Тестовая прокрутка колеса…'

  wheelStageRef.value?.spinTo(
    winIdx,
    () => {
      localSpinning.value = false
      showCelebration.value = Boolean(props.campaign.showCelebration)
      announcement.value = `Тестовый результат: ${chosen.shortLabel} — ${chosen.fullTitle}`
      emit('spinComplete', {
        sectorId: chosen.id,
        code: 'TEST-0000',
        isTest: true,
        phone: localPhone.value,
      })
    },
    0.5
  )
}

async function handleFormSubmit() {
  if (isLocked.value) return

  // Constructor preview mode runs strictly Zero-DB Test Spin (INV-10.2)
  if (props.mode === 'preview') {
    runPreviewTestSpin()
    return
  }

  const errors = validateForm()
  fieldErrors.value = errors
  formError.value = null
  const invalidCount = Object.keys(errors).length
  if (invalidCount > 0) {
    announce(`Проверьте ${invalidCount} ${pluralRu(invalidCount, 'поле', 'поля', 'полей')}`)
    focusFirstInvalid(errors)
    return
  }

  if (!props.onSubmitSpin) {
    runPreviewTestSpin()
    return
  }

  const nameField = props.campaign.formFields.find((f) => f.key === 'name')
  const messengerField = props.campaign.formFields.find((f) => f.key === 'messenger')
  const emailField = props.campaign.formFields.find((f) => f.key === 'email')
  const visitField = props.campaign.formFields.find((f) => f.key === 'visit_type')
  // Server-authoritative CSPRNG spin flow (INV-1.1, INV-1.3, INV-5.4)
  localSubmitting.value = true
  try {
    const res = await props.onSubmitSpin({
      phone: localPhone.value,
      name: nameField?.enabled ? contact.name.trim() : '',
      messenger: messengerField?.enabled ? contact.messenger.trim() : '',
      email: emailField?.enabled ? contact.email.trim() : '',
      visitType: visitField?.enabled ? contact.visit_type.trim() : '',
      pdnConsent: true,
      marketingConsent: marketingAccepted.value,
      companyWebsite: honeypotValue.value,
    })

    if (!res.ok) {
      localSubmitting.value = false
      if (res.nextState) {
        emit('stateChange', res.nextState)
        return
      }
      formError.value = res.message
      return
    }

    // Locate server-chosen winning sector index on the visible wheel
    const list = visibleSectors.value
    const winIdx = Math.max(
      0,
      list.findIndex((s) => s.id === res.winningSectorId)
    )

    localSubmitting.value = false
    localSpinning.value = true
    showCelebration.value = false
    announcement.value = 'Колесо вращается…'
    emit('spinStart')

    const stage = wheelRegion.value
    if (stage && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const bounds = stage.getBoundingClientRect()
      if (bounds.top < 0 || bounds.bottom > window.innerHeight) {
        stage.scrollIntoView({ block: 'center', behavior: 'smooth' })
      }
    }

    wheelStageRef.value?.spinTo(
      winIdx,
      () => {
        localSpinning.value = false
        showCelebration.value = Boolean(props.campaign.showCelebration)
        announcement.value = `Вы выиграли: ${res.entitlement.shortLabel} — ${res.entitlement.fullTitle}`
        emit('spinComplete', {
          sectorId: res.winningSectorId,
          code: res.entitlement.code,
          isTest: false,
          phone: localPhone.value,
          entitlement: res.entitlement,
        })
      },
      res.landingOffsetRatio
    )
  } catch {
    localSubmitting.value = false
    formError.value =
      'Не удалось связаться с сервером. Нажмите кнопку ещё раз — повторная отправка безопасна и не создаст дубль.'
  }
}

function handleAcceptCookies() {
  cookieVisible.value = false
  emit('acceptCookies')
}

function handleDeclineCookies() {
  cookieVisible.value = false
  emit('declineCookies')
}

function openRules(event: MouseEvent) {
  if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus({ preventScroll: true })
  rulesOpen.value = true
}

const rootBackgroundStyle = computed(() => {
  const base: Record<string, string> = {
    backgroundColor: 'var(--cmp-canvas)',
    color: 'var(--cmp-ink)',
  }
  if (props.campaign.backgroundImagePath) {
    const scrim = isDarkPreset.value
      ? 'linear-gradient(rgba(36, 31, 26, 0.82), rgba(36, 31, 26, 0.88))'
      : 'linear-gradient(rgba(255, 255, 255, 0.84), rgba(250, 247, 242, 0.90))'
    base.backgroundImage = `${scrim}, url("${props.campaign.backgroundImagePath}")`
    base.backgroundSize = 'cover'
    base.backgroundPosition = 'center'
  } else {
    base.backgroundImage = 'var(--cmp-stage-glow)'
  }
  return base
})

defineExpose({
  triggerTestSpin: (winIdx?: number) => runPreviewTestSpin(winIdx),
  resetPreview: () => {
    showCelebration.value = false
    emit('resetResult')
  },
})
</script>

<template>
  <div
    ref="rootRef"
    data-surface="campaign"
    :data-preset="campaign.presetId"
    class="@container relative flex flex-col antialiased"
    :class="mode === 'standalone' && !embedded ? 'min-h-dvh' : 'min-h-full'"
    :style="rootBackgroundStyle"
  >
    <p class="sr-only" aria-live="polite">{{ announcement }}</p>

    <!-- Persistent Zero-DB Test Mode Banner (INV-10.3) -->
    <div
      v-if="isTestMode && isResultActive"
      class="flex items-center justify-between gap-3 border-b border-[var(--zinc-800)] bg-[var(--zinc-900)] px-4 py-2 text-xs font-medium text-[var(--reme-white)]"
    >
      <span>
        ТЕСТОВЫЙ РЕЖИМ — ПРОМОКОД НЕДЕЙСТВИТЕЛЕН · заявка не сохраняется и остаток призов не
        меняется
      </span>
      <button
        type="button"
        class="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-control border border-[var(--zinc-600)] px-3 text-xs text-[var(--reme-white)] dense:min-h-9 [@media(hover:hover)]:hover:bg-[var(--zinc-800)]"
        @click="emit('resetResult')"
      >
        <RotateCcw class="h-3 w-3" />
        Сбросить
      </button>
    </div>

    <!-- Unified Brand Header (omitted in compact Tilda iframe embed where parent page owns chrome) -->
    <header
      v-if="!embedded"
      class="border-b"
      :class="
        directSelect
          ? 'cursor-pointer hover:outline hover:outline-2 hover:outline-[var(--cmp-accent)]'
          : ''
      "
      :style="{
        backgroundColor: 'var(--cmp-header-bg)',
        borderColor: 'var(--cmp-header-border)',
      }"
      @click="directSelect && emit('focusZone', 'appearance')"
    >
      <div
        class="mx-auto flex h-14 max-w-[var(--cmp-content-width)] items-center justify-between gap-3 px-[var(--cmp-gutter)] @3xl:h-17"
      >
        <div class="flex items-center gap-4">
          <img
            v-if="campaign.showLogo && campaign.logoImagePath"
            :src="campaign.logoImagePath"
            alt="Re’Me Clinic"
            class="h-[24px] w-auto object-contain @3xl:h-[28px]"
          />
          <RemeMark
            v-else-if="campaign.showLogo"
            variant="wordmark"
            crop="trimmed"
            class="h-[20px] w-auto @3xl:h-[24px]"
          />
        </div>

        <div class="flex shrink-0 items-center gap-2.5 @3xl:gap-4">
          <div
            v-if="campaign.showCountdown && screenState === 'wheel'"
            class="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium tabular-nums"
            :style="{
              color: 'var(--cmp-ink-secondary)',
            }"
          >
            <Clock class="h-3.5 w-3.5 shrink-0 opacity-80" />
            <span class="sr-only @md:not-sr-only">До конца акции</span>
            <span>{{ campaign.countdownLabel }}</span>
          </div>

          <button
            type="button"
            class="inline-flex min-h-11 items-center px-1 text-xs font-medium underline underline-offset-4 transition-opacity hover:opacity-80"
            :style="{ color: 'var(--cmp-ink)' }"
            @click.stop="openRules"
          >
            Правила
          </button>
        </div>
      </div>
    </header>

    <!-- STATE: BRANDED LOADING SKELETON (Zero CLS) -->
    <main
      v-if="screenState === 'loading'"
      class="flex flex-1 flex-col justify-center"
      aria-busy="true"
      aria-label="Загрузка акции"
    >
      <!-- Same frame and grid areas as the live page, so the swap does not move anything. -->
      <div class="campaign-participation">
        <div class="campaign-offer space-y-3">
          <UiSkeleton height-class="h-4" width-class="w-48" />
          <UiSkeleton height-class="h-9 @3xl:h-12" width-class="w-full max-w-[19ch]" />
          <UiSkeleton height-class="h-5" width-class="w-full max-w-[44ch]" />
        </div>
        <div class="campaign-wheel">
          <div class="mx-auto aspect-square w-full max-w-[min(73cqw,20.5rem)] @3xl:max-w-[31rem]">
            <UiSkeleton height-class="h-full" width-class="w-full" rounded-class="rounded-full" />
          </div>
          <UiSkeleton class="mx-auto mt-3 @3xl:mt-5" height-class="h-4" width-class="w-56" />
        </div>
        <div class="campaign-registration space-y-3">
          <UiSkeleton height-class="h-4" width-class="w-32" />
          <UiSkeleton height-class="h-11" width-class="w-full" />
          <UiSkeleton height-class="h-11" width-class="w-full" />
          <UiSkeleton height-class="h-12" width-class="w-full" rounded-class="rounded-[12px]" />
        </div>
      </div>
    </main>

    <!-- STATE: LIFECYCLE & FALLBACK VIEWS -->
    <main
      v-else-if="
        screenState === 'prestart' ||
        screenState === 'paused' ||
        screenState === 'ended' ||
        screenState === 'exhausted' ||
        screenState === 'already-participated' ||
        screenState === 'maintenance'
      "
      class="mx-auto flex w-full max-w-[var(--cmp-content-width)] flex-1 flex-col justify-center px-[var(--cmp-gutter)] py-12 text-center"
    >
      <div
        class="mx-auto w-full max-w-[var(--cmp-message-width)] border-t py-8 @3xl:py-12"
        :style="{
          borderColor: 'var(--cmp-panel-border)',
          color: 'var(--cmp-ink)',
        }"
      >
        <div
          class="mx-auto flex h-12 w-12 items-center justify-center rounded-full"
          :style="{
            backgroundColor: 'var(--cmp-badge-bg)',
            color: 'var(--cmp-badge-ink)',
          }"
        >
          <Clock v-if="screenState === 'prestart'" class="h-5 w-5" />
          <PauseCircle v-else-if="screenState === 'paused'" class="h-5 w-5" />
          <Gift v-else-if="screenState === 'exhausted'" class="h-5 w-5" />
          <Wrench v-else-if="screenState === 'maintenance'" class="h-5 w-5" />
          <ShieldCheck v-else class="h-5 w-5" />
        </div>

        <h1 tabindex="-1" class="reme-display mt-4 text-title tracking-tight @3xl:text-title-lg">
          <template v-if="screenState === 'prestart'">
            Старт {{ campaign.startsAtLabel }} в 00:00 МСК
          </template>
          <template v-else-if="screenState === 'paused'">Обновляем условия акции Re’Me</template>
          <template v-else-if="screenState === 'exhausted'">
            Призовой фонд акции исчерпан
          </template>
          <template v-else-if="screenState === 'ended'">
            {{ campaign.customEndedHeadline || 'Выдача сертификатов завершена' }}
          </template>
          <template v-else-if="screenState === 'already-participated'">
            Этот номер уже участвовал в акции
          </template>
          <template v-else>Страница временно недоступна</template>
        </h1>

        <p class="mt-3 text-base leading-normal" :style="{ color: 'var(--cmp-ink-secondary)' }">
          <template v-if="screenState === 'prestart'">
            Колесо фортуны откроется по расписанию. Вы можете записаться на консультацию
            врача-косметолога Re’Me уже сейчас.
          </template>
          <template v-else-if="screenState === 'paused'">
            Все ранее выданные сертификаты остаются действительными. Попробуйте вернуться чуть позже
            или запишитесь онлайн.
          </template>
          <template v-else-if="screenState === 'exhausted'">
            Все подарки по этой акции уже разобраны. Ранее выданные сертификаты действуют до даты на
            вашей карточке.
          </template>
          <template v-else-if="screenState === 'ended'">
            {{
              campaign.customEndedDescription ||
              'Ранее полученные сертификаты действуют до даты, указанной на вашей карточке подарка.'
            }}
          </template>
          <template v-else-if="screenState === 'already-participated'">
            Для защиты ваших данных мы не показываем промокод в новом браузере. Просто назовите ваш
            номер телефона администратору Re’Me Clinic — подарок уже закреплён за вами.
          </template>
          <template v-else>
            Проводим плановое обновление сервиса. Записаться на процедуру можно онлайн или по
            телефону клиники +7 499 372 27 97.
          </template>
        </p>

        <div class="mt-7 flex flex-wrap items-center justify-center gap-3">
          <a
            :href="campaign.sqnsBookingUrl"
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex min-h-12 items-center justify-center gap-2 px-6 text-base font-medium text-[var(--cmp-accent-ink)] transition-opacity duration-[var(--duration-fast)] [@media(hover:hover)]:hover:opacity-92"
            :style="{
              backgroundColor: 'var(--cmp-accent)',
              borderRadius: 'var(--cmp-radius-cta)',
            }"
            @click="emit('sqnsClick')"
          >
            <span>Записаться в Re’Me Clinic</span>
            <ArrowUpRight class="h-4 w-4" />
          </a>
          <a
            href="tel:+74993722797"
            class="inline-flex min-h-12 items-center justify-center gap-2 border px-5 text-base font-medium tabular-nums"
            :style="{
              borderColor: 'var(--cmp-panel-border)',
              borderRadius: 'var(--cmp-radius-cta)',
              color: 'var(--cmp-ink)',
            }"
          >
            <Phone class="h-4 w-4" />
            <span>+7 499 372 27 97</span>
          </a>
        </div>
      </div>
    </main>

    <!-- STATE: TROPHY RESULT CERTIFICATE -->
    <main
      v-else-if="isResultActive"
      class="flex flex-1 flex-col justify-between"
      :style="{ backgroundColor: 'var(--cmp-result-stage-bg)' }"
    >
      <CertificateCard
        :campaign="campaign"
        :sector="effectiveWonSector"
        :code="effectiveCode"
        :entitlement="entitlement"
        :entitlement-opaque-id="
          isTestMode ? 'test_preview' : entitlement?.opaqueLookupToken || 'preview'
        "
        :entitlement-status="entitlement?.status ?? resultStatus"
        :customer-phone="localPhone"
        :is-test-mode="isTestMode"
        :show-celebration="showCelebration"
        :show-demo-reset="mode === 'preview' || isTestMode"
        :direct-select="directSelect"
        @reset-demo="emit('resetResult')"
        @focus-result="emit('focusZone', 'result')"
        @sqns-click="emit('sqnsClick')"
      />
    </main>

    <!-- STATE: ACTIVE WHEEL + PRE-SPIN PARTICIPATION FORM -->
    <main v-else class="flex flex-1 flex-col justify-center">
      <div class="campaign-participation">
        <div
          class="campaign-offer"
          :class="{ 'preview-editable': directSelect }"
          @click="directSelect && emit('focusZone', 'appearance')"
        >
          <p v-if="campaign.eyebrow" class="campaign-eyebrow">{{ campaign.eyebrow }}</p>
          <h1 class="reme-display campaign-headline">{{ campaign.headline }}</h1>
          <p v-if="campaign.subtitle" class="campaign-summary">{{ campaign.subtitle }}</p>
        </div>

        <section ref="wheelRegion" class="campaign-wheel">
          <WheelStage
            ref="wheelStageRef"
            :sectors="effectiveSectors"
            :exhausted-mode="campaign.exhaustedMode"
            :rim-style="campaign.rimStyle"
            :selected-sector-id="selectedSectorId"
            :interactive-wedges="interactiveWedges"
            :show-x-ray="showXRay"
            @select-sector="(id) => emit('selectSector', id)"
          />

          <ul class="sr-only">
            <li v-for="sec in visibleSectors" :key="sec.id">
              {{ sec.fullTitle || sec.shortLabel }}
              <span v-if="sec.isDepleted">(разобран)</span>
            </li>
          </ul>

          <p class="campaign-wheel-note tabular-nums" :style="{ color: 'var(--cmp-ink-muted)' }">
            <strong class="font-medium" :style="{ color: 'var(--cmp-ink)' }">
              {{ campaign.isGuaranteedPrize ? 'Подарок гарантирован' : 'Ограниченный тираж' }}
            </strong>
            <span>Сертификат действует {{ campaign.expiresDisplay }}</span>
          </p>
        </section>

        <section class="campaign-registration">
          <form
            ref="participationForm"
            class="campaign-form"
            :class="{ 'preview-editable': directSelect }"
            :aria-busy="isLocked"
            novalidate
            @submit.prevent="handleFormSubmit"
            @click="directSelect && emit('focusZone', 'form')"
          >
            <!-- Hidden zero-cost anti-bot honeypot (ADR-008) -->
            <div class="sr-only" aria-hidden="true">
              <label :for="`hp-${campaign.id}`">Company website</label>
              <input
                :id="`hp-${campaign.id}`"
                v-model="honeypotValue"
                type="text"
                name="company_website"
                tabindex="-1"
                autocomplete="off"
              />
            </div>

            <div class="campaign-fields">
              <div
                v-for="field in campaign.formFields.filter((item) => item.enabled)"
                :key="field.id"
                class="campaign-field"
                :class="{ 'campaign-field-wide': field.key === 'phone' || field.type === 'select' }"
              >
                <label :for="'cmp-' + campaign.id + '-' + field.key" class="campaign-label">
                  {{ field.label }}
                  <span v-if="!field.required" class="campaign-optional">по желанию</span>
                </label>
                <input
                  v-if="field.key === 'phone'"
                  :id="'cmp-' + campaign.id + '-' + field.key"
                  :value="localPhone"
                  name="phone"
                  type="tel"
                  inputmode="tel"
                  autocomplete="tel"
                  class="campaign-control tabular-nums"
                  :required="field.required"
                  :placeholder="field.placeholder"
                  :aria-invalid="fieldErrors[field.key] ? true : undefined"
                  :aria-describedby="fieldErrors[field.key] ? fieldErrorId(field.key) : undefined"
                  @input="onPhoneInput"
                />
                <select
                  v-else-if="field.type === 'select'"
                  :id="'cmp-' + campaign.id + '-' + field.key"
                  v-model="contact[field.key]"
                  :name="field.key"
                  class="campaign-control"
                  :required="field.required"
                >
                  <option v-for="option in field.options" :key="option" :value="option">
                    {{ option }}
                  </option>
                </select>
                <input
                  v-else
                  :id="'cmp-' + campaign.id + '-' + field.key"
                  v-model="contact[field.key]"
                  :name="field.key"
                  :type="field.type"
                  :autocomplete="autocomplete[field.key]"
                  class="campaign-control"
                  :required="field.required"
                  :placeholder="field.placeholder"
                  :aria-invalid="fieldErrors[field.key] ? true : undefined"
                  :aria-describedby="fieldErrors[field.key] ? fieldErrorId(field.key) : undefined"
                  @input="clearFieldError(field.key)"
                />
                <p
                  v-if="fieldErrors[field.key]"
                  :id="fieldErrorId(field.key)"
                  class="campaign-error"
                >
                  {{ fieldErrors[field.key] }}
                </p>
              </div>
            </div>

            <!-- Two Unbundled Unchecked Consents (156-FZ Compliant) -->
            <div class="campaign-consents">
              <label class="campaign-consent">
                <input
                  v-model="pdnAccepted"
                  type="checkbox"
                  class="campaign-checkbox"
                  name="pdn"
                  required
                  :aria-invalid="fieldErrors.pdn ? true : undefined"
                  :aria-describedby="fieldErrors.pdn ? fieldErrorId('pdn') : undefined"
                  @change="clearFieldError('pdn')"
                />
                <span>
                  Даю
                  <a
                    :href="pdnUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="font-medium underline underline-offset-2"
                    :style="{ color: 'var(--cmp-accent)' }"
                    @click.stop
                  >
                    согласие на обработку ПДн
                  </a>
                  в соответствии с
                  <a
                    :href="privacyUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="font-medium underline underline-offset-2"
                    :style="{ color: 'var(--cmp-accent)' }"
                    @click.stop
                  >
                    Политикой конфиденциальности
                  </a>
                  ООО «РАЗВИТИЕ».
                </span>
              </label>
              <p
                v-if="fieldErrors.pdn"
                :id="fieldErrorId('pdn')"
                class="campaign-error campaign-error-consent"
              >
                {{ fieldErrors.pdn }}
              </p>

              <label class="campaign-consent" :style="{ color: 'var(--cmp-panel-ink-muted)' }">
                <input v-model="marketingAccepted" type="checkbox" class="campaign-checkbox" />
                <span>
                  Получать персональные предложения Re’Me Clinic (<a
                    :href="advertisingUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="underline underline-offset-2"
                    :style="{ color: 'var(--cmp-accent)' }"
                    @click.stop
                    >рекламное согласие</a
                  >, необязательно).
                </span>
              </label>
            </div>

            <p v-if="formError" role="alert" class="campaign-error">
              {{ formError }}
            </p>

            <!-- Primary Spin CTA -->
            <button
              type="submit"
              :disabled="isLocked"
              class="flex min-h-12 w-full items-center gap-2 text-base font-medium text-[var(--cmp-accent-ink)] transition-[opacity,transform] duration-[var(--duration-fast)] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 [@media(hover:hover)]:hover:opacity-92"
              :class="isPillCta ? 'justify-between py-1.5 pr-2 pl-6' : 'justify-center px-6'"
              :style="{
                backgroundColor: 'var(--cmp-accent)',
                borderRadius: 'var(--cmp-radius-cta)',
              }"
            >
              <span class="inline-flex items-center gap-2">
                <span
                  v-if="isLocked"
                  aria-hidden="true"
                  class="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
                />
                <span>
                  {{
                    localSubmitting
                      ? 'Проверяем участие…'
                      : localSpinning
                        ? 'Колесо вращается…'
                        : campaign.ctaLabel
                  }}
                </span>
              </span>
              <span
                v-if="isPillCta"
                class="flex h-9 w-9 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--cmp-accent-ink)_18%,transparent)]"
              >
                <ArrowRight class="h-4 w-4" />
              </span>
            </button>
          </form>

          <p class="campaign-terms">
            {{ campaign.minAge }}+ · 1 участие на номер{{
              campaign.nonStackable ? ' · Не суммируется' : ''
            }}
          </p>
        </section>
      </div>
    </main>

    <!-- Persistent 38-FZ Art. 24(7) Medical Contraindications Colophon -->
    <footer
      class="border-t py-4"
      :class="legalStressTest ? 'border-t-2 py-6 text-center' : ''"
      :style="{
        backgroundColor: 'var(--cmp-footer-bg)',
        borderColor: legalStressTest ? 'var(--cmp-ink)' : 'var(--cmp-footer-border)',
        color: 'var(--cmp-ink-muted)',
      }"
    >
      <div class="mx-auto max-w-[var(--cmp-content-width)] px-[var(--cmp-gutter)]">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <p
            :class="
              legalStressTest
                ? 'reme-display text-base font-medium tracking-[0.04em] uppercase @3xl:text-lg'
                : 'text-xs font-medium'
            "
            :style="{ color: 'var(--cmp-ink)' }"
          >
            {{ medicalDisclaimer }}
          </p>
          <button
            v-if="embedded"
            type="button"
            class="inline-flex min-h-11 items-center text-xs font-medium underline underline-offset-4 dense:min-h-9"
            :style="{ color: 'var(--cmp-ink)' }"
            @click.stop="openRules"
          >
            Правила акции
          </button>
        </div>
        <p class="mt-1 text-xs leading-normal">
          {{ organizerLine }}
        </p>
      </div>
    </footer>

    <!-- Mobile 360 Soft-Keyboard Safe-Area Guide (Constructor Preview Only) -->
    <div
      v-if="mode === 'preview' && showSafeArea360"
      class="pointer-events-none sticky bottom-0 z-30 flex h-[170px] items-center justify-center border-t-2 border-dashed border-[var(--status-warning-ink)] bg-[color-mix(in_srgb,var(--status-warning-bg)_92%,transparent)] px-4 text-center text-xs font-medium text-[var(--status-warning-ink)]"
    >
      Зона экранной клавиатуры (iOS / Android) · ориентир видимой области 360×640
    </div>

    <!-- Standalone First-Visit Non-Obstructive Cookie Bar (Zero overlap, strictly gates third-party pixels) -->
    <aside
      v-if="mode === 'standalone' && cookieVisible"
      aria-label="Уведомление об использовании файлов cookie"
      class="no-print border-t py-3"
      :style="{
        backgroundColor: 'var(--cmp-header-bg)',
        borderColor: 'var(--cmp-header-border)',
        color: 'var(--cmp-ink)',
      }"
    >
      <div
        class="mx-auto flex max-w-[var(--cmp-content-width)] flex-col gap-3 px-[var(--cmp-gutter)] @3xl:flex-row @3xl:items-center @3xl:justify-between"
      >
        <p class="text-xs leading-relaxed" :style="{ color: 'var(--cmp-ink-secondary)' }">
          Мы используем cookie для аналитики посещаемости (Яндекс.Метрика, VK). Отказ не влияет на
          участие в акции и получение сертификата.
        </p>
        <div class="flex shrink-0 items-center gap-2">
          <button
            type="button"
            class="min-h-11 rounded-control border px-3.5 text-sm font-medium"
            :style="{
              borderColor: 'var(--cmp-panel-border)',
              color: 'var(--cmp-ink)',
            }"
            @click="handleDeclineCookies"
          >
            Только необходимые
          </button>
          <button
            type="button"
            class="min-h-11 rounded-control px-4 text-sm font-medium transition-opacity duration-[var(--duration-fast)] [@media(hover:hover)]:hover:opacity-90"
            :style="{
              backgroundColor: 'var(--cmp-accent)',
              color: 'var(--cmp-accent-ink)',
            }"
            @click="handleAcceptCookies"
          >
            Принять
          </button>
        </div>
      </div>
    </aside>

    <!-- Scoped Rules Modal (Unified Reka UI Dialog) -->
    <UiDialog
      v-model:open="rulesOpen"
      title="Правила акции Re’Me Clinic"
      :portal-to="rootRef || 'body'"
    >
      <div
        class="space-y-3 text-sm leading-normal"
        :style="{ color: 'var(--cmp-panel-ink-muted)' }"
      >
        <p>
          Организатор акции: {{ organizerLine }} Период проведения: {{ campaign.startsAtLabel }} —
          {{ campaign.endsAtLabel }} по московскому времени (до 23:59 МСК).
        </p>
        <p>
          Участие доступно 1 раз на номер телефона. Полученный сертификат действует
          {{ campaign.expiresDisplay }}, применяется однократно для пациентов
          {{ campaign.minAge }}+{{
            campaign.nonStackable
              ? ' и не суммируется с другими акциями и бонусной программой клиники'
              : ''
          }}.
        </p>
        <p>
          Выбор подарка выполняется сервером случайным образом с учётом настроенного тиража и
          вероятностей секторов (вероятность выпадения различных подарков может отличаться).
        </p>
      </div>
      <template #footer>
        <button
          type="button"
          class="min-h-11 rounded-control px-5 text-sm font-medium text-[var(--cmp-accent-ink)] transition-opacity duration-[var(--duration-fast)] [@media(hover:hover)]:hover:opacity-90"
          :style="{ backgroundColor: 'var(--cmp-accent)' }"
          @click="rulesOpen = false"
        >
          Понятно
        </button>
      </template>
    </UiDialog>
  </div>
</template>

<style scoped>
.campaign-participation {
  display: grid;
  grid-template-areas: 'offer' 'wheel' 'form';
  align-content: center;
  gap: 1rem;
  width: min(100%, var(--cmp-content-width));
  margin-inline: auto;
  padding: 1.125rem var(--cmp-gutter) 1.75rem;
}

.campaign-offer {
  grid-area: offer;
  min-width: 0;
}

.campaign-eyebrow {
  color: var(--cmp-ink-secondary);
  font-size: 0.8125rem;
  font-weight: 500;
  line-height: 1.125rem;
}

.campaign-headline {
  max-width: 22ch;
  margin-block-start: 0.5rem;
  font-size: clamp(1.625rem, 6.9cqw, 2.5rem);
  line-height: 1.1;
  letter-spacing: -0.035em;
  overflow-wrap: anywhere;
  text-wrap: balance;
}

.campaign-summary {
  max-width: 48ch;
  margin-block-start: 0.75rem;
  color: var(--cmp-ink-secondary);
  font-size: 0.875rem;
  line-height: 1.25rem;
}

.campaign-wheel {
  grid-area: wheel;
  align-self: center;
  min-width: 0;
  text-align: center;
}

.campaign-wheel-note {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.125rem;
  margin-block-start: 0.75rem;
  font-size: 0.75rem;
  line-height: 1rem;
  text-wrap: balance;
}

/* A wheel under ~31rem would render the prize descriptor below 9px: show the centred nominal only. */
@container (width < 64rem) {
  .campaign-wheel :deep(.wheel-label-full) {
    display: none;
  }

  .campaign-wheel :deep(.wheel-label-compact) {
    display: inline;
  }
}

.campaign-field,
.campaign-consent {
  scroll-margin-block-start: 1rem;
}

.campaign-registration {
  grid-area: form;
  min-width: 0;
  padding: clamp(1rem, 3cqw, 1.5rem);
  color: var(--cmp-panel-ink);
  background: var(--cmp-panel-bg);
  border-radius: var(--radius-card-token);
}

.campaign-form,
.campaign-fields {
  display: grid;
  gap: 0.75rem;
}

.campaign-label {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.15rem 0.5rem;
  margin-block-end: 0.375rem;
  font-size: 0.8125rem;
  font-weight: 500;
}

.campaign-optional,
.campaign-terms {
  color: var(--cmp-panel-ink-muted);
  font-size: 0.75rem;
  font-weight: 400;
}

.campaign-control {
  width: 100%;
  min-height: 2.75rem;
  padding-inline: 0.75rem;
  color: var(--reme-ink-900);
  background: var(--reme-white);
  border: 1px solid var(--cmp-input-border);
  border-radius: var(--radius-control-token);
  font-size: 1rem;
}

select.campaign-control {
  appearance: auto;
}

.campaign-control::placeholder {
  color: var(--reme-stone-600);
}

.campaign-control[aria-invalid='true'] {
  border-color: var(--surface-status-danger);
}

.campaign-error {
  margin-block: 0.375rem 0;
  color: var(--surface-status-danger);
  font-size: 0.8125rem;
  line-height: 1.125rem;
}

/* Aligns the consent error with the consent text, past the checkbox. */
.campaign-error-consent {
  margin-block: 0 0.25rem;
  padding-inline-start: 1.75rem;
}

.campaign-consents {
  border-block-start: 1px solid color-mix(in srgb, var(--cmp-panel-ink) 14%, transparent);
  padding-block-start: 0.5rem;
}

.campaign-consent {
  display: flex;
  align-items: flex-start;
  gap: 0.625rem;
  min-height: 2.75rem;
  padding-block: 0.25rem;
  font-size: 0.8125rem;
  line-height: 1.45;
  cursor: pointer;
}

.campaign-checkbox {
  flex: none;
  width: 1.125rem;
  height: 1.125rem;
  margin-block-start: 0.0625rem;
  accent-color: var(--cmp-accent);
}

.campaign-terms {
  margin-block-start: 0.75rem;
  line-height: 1.5;
}

@container (min-width: 31rem) {
  .campaign-fields {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .campaign-field-wide {
    grid-column: 1 / -1;
  }
}

@container (min-width: 48rem) {
  .campaign-participation {
    grid-template-areas: 'wheel offer' 'wheel form';
    grid-template-columns: minmax(0, 1.15fr) minmax(20rem, 1fr);
    gap: 1.25rem clamp(1.5rem, 5cqw, 5rem);
    padding-block: clamp(2rem, 4cqw, 4rem);
  }

  /* Top line shared with the offer: the wheel never moves when the text column
     reflows (late web font, validation messages). */
  .campaign-wheel {
    align-self: start;
  }

  .campaign-headline {
    max-width: 19ch;
    font-size: clamp(2rem, 3.85cqw, 3rem);
  }

  .campaign-summary {
    font-size: 1rem;
    line-height: 1.5rem;
  }

  .campaign-wheel-note {
    flex-flow: row wrap;
    justify-content: center;
    column-gap: 0.5rem;
    margin-block-start: 1.25rem;
  }
}

@media (hover: hover) {
  .preview-editable:hover {
    outline: 2px solid var(--cmp-accent);
    outline-offset: 4px;
    cursor: pointer;
  }
}
</style>
