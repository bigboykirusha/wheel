<script setup lang="ts">
import {
  ArrowLeft,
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
    /** Constructor preview: which step of the wheel screen to show. */
    previewStep?: 'intro' | 'form'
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
    previewStep: undefined,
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
// A certificate recovered on load is not a result of the visitor's action:
// focus stays at the document start instead of ringing the heading.
const visitorActed = ref(false)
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

/**
 * The wheel screen has two steps in one place, so a phone never scrolls between the wheel and
 * the form: `intro` (headline, wheel, one button), then `form`. While the wheel spins the intro
 * comes back with the button locked.
 */
const step = ref<'intro' | 'form'>('intro')
const view = computed(() => (localSpinning.value ? 'spin' : step.value))
const introCta = ref<HTMLButtonElement | null>(null)
/** Step changes fade in; the first paint does not, so the headline is never held back. */
const stepped = ref(false)

// The constructor drives the step from its tab; a test spin or «Сбросить» returns to it.
watch(
  [() => props.previewStep, () => props.screenState],
  ([next]) => {
    if (next && !localSpinning.value) step.value = next
  },
  { immediate: true }
)

/**
 * After a step change, focus `control` and keep `region` in view. On our own page the step starts
 * where the old one did, so only a page scrolled past its top is brought back. In a Tilda frame
 * the frame's viewport says nothing (an inline block grows to its content): focus natively, so the
 * browser scrolls the host, then ask against the host viewport and bring the region in if cut off.
 */
async function revealStep(
  control: HTMLElement | null | undefined,
  region: HTMLElement | null,
  block: ScrollLogicalPosition = 'center'
) {
  if (window.self !== window.top) {
    control?.focus()
    if (!region || (await fullyVisible(region))) return
    region.scrollIntoView({ block })
    // Some engines (WebKit) do not scroll a cross-origin host: ask the Tilda snippet to do it.
    if (!(await fullyVisible(region))) {
      const top = Math.max(0, Math.round(region.getBoundingClientRect().top + window.scrollY))
      window.parent.postMessage({ type: 'reme-wheel:reveal', top }, '*')
    }
    return
  }
  const top = rootRef.value?.querySelector('.campaign-participation')?.getBoundingClientRect().top
  if (top !== undefined && top < 0) rootRef.value?.scrollIntoView({ block: 'start' })
  control?.focus({ preventScroll: true })
}

function openForm() {
  if (isLocked.value) return
  stepped.value = true
  step.value = 'form'
  // A touch screen gets the title, not the phone field: an on-screen keyboard opening with the
  // form would cover the consents and the button before the visitor has seen them.
  const touch = window.matchMedia('(pointer: coarse)').matches
  void nextTick(() =>
    revealStep(
      touch
        ? rootRef.value?.querySelector<HTMLElement>('#campaign-form-title')
        : participationForm.value?.querySelector<HTMLElement>('input:not([tabindex="-1"]), select'),
      rootRef.value?.querySelector<HTMLElement>('.campaign-registration') ?? null,
      'start'
    )
  )
}

function backToWheel() {
  // While a submit runs the form stays: its answer (an error) must land where it is seen.
  if (localSubmitting.value) return
  stepped.value = true
  step.value = 'intro'
  void nextTick(() => revealStep(introCta.value, wheelRegion.value))
}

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
    // In a Tilda frame focus natively and at once, as before, so the browser does its own host
    // scrolling. The frame's own viewport says nothing (an inline block grows to its content), so
    // then ask against the host page and centre the label too if it is still cut off.
    if (window.self !== window.top) {
      control.focus()
      if (!(await fullyVisible(holder))) holder.scrollIntoView({ block: 'center' })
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
    if (
      props.mode === 'standalone' &&
      previous === 'wheel' &&
      state !== 'wheel' &&
      visitorActed.value
    ) {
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

  step.value = 'intro'
  localSpinning.value = true
  showCelebration.value = false
  announcement.value = 'Тестовая прокрутка колеса…'
  // The submit button that started it is now hidden: keep focus on the locked start button.
  void nextTick(() => {
    if (document.activeElement === document.body || !document.activeElement)
      introCta.value?.focus({ preventScroll: true })
  })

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
      step.value = 'form'
      return
    }

    // Locate server-chosen winning sector index on the visible wheel
    const list = visibleSectors.value
    const winIdx = Math.max(
      0,
      list.findIndex((s) => s.id === res.winningSectorId)
    )

    localSubmitting.value = false
    step.value = 'intro'
    localSpinning.value = true
    showCelebration.value = false
    announcement.value = 'Колесо вращается…'
    emit('spinStart')
    // The form gives way to the wheel: keep focus on the (locked) start button, not on <body>.
    await nextTick()
    const stage = wheelRegion.value
    if (window.self !== window.top) {
      void revealStep(introCta.value, stage)
    } else {
      introCta.value?.focus({ preventScroll: true })
    }
    if (
      window.self === window.top &&
      stage &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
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
    step.value = 'form'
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
    @pointerdown.capture="visitorActed = true"
    @click.capture="visitorActed = true"
    @keydown.capture="visitorActed = true"
  >
    <p class="sr-only" aria-live="polite">{{ announcement }}</p>

    <!-- Persistent Zero-DB Test Mode Banner (INV-10.3) -->
    <div
      v-if="isTestMode && isResultActive"
      class="flex items-center justify-between gap-3 border-b border-[var(--zinc-800)] bg-[var(--zinc-900)] px-4 py-2 text-caption font-medium text-[var(--reme-white)]"
    >
      <span>
        ТЕСТОВЫЙ РЕЖИМ — ПРОМОКОД НЕДЕЙСТВИТЕЛЕН · заявка не сохраняется и остаток призов не
        меняется
      </span>
      <button
        type="button"
        class="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-control border border-[var(--zinc-600)] px-3 text-caption text-[var(--reme-white)] dense:min-h-9 [@media(hover:hover)]:hover:bg-[var(--zinc-800)]"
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
          ? 'cursor-pointer [@media(hover:hover)]:hover:outline [@media(hover:hover)]:hover:outline-2 [@media(hover:hover)]:hover:outline-[var(--cmp-accent)]'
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
            class="inline-flex items-center gap-1.5 whitespace-nowrap text-caption font-medium tabular-nums"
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
            class="inline-flex min-h-11 items-center px-1 text-caption font-medium underline underline-offset-4 transition-opacity [@media(hover:hover)]:hover:opacity-80"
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
      <div class="campaign-participation" data-view="intro">
        <div class="campaign-offer space-y-3">
          <UiSkeleton height-class="h-9 @3xl:h-12" width-class="w-full max-w-[19ch]" />
          <UiSkeleton
            class="hidden @3xl:block"
            height-class="h-5"
            width-class="w-full max-w-[40ch]"
          />
        </div>
        <div class="campaign-wheel">
          <div class="mx-auto aspect-square w-full max-w-[min(80cqw,22rem)] @3xl:max-w-[32rem]">
            <UiSkeleton height-class="h-full" width-class="w-full" rounded-class="rounded-full" />
          </div>
        </div>
        <div class="campaign-start space-y-3">
          <UiSkeleton height-class="h-14" width-class="w-full" rounded-class="rounded-[14px]" />
          <UiSkeleton class="mx-auto @3xl:mx-0" height-class="h-4" width-class="w-56" />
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
        class="mx-auto w-full max-w-[var(--cmp-message-width)] py-8 @3xl:py-12"
        :style="{ color: 'var(--cmp-ink)' }"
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

        <p class="mt-3 text-body-lg leading-normal" :style="{ color: 'var(--cmp-ink-secondary)' }">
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
            class="inline-flex min-h-12 items-center justify-center gap-2 px-6 text-body-lg font-medium text-[var(--cmp-accent-ink)] transition-opacity duration-[var(--duration-fast)] [@media(hover:hover)]:hover:opacity-92"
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
            class="inline-flex min-h-12 items-center justify-center gap-2 border px-5 text-body-lg font-medium tabular-nums"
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

    <!-- STATE: ACTIVE WHEEL. Two steps in place: the wheel and one button, then a short form. -->
    <main v-else class="flex flex-1 flex-col justify-center">
      <div class="campaign-participation" :data-view="view" :data-stepped="stepped || undefined">
        <div
          class="campaign-offer"
          :class="{ 'preview-editable': directSelect }"
          @click="directSelect && emit('focusZone', 'appearance')"
        >
          <p v-if="campaign.eyebrow" class="campaign-eyebrow">{{ campaign.eyebrow }}</p>
          <h1 class="reme-display campaign-headline">{{ campaign.headline }}</h1>
          <p v-if="campaign.subtitle" class="campaign-summary">{{ campaign.subtitle }}</p>
        </div>

        <section ref="wheelRegion" class="campaign-wheel" aria-label="Колесо подарков">
          <div class="campaign-wheel-halo" aria-hidden="true" />
          <WheelStage
            ref="wheelStageRef"
            size-class="w-full max-w-[min(80cqw,22rem)] @3xl:max-w-[32rem]"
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
        </section>

        <div class="campaign-start">
          <button
            ref="introCta"
            type="button"
            class="campaign-cta"
            :class="{ 'campaign-cta-pill': isPillCta }"
            :aria-disabled="isLocked || undefined"
            @click="openForm"
          >
            <span class="inline-flex items-center gap-2.5">
              <span
                v-if="localSpinning"
                aria-hidden="true"
                class="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
              />
              <span>{{ localSpinning ? 'Колесо вращается…' : campaign.ctaLabel }}</span>
            </span>
            <span v-if="isPillCta && !localSpinning" class="campaign-cta-arrow" aria-hidden="true">
              <ArrowRight class="h-4 w-4" />
            </span>
          </button>
          <p class="campaign-note tabular-nums">
            <span class="campaign-note-strong">
              {{ campaign.isGuaranteedPrize ? 'Подарок гарантирован' : 'Ограниченный тираж' }}
            </span>
            <span aria-hidden="true"> · </span>
            <span>сертификат действует {{ campaign.expiresDisplay }}</span>
          </p>
        </div>

        <section class="campaign-registration" aria-labelledby="campaign-form-title">
          <button
            type="button"
            class="campaign-back"
            :aria-disabled="localSubmitting || undefined"
            @click="backToWheel"
          >
            <ArrowLeft class="h-4 w-4" aria-hidden="true" />
            <span>К колесу</span>
          </button>
          <h2 id="campaign-form-title" tabindex="-1" class="reme-display campaign-form-title">
            Куда закрепить подарок?
          </h2>
          <p class="campaign-form-lead">
            Подарок закрепится за номером телефона — по нему вас узнают в клинике.
          </p>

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

            <!-- Two Unbundled Unchecked Consents (152-FZ) -->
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
                    class="campaign-link"
                    @click.stop
                  >
                    согласие на обработку ПДн
                  </a>
                  в соответствии с
                  <a
                    :href="privacyUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="campaign-link"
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

              <label class="campaign-consent campaign-consent-quiet">
                <input v-model="marketingAccepted" type="checkbox" class="campaign-checkbox" />
                <span>
                  Получать персональные предложения Re’Me Clinic (<a
                    :href="advertisingUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="campaign-link"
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
              class="campaign-cta"
              :class="{ 'campaign-cta-pill': isPillCta }"
            >
              <span class="inline-flex items-center gap-2.5">
                <span
                  v-if="isLocked"
                  aria-hidden="true"
                  class="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
                />
                <span>{{ localSubmitting ? 'Проверяем участие…' : campaign.ctaLabel }}</span>
              </span>
              <span v-if="isPillCta && !isLocked" class="campaign-cta-arrow" aria-hidden="true">
                <ArrowRight class="h-4 w-4" />
              </span>
            </button>
          </form>

          <p class="campaign-terms">
            {{ campaign.minAge }}+ · 1 участие на номер{{
              campaign.nonStackable ? ' · не суммируется с другими акциями' : ''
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
                ? 'reme-display text-body-lg font-medium tracking-[0.04em] uppercase @3xl:text-section'
                : 'text-caption font-medium'
            "
            :style="{ color: 'var(--cmp-ink)' }"
          >
            {{ medicalDisclaimer }}
          </p>
          <button
            v-if="embedded"
            type="button"
            class="inline-flex min-h-11 items-center text-caption font-medium underline underline-offset-4 dense:min-h-9"
            :style="{ color: 'var(--cmp-ink)' }"
            @click.stop="openRules"
          >
            Правила акции
          </button>
        </div>
        <p class="mt-1 text-caption leading-normal">
          {{ organizerLine }}
        </p>
      </div>
    </footer>

    <!-- Mobile 360 Soft-Keyboard Safe-Area Guide (Constructor Preview Only) -->
    <div
      v-if="mode === 'preview' && showSafeArea360"
      class="pointer-events-none sticky bottom-0 z-30 flex h-[170px] items-center justify-center border-t-2 border-dashed border-[var(--status-warning-ink)] bg-[color-mix(in_srgb,var(--status-warning-bg)_92%,transparent)] px-4 text-center text-caption font-medium text-[var(--status-warning-ink)]"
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
        <p class="text-caption leading-relaxed" :style="{ color: 'var(--cmp-ink-secondary)' }">
          Мы используем cookie для аналитики посещаемости (Яндекс.Метрика, VK). Отказ не влияет на
          участие в акции и получение сертификата.
        </p>
        <div class="flex shrink-0 items-center gap-2">
          <button
            type="button"
            class="min-h-11 rounded-control border px-3.5 text-body font-medium"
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
            class="min-h-11 rounded-control px-4 text-body font-medium transition-opacity duration-[var(--duration-fast)] [@media(hover:hover)]:hover:opacity-90"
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
        class="space-y-3 text-body leading-normal"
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
          class="min-h-11 rounded-control px-5 text-body font-medium text-[var(--cmp-accent-ink)] transition-opacity duration-[var(--duration-fast)] [@media(hover:hover)]:hover:opacity-90"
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
/* Wheel screen, phone first: headline, wheel and one button fit 360×640; the form takes their
   place on its own step, so nobody scrolls between the wheel and the fields. */
.campaign-participation {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-areas: 'offer' 'wheel' 'start';
  align-content: center;
  gap: 1.25rem;
  width: min(100%, var(--cmp-content-width));
  margin-inline: auto;
  padding: 1rem var(--cmp-gutter) 1.5rem;
  /* The turned rotor's square box and the halo reach past a phone's edge; nothing visible is lost. */
  overflow-x: clip;
}

.campaign-participation[data-view='form'] {
  grid-template-areas: 'form';
  align-content: start;
}

.campaign-participation[data-view='form'] .campaign-wheel,
.campaign-participation[data-view='form'] .campaign-start,
.campaign-participation:not([data-view='form']) .campaign-registration {
  display: none;
}

/* The page keeps its h1 for assistive tech while the form step shows its own title. */
.campaign-participation[data-view='form'] .campaign-offer {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.campaign-offer,
.campaign-start,
.campaign-registration {
  min-width: 0;
}

[data-stepped] :is(.campaign-offer, .campaign-start, .campaign-registration) {
  animation: campaign-step-in var(--duration-base) var(--ease-out-standard) both;
}

.campaign-offer {
  grid-area: offer;
  text-align: center;
}

.campaign-eyebrow,
.campaign-summary {
  display: none;
}

.campaign-eyebrow {
  color: var(--cmp-ink-secondary);
  font-size: 0.8125rem;
  font-weight: 500;
  line-height: 1.125rem;
}

.campaign-headline {
  max-width: 18ch;
  margin-inline: auto;
  font-size: clamp(1.625rem, 7.2cqw, 2.25rem);
  line-height: 1.1;
  letter-spacing: -0.035em;
  overflow-wrap: anywhere;
  text-wrap: balance;
}

.campaign-summary {
  max-width: 42ch;
  margin-block-start: 1rem;
  color: var(--cmp-ink-secondary);
  font-size: 1.0625rem;
  line-height: 1.6;
}

.campaign-wheel {
  position: relative;
  grid-area: wheel;
  align-self: center;
  min-width: 0;
  isolation: isolate;
}

/* A soft warm light under the wheel gives it weight on the page. */
.campaign-wheel-halo {
  position: absolute;
  inset: 12% 10% 0;
  z-index: -1;
  border-radius: 50%;
  background: radial-gradient(
    closest-side,
    color-mix(in srgb, var(--cmp-accent) 22%, transparent),
    transparent
  );
  filter: blur(28px);
  transform: translateY(8%);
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

.campaign-start {
  display: grid;
  grid-area: start;
  gap: 0.75rem;
  justify-items: stretch;
}

.campaign-cta {
  position: relative;
  display: flex;
  width: 100%;
  min-height: 3.5rem;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding-inline: 1.75rem;
  color: var(--cmp-accent-ink);
  background: var(--cmp-accent);
  border-radius: var(--cmp-radius-cta);
  font-size: 1.0625rem;
  font-weight: 600;
  letter-spacing: -0.005em;
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 0.16),
    0 1px 2px rgb(31 29 26 / 0.14),
    0 14px 28px -16px color-mix(in srgb, var(--cmp-accent) 80%, #000);
  transition:
    transform var(--duration-fast) var(--ease-out-standard),
    opacity var(--duration-fast) var(--ease-out-standard);
}

.campaign-cta-pill {
  justify-content: space-between;
  padding-inline: 1.75rem 0.5rem;
}

.campaign-cta-arrow {
  display: flex;
  width: 2.5rem;
  height: 2.5rem;
  align-items: center;
  justify-content: center;
  border-radius: 9999px;
  background: color-mix(in srgb, var(--cmp-accent-ink) 18%, transparent);
}

.campaign-cta:focus-visible {
  outline: 2px solid var(--cmp-accent);
  outline-offset: 3px;
}

.campaign-cta:active:not(:disabled, [aria-disabled='true']) {
  transform: scale(0.985);
}

.campaign-cta:disabled,
.campaign-cta[aria-disabled='true'] {
  cursor: progress;
  opacity: 0.82;
}

@media (hover: hover) {
  .campaign-cta:hover:not(:disabled, [aria-disabled='true']) {
    transform: translateY(-1px);
  }
}

.campaign-note {
  color: var(--cmp-ink-muted);
  font-size: 0.75rem;
  line-height: 1.125rem;
  text-align: center;
  text-wrap: balance;
}

.campaign-note-strong {
  color: var(--cmp-ink);
  font-weight: 500;
}

/* Form step */
.campaign-registration {
  grid-area: form;
  color: var(--cmp-ink);
  /* Clears a sticky host header when a Tilda frame brings the form step into view. */
  scroll-margin-block-start: 4.5rem;
}

.campaign-back {
  display: inline-flex;
  min-height: 2.75rem;
  align-items: center;
  gap: 0.375rem;
  margin-inline-start: -0.5rem;
  padding-inline: 0.5rem;
  color: var(--cmp-ink-secondary);
  border-radius: var(--radius-control-token);
  font-size: 0.875rem;
  font-weight: 500;
}

.campaign-back:focus-visible {
  outline: 2px solid var(--cmp-accent);
  outline-offset: 1px;
}

.campaign-form-title {
  margin-block: 0.25rem 1rem;
  outline: none;
  font-size: 1.5rem;
  line-height: 1.2;
  letter-spacing: -0.025em;
}

/* On a phone the lead would push the button below the fold; the field label says enough. */
.campaign-form-lead {
  display: none;
  margin-block: -0.625rem 1.25rem;
  color: var(--cmp-ink-secondary);
  font-size: 0.875rem;
  line-height: 1.25rem;
}

.campaign-field,
.campaign-consent {
  scroll-margin-block-start: 1rem;
}

.campaign-form {
  display: grid;
  gap: 1rem;
}

.campaign-fields {
  display: grid;
  gap: 0.875rem;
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
  color: var(--cmp-ink-muted);
  font-size: 0.75rem;
  font-weight: 400;
}

.campaign-control {
  width: 100%;
  min-height: 3rem;
  padding-inline: 0.9375rem;
  color: var(--reme-ink-900);
  background: var(--reme-white);
  border: 1px solid var(--cmp-input-border);
  border-radius: 12px;
  font-size: 1.0625rem;
  transition: border-color var(--duration-fast) var(--ease-out-standard);
}

.campaign-control:focus-visible {
  border-color: var(--cmp-accent);
  outline: 3px solid color-mix(in srgb, var(--cmp-accent) 28%, transparent);
  outline-offset: 0;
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
  padding-inline-start: 2rem;
}

.campaign-consent {
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
  min-height: 2.75rem;
  padding-block: 0.25rem;
  font-size: 0.8125rem;
  line-height: 1.45;
  cursor: pointer;
}

.campaign-consent-quiet {
  color: var(--cmp-ink-secondary);
}

.campaign-link {
  color: var(--cmp-accent);
  font-weight: 500;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.campaign-checkbox {
  flex: none;
  width: 1.25rem;
  height: 1.25rem;
  margin-block-start: 0;
  accent-color: var(--cmp-accent);
}

.campaign-terms {
  margin-block-start: 0.875rem;
  line-height: 1.5;
  text-align: center;
}

@keyframes campaign-step-in {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
}

@media (prefers-reduced-motion: reduce) {
  [data-stepped] :is(.campaign-offer, .campaign-start, .campaign-registration) {
    animation: none;
  }

  .campaign-cta {
    transition: none;
  }
}

@container (min-width: 31rem) {
  .campaign-fields {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .campaign-field-wide {
    grid-column: 1 / -1;
  }
}

/* Desktop: the wheel stays on the left through both steps; the right column holds either the
   offer and its one button, or the form. */
@container (min-width: 48rem) {
  .campaign-participation,
  .campaign-participation[data-view='form'] {
    grid-template-columns: minmax(0, 1.1fr) minmax(20rem, 1fr);
    grid-template-rows: 1fr auto auto 1fr;
    grid-template-areas: 'wheel .' 'wheel offer' 'wheel start' 'wheel .';
    align-content: stretch;
    column-gap: clamp(2rem, 6cqw, 6rem);
    row-gap: 1.75rem;
    padding-block: clamp(2rem, 5cqw, 4.5rem);
  }

  .campaign-participation[data-view='form'] {
    grid-template-areas: 'wheel .' 'wheel form' 'wheel form' 'wheel .';
  }

  .campaign-participation[data-view='form'] .campaign-wheel {
    display: block;
  }

  .campaign-offer {
    align-self: end;
    text-align: left;
  }

  .campaign-eyebrow {
    display: block;
    margin-block-end: 0.75rem;
  }

  .campaign-summary {
    display: block;
  }

  .campaign-headline {
    max-width: 20ch;
    margin-inline: 0;
    font-size: clamp(2.125rem, 3cqw, 2.75rem);
  }

  .campaign-start {
    align-self: start;
    justify-items: start;
  }

  .campaign-start .campaign-cta {
    width: auto;
    min-width: 18rem;
  }

  .campaign-note {
    text-align: left;
  }

  .campaign-registration {
    max-width: 30rem;
  }

  .campaign-form-title {
    font-size: 1.75rem;
  }

  .campaign-form-lead {
    display: block;
  }

  .campaign-control {
    min-height: 3.25rem;
  }

  .campaign-terms {
    text-align: left;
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
