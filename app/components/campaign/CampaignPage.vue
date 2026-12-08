<script setup lang="ts">
import {
  ArrowUpRight,
  ChevronDown,
  Clock,
  Gift,
  PauseCircle,
  Phone,
  RotateCcw,
  ShieldCheck,
  Wrench,
  X,
} from '@lucide/vue'
import RemeMark from '~/components/brand/RemeMark.vue'
import CertificateCard from '~/components/campaign/CertificateCard.vue'
import UiSkeleton from '~/components/ui/UiSkeleton.vue'
import WheelStage from '~/components/wheel/WheelStage.vue'
import { formatRuPhoneInput, isValidRuPhone } from '~/utils/clipboard'
import { PDN_CONSENT } from '~~/shared/constants/domain'
import {
  formatRuNumber,
  getPresetById,
  type CampaignFormFieldView,
  type CampaignSectorView,
  type CampaignViewModel,
  type EntitlementStatus,
  type PublicScreenState,
} from '~~/shared/constants/presets'
import { isSafeHttpUrl } from '~~/shared/domain/sqns'
import {
  resolveVisibleWheelSectors,
  type WheelSectorDisplay,
  type WheelSectorInput,
} from '~~/shared/domain/wheel'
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
    selectedSectorId?: string | null
    /** Constructor preview: open the contact form on the form tab. */
    previewStep?: 'intro' | 'form'
    /** Skeleton shape while loading: certificate card during recovery, wheel otherwise. */
    loadingVariant?: 'wheel' | 'result'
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
    selectedSectorId: null,
    previewStep: undefined,
    loadingVariant: 'wheel',
  }
)

const emit = defineEmits<{
  spinStart: []
  spinComplete: [
    payload: {
      sectorId: string
      entitlement?: EntitlementViewDTO
    },
  ]
  stateChange: [nextState: PublicScreenState]
  resetResult: []
  sqnsClick: []
}>()

const rootRef = ref<HTMLElement | null>(null)
// Only a result the visitor asked for (form submit and spin) moves focus to the heading.
// A certificate recovered on load leaves focus at the document start.
const spinRequested = ref(false)
const wheelRegion = ref<HTMLElement | null>(null)
const formStageRef = ref<HTMLElement | null>(null)
const formHeadingRef = ref<HTMLElement | null>(null)
const participationForm = ref<HTMLFormElement | null>(null)
const wheelStageRef = ref<InstanceType<typeof WheelStage> | null>(null)

const isFormFirst = computed(() => props.campaign.pageLayout === 'form_first')
const contactOpen = ref(false)
const showForm = computed(() => isFormFirst.value || contactOpen.value)
const localPhone = ref('')
const contact = reactive({ name: '', messenger: '', email: '', visit_type: '' })
const autocomplete: Partial<Record<CampaignFormFieldView['key'], string>> = {
  name: 'given-name',
  email: 'email',
}
const honeypotValue = ref('')
const pdnAccepted = ref(false)
/** A validation message, or true for a field with only an invalid state. */
type FieldErrors = Record<string, string | true>
const fieldErrors = ref<FieldErrors>({})
/** A form-level message without a field (server or network). */
const formError = ref<string | null>(null)
const announcement = ref('')
const localSubmitting = ref(false)
const localSpinning = ref(false)
/** The wedge the wheel stopped on, lit for a beat before the certificate takes the stage. */
const landedSectorId = ref<string | null>(null)
const stageLeaving = ref(false)
/** The certificate arrives from a spin in this visit (not recovered on load): it gets an entrance. */
const certificateArriving = ref(false)
let landingTimer: number | undefined

const MANAGED_UPLOAD_PATH = /^\/uploads\/[a-f0-9]{32,64}\.(webp|png|jpg)$/
const safeBackgroundImagePath = computed(() => {
  const path = props.campaign.backgroundImagePath
  return path && MANAGED_UPLOAD_PATH.test(path) ? path : null
})
const safeLogoImagePath = computed(() => {
  const path = props.campaign.logoImagePath
  return path && MANAGED_UPLOAD_PATH.test(path) ? path : null
})
const enabledFormFields = computed(() => props.campaign.formFields.filter((item) => item.enabled))

function onKeydown(event: KeyboardEvent) {
  if (props.mode !== 'standalone' || event.key !== 'Escape') return
  if (localSubmitting.value) {
    event.preventDefault()
    return
  }
  if (!isFormFirst.value && contactOpen.value) {
    event.preventDefault()
    closeForm()
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  window.clearTimeout(landingTimer)
  window.removeEventListener('keydown', onKeydown)
})

/** How long the landed wedge stays lit, and the last part of it in which the wheel steps back. */
const LANDING_HOLD_MS = 550
const STAGE_EXIT_MS = 180

/**
 * The end of the draw: the wheel has stopped, the winning wedge stays lit while the others step
 * back, then the wheel fades and `reveal` shows the result. The page stays locked throughout, so
 * no second submit can start. Reduced motion, or a prize no longer on this wheel, reveals at once.
 */
function landThenReveal(sectorId: string | null, reveal: () => void) {
  window.clearTimeout(landingTimer)
  const done = () => {
    landedSectorId.value = null
    stageLeaving.value = false
    certificateArriving.value = true
    reveal()
  }
  if (!sectorId || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    done()
    return
  }
  landedSectorId.value = sectorId
  landingTimer = window.setTimeout(() => {
    stageLeaving.value = true
    landingTimer = window.setTimeout(done, STAGE_EXIT_MS)
  }, LANDING_HOLD_MS - STAGE_EXIT_MS)
}

const preset = computed(() => getPresetById(props.campaign.presetId))
const isDarkPreset = computed(() => preset.value.tone === 'dark')

const visibleSectors = computed<(CampaignSectorView & WheelSectorDisplay)[]>(() => {
  if (props.mode === 'standalone') {
    return props.campaign.sectors.filter(
      (sector): sector is CampaignSectorView & WheelSectorDisplay => 'isDepleted' in sector
    )
  }
  const sectors = props.campaign.sectors.filter(
    (sector): sector is CampaignSectorView & WheelSectorInput => 'weight' in sector
  )
  const preview = !props.simulateDepleted
    ? sectors
    : sectors.map((s, idx) => (idx === 2 ? { ...s, stockCap: 15, issuedCount: 15 } : s))
  return resolveVisibleWheelSectors(preview, props.campaign.exhaustedMode)
})

/**
 * The offer before the form: the largest ruble certificate still on the wheel, read from the
 * labels the wheel already shows (the public DTO carries no prize amounts). Depleted and hidden
 * prizes never count, and «каждому» appears only when the campaign guarantees a prize.
 */
const prizeCeilingRub = computed(() => {
  let ceiling = 0
  for (const sector of visibleSectors.value) {
    if (sector.isDepleted) continue
    const amount = /^(\d+(?:[ \u00a0\u202f]\d{3})*)\s*₽$/u.exec(sector.shortLabel.trim())?.[1]
    if (amount) ceiling = Math.max(ceiling, Number(amount.replace(/\D/g, '')))
  }
  return ceiling
})

const offerValue = computed(() => {
  const ceiling = prizeCeilingRub.value
    ? `сертификаты до ${formatRuNumber(prizeCeilingRub.value)} ₽`
    : ''
  if (props.campaign.isGuaranteedPrize) {
    return { lead: 'Подарок каждому', detail: ceiling }
  }
  return ceiling ? { lead: ceiling.charAt(0).toUpperCase() + ceiling.slice(1), detail: '' } : null
})

const effectiveWonSector = computed(() => {
  const targetId = props.entitlement?.sectorId || props.wonSectorId || props.selectedSectorId
  if (targetId) {
    const found = props.campaign.sectors.find((s) => s.id === targetId)
    if (found) return found
  }
  return props.campaign.sectors[0]
})

const effectiveCode = computed(() => {
  if (props.isTestMode) return 'TEST-0000'
  if (props.entitlement?.code) return props.entitlement.code
  if (effectiveWonSector.value?.codeMode === 'STATIC' && effectiveWonSector.value.staticCode) {
    return effectiveWonSector.value.staticCode
  }
  return props.wonCode
})

const isResultActive = computed(() => props.screenState === 'result')
const contentTag = computed(() => (props.mode === 'preview' ? 'section' : 'main'))
const isLocked = computed(() => localSubmitting.value || localSpinning.value)

const introCta = ref<HTMLButtonElement | null>(null)

watch(
  [() => props.previewStep, () => props.screenState],
  ([previewStep, state]) => {
    if (state !== 'wheel') {
      clearTimeout(landingTimer)
      landedSectorId.value = null
      stageLeaving.value = false
    }
    if (props.mode === 'preview') {
      if (state !== 'wheel' && localSpinning.value) {
        localSpinning.value = false
        announcement.value = ''
      }
      contactOpen.value = previewStep === 'form' && state === 'wheel' && !localSpinning.value
    } else if (state !== 'wheel') {
      contactOpen.value = false
    }
  },
  { immediate: true }
)

function retryWithAnotherPhone() {
  formError.value = null
  fieldErrors.value = {}
  emit('stateChange', 'wheel')
  if (!isFormFirst.value) {
    void nextTick(() => openForm())
  } else {
    void nextTick(() => {
      participationForm.value?.querySelector<HTMLElement>('input[type="tel"]')?.focus()
    })
  }
}

/** Bring the contact dialog or wheel into view on the parent Tilda page. */
async function revealInFrame(region: HTMLElement) {
  if (window.self === window.top || (await fullyVisible(region))) return
  region.scrollIntoView({ block: 'center' })
  if (!(await fullyVisible(region))) {
    const top = Math.max(0, Math.round(region.getBoundingClientRect().top + window.scrollY))
    window.parent.postMessage({ type: 'reme-wheel:reveal', top }, '*')
  }
}

function openForm() {
  if (isLocked.value) return
  contactOpen.value = true
  void nextTick(() => {
    if (props.mode !== 'standalone') return
    const formEl = formStageRef.value
    if (window.self !== window.top && formEl) {
      void revealInFrame(formEl)
    } else if (window.innerWidth < 768) {
      window.scrollTo({ top: 0, behavior: 'auto' })
    }
    const target = window.matchMedia('(pointer: coarse)').matches
      ? formHeadingRef.value
      : participationForm.value?.querySelector<HTMLElement>('input[type="tel"]')
    target?.focus({ preventScroll: true })
  })
}

function closeForm() {
  if (localSubmitting.value) return
  contactOpen.value = false
  if (props.mode !== 'standalone') return
  void nextTick(() => {
    introCta.value?.focus({ preventScroll: true })
  })
}

const pdnUrl = computed(() =>
  isSafeHttpUrl(props.campaign.pdnConsentUrl)
    ? props.campaign.pdnConsentUrl
    : 'https://reme-clinic.ru/personal-data-consent'
)
const privacyUrl = computed(() =>
  isSafeHttpUrl(props.campaign.privacyPolicyUrl)
    ? props.campaign.privacyPolicyUrl
    : 'https://reme-clinic.ru/privacy-policy'
)
const rulesUrl = computed(() =>
  isSafeHttpUrl(props.campaign.rulesUrl) ? props.campaign.rulesUrl : undefined
)
/** Preview-only test draw (never used for real patient draws — INV-1.1 / INV-10.2) */
function pickPreviewTestIndex(): number {
  let roll = Math.random() * 100
  let lastEligible = -1
  for (const [index, sector] of visibleSectors.value.entries()) {
    const probability = sector.probabilityPct ?? 0
    if (probability <= 0) continue
    lastEligible = index
    roll -= probability
    if (roll < 0) return index
  }
  return lastEligible
}

function fieldPlaceholder(field: CampaignFormFieldView): string {
  if (!isFormFirst.value) {
    return field.placeholder || (field.type === 'select' ? 'Выберите вариант' : '')
  }
  const base =
    field.label || field.placeholder || (field.type === 'select' ? 'Выберите вариант' : '')
  if (field.required) return base
  if (!base) return 'По желанию'
  return base.toLowerCase().includes('по желанию') ? base : `${base} (по желанию)`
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

function validateForm(): FieldErrors {
  const errors: FieldErrors = {}
  if (!isValidRuPhone(localPhone.value)) {
    errors.phone = 'Введите корректный номер телефона: +7 и 10 цифр'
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
  const visitField = props.campaign.formFields.find((f) => f.key === 'visit_type')
  if (visitField?.enabled && (visitField.required || contact.visit_type)) {
    if (!visitField.options?.includes(contact.visit_type)) errors.visit_type = 'Выберите тип визита'
  }
  if (!pdnAccepted.value) {
    errors.pdn = true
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

/** Focus the first invalid control and bring its label and error into view together. */
function focusFirstInvalid(errors: FieldErrors) {
  void nextTick(async () => {
    const controls = Array.from(participationForm.value?.elements ?? [])
    const control = controls.find(
      (el): el is HTMLInputElement | HTMLSelectElement =>
        (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) &&
        Boolean(el.name) &&
        Boolean(errors[el.name])
    )
    if (!control) return
    const holder = control.closest<HTMLElement>('.campaign-field') ?? control
    // In a Tilda frame focus natively and at once, as before, so the browser does its own host
    // scrolling. The frame's own viewport says nothing (an inline block grows to its content), so
    // then ask against the host page and centre the field if it is still cut off.
    if (window.self !== window.top) {
      control.focus()
      if (!(await fullyVisible(holder))) holder.scrollIntoView({ block: 'center' })
      return
    }
    holder.scrollIntoView({ block: 'nearest' })
    control.focus({ preventScroll: true })
  })
}

watch(
  () => props.screenState,
  (state, previous) => {
    if (state === 'wheel') certificateArriving.value = false
    if (
      props.mode === 'standalone' &&
      previous === 'wheel' &&
      state !== 'wheel' &&
      spinRequested.value
    ) {
      rootRef.value?.querySelector<HTMLElement>('main h1')?.focus()
    }
  },
  { flush: 'post' }
)

function runPreviewTestSpin(forcedIndex?: number) {
  const wheel = wheelStageRef.value
  if (props.mode !== 'preview' || isLocked.value || !wheel) return
  const list = visibleSectors.value
  const winIdx = forcedIndex ?? pickPreviewTestIndex()
  const chosen = list[winIdx]
  if (!chosen || chosen.isDepleted) return

  contactOpen.value = false
  localSpinning.value = true
  announcement.value = 'Тестовая прокрутка колеса…'
  void nextTick(() => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (isFormFirst.value && wheelRegion.value) {
      wheelRegion.value.scrollIntoView({
        block: 'center',
        behavior: reduceMotion ? 'auto' : 'smooth',
      })
    } else if (document.activeElement === document.body || !document.activeElement) {
      introCta.value?.focus({ preventScroll: true })
    }
  })

  wheel.spinTo(
    winIdx,
    () => {
      announcement.value = `Тестовый результат: ${chosen.shortLabel} — ${chosen.fullTitle}`
      landThenReveal(chosen.id, () => {
        localSpinning.value = false
        emit('spinComplete', { sectorId: chosen.id })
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
  spinRequested.value = true

  if (!props.onSubmitSpin) {
    formError.value = 'Отправка сейчас недоступна. Обновите страницу и попробуйте ещё раз.'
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
      marketingConsent: false,
      companyWebsite: honeypotValue.value,
    })

    if (!res.ok) {
      localSubmitting.value = false
      if (res.nextState) {
        contactOpen.value = false
        emit('stateChange', res.nextState)
        return
      }
      formError.value = res.message
      return
    }

    const winAnnouncement = `Вы выиграли: ${res.entitlement.shortLabel} — ${res.entitlement.fullTitle}`
    const finish = () => {
      localSpinning.value = false
      if (announcement.value !== winAnnouncement) {
        announcement.value = winAnnouncement
      }
      emit('spinComplete', {
        sectorId: res.winningSectorId,
        entitlement: res.entitlement,
      })
    }
    const land = () => {
      // Said when the wheel stops, not after the visual beat.
      announcement.value = winAnnouncement
      landThenReveal(res.winningSectorId, finish)
    }
    const winIdx = visibleSectors.value.findIndex(
      (sector) =>
        sector.id === res.winningSectorId &&
        sector.shortLabel === res.entitlement.shortLabel &&
        sector.fullTitle === res.entitlement.fullTitle
    )

    localSubmitting.value = false
    contactOpen.value = false
    // The published wheel may have changed while this form was open.
    if (winIdx < 0 || !wheelStageRef.value) {
      finish()
      return
    }

    localSpinning.value = true
    announcement.value = 'Колесо вращается…'
    if (
      isFormFirst.value &&
      window.matchMedia('(pointer: coarse)').matches &&
      (document.activeElement instanceof HTMLInputElement ||
        document.activeElement instanceof HTMLSelectElement)
    ) {
      document.activeElement.blur()
    }
    emit('spinStart')
    await nextTick()
    const stage = wheelRegion.value
    if (stage) void revealInFrame(stage)
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (isFormFirst.value) {
      if (window.self === window.top && stage) {
        const bounds = stage.getBoundingClientRect()
        if (bounds.top < 0 || bounds.bottom > window.innerHeight) {
          stage.scrollIntoView({
            block: 'center',
            behavior: reduceMotion ? 'auto' : 'smooth',
          })
        }
      }
    } else if (window.self === window.top && window.innerWidth < 768) {
      window.scrollTo({ top: 0, behavior: 'auto' })
    } else if (window.self === window.top && stage && !reduceMotion) {
      const bounds = stage.getBoundingClientRect()
      if (bounds.top < 0 || bounds.bottom > window.innerHeight) {
        stage.scrollIntoView({ block: 'center', behavior: 'smooth' })
      }
    }

    const wheel = wheelStageRef.value
    if (wheel) wheel.spinTo(winIdx, land, res.landingOffsetRatio)
    else finish()
  } catch {
    localSubmitting.value = false
    formError.value =
      'Не удалось связаться с сервером. Нажмите кнопку ещё раз — повторная отправка безопасна и не создаст дубль.'
  }
}

const rootBackgroundStyle = computed(() => {
  const base: Record<string, string> = {
    backgroundColor: 'var(--cmp-canvas)',
    color: 'var(--cmp-ink)',
  }
  if (safeBackgroundImagePath.value) {
    const useOverlay = props.campaign.backgroundOverlay ?? true
    if (useOverlay) {
      const scrim = isDarkPreset.value
        ? 'linear-gradient(rgba(36, 31, 26, 0.82), rgba(36, 31, 26, 0.88))'
        : 'linear-gradient(rgba(255, 255, 255, 0.84), rgba(250, 247, 242, 0.90))'
      base.backgroundImage = `${scrim}, url("${safeBackgroundImagePath.value}")`
    } else {
      base.backgroundImage = `url("${safeBackgroundImagePath.value}")`
    }
    base.backgroundSize = 'cover'
    base.backgroundPosition = 'center'
  } else {
    base.backgroundImage = 'var(--cmp-stage-glow)'
  }
  return base
})

defineExpose({
  triggerTestSpin: (winIdx?: number) => runPreviewTestSpin(winIdx),
})
</script>

<template>
  <div
    ref="rootRef"
    data-surface="campaign"
    :data-preset="campaign.presetId"
    class="campaign-page-root @container relative flex flex-col antialiased"
    :class="[
      embedded ? 'campaign-embedded' : 'campaign-framed',
      mode === 'standalone' && !embedded ? 'min-h-dvh' : 'min-h-full',
    ]"
    :style="rootBackgroundStyle"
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
        class="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-control border border-[var(--zinc-600)] px-3 text-caption text-[var(--reme-white)] dense:min-h-9 hover:bg-[var(--zinc-800)]"
        @click="emit('resetResult')"
      >
        <RotateCcw class="size-3.5" aria-hidden="true" />
        Сбросить
      </button>
    </div>

    <!-- Unified Brand Header (omitted in compact Tilda iframe embed where parent page owns chrome) -->
    <header
      v-if="
        !embedded &&
        !isResultActive &&
        (campaign.showLogo ||
          (campaign.showCountdown && screenState === 'wheel' && campaign.countdownLabel))
      "
      :class="[
        isDarkPreset && !safeBackgroundImagePath ? 'bg-transparent' : 'bg-[var(--cmp-header-bg)]',
        { 'campaign-leaving': stageLeaving },
      ]"
    >
      <div
        class="mx-auto flex min-h-14 max-w-[var(--cmp-content-width)] items-center justify-between gap-4 px-[var(--cmp-gutter)] @3xl:min-h-16"
      >
        <div class="flex min-w-0 items-center">
          <img
            v-if="campaign.showLogo && safeLogoImagePath"
            :src="safeLogoImagePath"
            alt="Re’Me Clinic"
            class="h-6 w-auto max-w-full object-contain object-left @3xl:h-7"
          />
          <RemeMark
            v-else-if="campaign.showLogo"
            variant="wordmark"
            crop="trimmed"
            class="h-6 w-auto"
          />
        </div>

        <div
          v-if="campaign.showCountdown && screenState === 'wheel' && campaign.countdownLabel"
          class="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-caption font-medium tabular-nums text-[var(--cmp-ink-secondary)] @3xl:text-body"
        >
          <Clock class="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
          <span class="sr-only">Срок акции:</span>
          <span>{{ campaign.countdownLabel }}</span>
        </div>
      </div>
    </header>

    <!-- STATE: BRANDED LOADING SKELETON (Zero CLS) -->
    <component
      :is="contentTag"
      v-if="screenState === 'loading'"
      class="campaign-stage"
      :class="{ 'campaign-stage--inline-form': isFormFirst && loadingVariant !== 'result' }"
      aria-busy="true"
      aria-label="Загрузка акции"
    >
      <div
        v-if="loadingVariant === 'result'"
        class="mx-auto w-full max-w-[var(--cmp-certificate-width)] px-[var(--cmp-gutter)] py-6 @3xl:py-12"
      >
        <div
          class="grid grid-cols-1 overflow-hidden rounded-card border border-[var(--cmp-panel-border)] bg-[var(--cmp-panel-bg)] @3xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]"
        >
          <div class="space-y-4 p-5 @3xl:p-8">
            <UiSkeleton height-class="h-5" width-class="w-28" />
            <UiSkeleton height-class="h-12" width-class="w-44" />
            <UiSkeleton height-class="h-5" width-class="w-3/4" />
            <UiSkeleton height-class="h-4" width-class="w-48" />
          </div>
          <div
            class="space-y-4 border-t border-dashed border-[var(--cmp-panel-border)] p-5 @3xl:border-t-0 @3xl:border-l @3xl:p-8"
          >
            <UiSkeleton height-class="h-12" width-class="w-full" rounded-class="rounded-control" />
            <UiSkeleton
              height-class="h-[3.25rem]"
              width-class="w-full"
              rounded-class="rounded-control"
            />
          </div>
        </div>
      </div>
      <!-- Same frame and grid areas as the live page, so the swap does not move anything. -->
      <div
        v-else
        class="campaign-participation"
        :class="{ 'campaign-participation--inline-form': isFormFirst }"
      >
        <div class="campaign-wheel">
          <div class="campaign-wheel-size mx-auto aspect-square w-full">
            <UiSkeleton height-class="h-full" width-class="w-full" rounded-class="rounded-full" />
          </div>
        </div>
        <div v-if="isFormFirst" class="campaign-form-stage space-y-2.5">
          <UiSkeleton
            height-class="h-7"
            width-class="campaign-skeleton-line hidden w-52 @3xl:block"
          />
          <UiSkeleton height-class="h-11" width-class="w-full" rounded-class="rounded-control" />
          <UiSkeleton height-class="h-11" width-class="w-full" rounded-class="rounded-control" />
          <UiSkeleton height-class="h-12" width-class="w-full" rounded-class="rounded-control" />
        </div>
        <div v-else class="campaign-intro-panel">
          <div class="campaign-offer space-y-2">
            <UiSkeleton height-class="h-7 @3xl:h-10" width-class="campaign-skeleton-line w-48" />
            <UiSkeleton height-class="h-7 @3xl:h-10" width-class="campaign-skeleton-line w-56" />
          </div>
          <div class="campaign-start">
            <UiSkeleton height-class="h-5" width-class="campaign-skeleton-line w-56" />
            <UiSkeleton
              height-class="h-[3.25rem]"
              width-class="campaign-start-action w-full"
              rounded-class="rounded-control"
            />
            <UiSkeleton height-class="h-4" width-class="campaign-skeleton-line w-48" />
          </div>
        </div>
      </div>
    </component>

    <!-- STATE: LIFECYCLE & FALLBACK VIEWS -->
    <component
      :is="contentTag"
      v-else-if="
        screenState === 'prestart' ||
        screenState === 'paused' ||
        screenState === 'ended' ||
        screenState === 'exhausted' ||
        screenState === 'already-participated' ||
        screenState === 'maintenance'
      "
      class="campaign-stage px-[var(--cmp-gutter)] py-8 text-center"
    >
      <div class="mx-auto w-full max-w-[var(--cmp-message-width)]">
        <div class="mb-4 flex justify-center text-[var(--cmp-ink-secondary)]" aria-hidden="true">
          <Clock v-if="screenState === 'prestart'" class="size-6" />
          <PauseCircle v-else-if="screenState === 'paused'" class="size-6" />
          <Gift v-else-if="screenState === 'exhausted'" class="size-6" />
          <Wrench v-else-if="screenState === 'maintenance'" class="size-6" />
          <ShieldCheck v-else class="size-6" />
        </div>

        <h1
          tabindex="-1"
          class="reme-display text-title text-balance tracking-tight @3xl:text-title-lg"
        >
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

        <p
          class="mx-auto mt-3 max-w-[48ch] text-body-lg text-pretty text-[var(--cmp-ink-secondary)]"
        >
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

        <div
          class="mx-auto mt-6 flex max-w-80 flex-col gap-2 @xl:max-w-none @xl:flex-row @xl:justify-center"
        >
          <a
            :href="campaign.sqnsBookingUrl"
            target="_blank"
            rel="noopener noreferrer"
            class="campaign-cta min-h-12 w-auto"
            @click="emit('sqnsClick')"
          >
            <span>Записаться в Re’Me Clinic</span>
            <ArrowUpRight class="size-4 shrink-0" aria-hidden="true" />
          </a>
          <a
            href="tel:+74993722797"
            class="inline-flex min-h-11 items-center justify-center gap-2 rounded-control px-4 text-body font-medium whitespace-nowrap tabular-nums hover:underline"
          >
            <Phone class="size-4" aria-hidden="true" />
            <span>+7 499 372 27 97</span>
          </a>
        </div>
        <div v-if="screenState === 'already-participated' && mode === 'standalone'" class="mt-3">
          <button
            type="button"
            class="inline-flex min-h-11 items-center justify-center rounded-control px-4 text-body font-medium text-[var(--cmp-ink-secondary)] underline underline-offset-4 hover:text-[var(--cmp-ink)]"
            @click="retryWithAnotherPhone"
          >
            Ввести другой номер
          </button>
        </div>
      </div>
    </component>

    <!-- STATE: TROPHY RESULT CERTIFICATE -->
    <component
      :is="contentTag"
      v-else-if="isResultActive"
      class="flex flex-1 flex-col justify-center"
      :style="{
        backgroundColor: safeBackgroundImagePath ? 'transparent' : 'var(--cmp-result-stage-bg)',
      }"
    >
      <CertificateCard
        v-if="entitlement || effectiveWonSector"
        :campaign="campaign"
        :sector="effectiveWonSector"
        :code="effectiveCode"
        :entitlement="entitlement"
        :entitlement-status="entitlement?.status ?? resultStatus"
        :is-test-mode="isTestMode"
        :arriving="certificateArriving"
        :show-demo-reset="mode === 'preview' || isTestMode"
        @reset-demo="emit('resetResult')"
        @sqns-click="emit('sqnsClick')"
      />
      <h1 v-else class="reme-display px-[var(--cmp-gutter)] text-center text-title">
        Добавьте приз для предпросмотра сертификата
      </h1>
    </component>

    <!-- STATE: ACTIVE WHEEL & IN-FLOW CONTACT STEP -->
    <component
      :is="contentTag"
      v-else
      class="campaign-stage"
      :class="{
        'campaign-stage--form': !isFormFirst && contactOpen,
        'campaign-stage--inline-form': isFormFirst,
      }"
    >
      <div
        class="campaign-participation"
        :class="{
          'campaign-leaving': stageLeaving,
          'campaign-participation--form': !isFormFirst && contactOpen,
          'campaign-participation--inline-form': isFormFirst,
        }"
      >
        <section ref="wheelRegion" class="campaign-wheel" aria-label="Колесо подарков">
          <WheelStage
            ref="wheelStageRef"
            size-class="campaign-wheel-size w-full"
            :sectors="visibleSectors"
            :rim-style="campaign.rimStyle"
            :text-mode="campaign.textMode"
            :selected-sector-id="selectedSectorId"
            :landed-sector-id="landedSectorId"
          />

          <component
            :is="visibleSectors.length >= 9 ? 'details' : 'div'"
            :class="visibleSectors.length >= 9 ? 'campaign-prizes' : 'sr-only'"
          >
            <summary v-if="visibleSectors.length >= 9">Все призы</summary>
            <ul>
              <li v-for="sec in visibleSectors" :key="sec.id">
                {{ sec.fullTitle || sec.shortLabel }}
                <span v-if="sec.isDepleted">(разобран)</span>
              </li>
            </ul>
          </component>
        </section>

        <div v-if="!showForm" class="campaign-intro-panel">
          <div class="campaign-offer">
            <p v-if="campaign.eyebrow" class="campaign-eyebrow">{{ campaign.eyebrow }}</p>
            <h1 class="reme-display campaign-headline">{{ campaign.headline }}</h1>
            <p v-if="campaign.subtitle" class="campaign-summary">{{ campaign.subtitle }}</p>
          </div>

          <div class="campaign-start">
            <!-- What the button leads to, said before anyone types a phone number. -->
            <p v-if="offerValue" class="campaign-value">
              <strong class="campaign-value-lead">{{ offerValue.lead }}</strong><span
                v-if="offerValue.detail"
                class="tabular-nums"
                >, {{ offerValue.detail }}</span
              >
            </p>
            <button
              ref="introCta"
              type="button"
              class="campaign-cta campaign-start-action"
              :aria-disabled="isLocked || undefined"
              @click="openForm"
            >
              <span
                v-if="localSpinning"
                aria-hidden="true"
                class="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
              />
              <span>{{ localSpinning ? 'Колесо вращается…' : 'Участвовать в акции' }}</span>
            </button>
            <p class="campaign-note tabular-nums">
              Сертификат действует {{ campaign.expiresDisplay }}
            </p>
          </div>
        </div>

        <!-- IN-FLOW CONTACT FORM: step 2 in wheel_first, or immediate form above/beside the wheel in form_first -->
        <section
          v-if="showForm"
          ref="formStageRef"
          data-contact-form
          :data-contact-step="!isFormFirst ? '' : undefined"
          class="campaign-form-stage"
          :class="{ 'animate-reme-rise': !isFormFirst }"
          aria-labelledby="campaign-contact-heading"
        >
          <div class="campaign-form-card">
            <div
              class="flex items-start justify-between gap-3"
              :class="{ 'campaign-inline-header': isFormFirst }"
            >
              <div class="min-w-0 flex-1">
                <h1
                  id="campaign-contact-heading"
                  ref="formHeadingRef"
                  :tabindex="isFormFirst ? undefined : -1"
                  class="reme-display font-normal tracking-tight focus:outline-none"
                  :class="isFormFirst ? 'campaign-inline-headline' : 'text-section'"
                >
                  {{ isFormFirst ? campaign.headline : 'Укажите контакты' }}
                </h1>
                <p v-if="!isFormFirst || campaign.subtitle" class="campaign-form-subtitle mt-1">
                  {{ isFormFirst ? campaign.subtitle : 'Сертификат найдём по номеру телефона.' }}
                </p>
              </div>
              <button
                v-if="!isFormFirst"
                type="button"
                aria-label="Вернуться к колесу"
                class="campaign-form-close"
                :disabled="localSubmitting"
                @click="closeForm"
              >
                <X class="size-4" aria-hidden="true" />
              </button>
            </div>

            <form
              ref="participationForm"
              class="campaign-form"
              :class="isFormFirst ? 'campaign-inline-form-body' : 'mt-3.5'"
              :aria-busy="isLocked"
              novalidate
              @submit.prevent="handleFormSubmit"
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
                  v-for="field in enabledFormFields"
                  :key="field.id"
                  class="campaign-field"
                  :class="{
                    'campaign-field-wide':
                      isFormFirst || field.key === 'phone' || field.type === 'select',
                  }"
                >
                  <label
                    :for="'cmp-' + campaign.id + '-' + field.key"
                    :class="isFormFirst ? 'sr-only' : 'campaign-label'"
                  >
                    {{ field.label
                    }}<span v-if="!isFormFirst && !field.required" class="campaign-optional">
                      (по желанию)</span
                    >
                  </label>
                  <input
                    v-if="field.key === 'phone'"
                    :id="'cmp-' + campaign.id + '-' + field.key"
                    :value="localPhone"
                    name="phone"
                    type="tel"
                    inputmode="tel"
                    autocomplete="tel"
                    :maxlength="32"
                    class="campaign-control tabular-nums"
                    :required="field.required"
                    :placeholder="fieldPlaceholder(field)"
                    :aria-invalid="fieldErrors[field.key] ? true : undefined"
                    :aria-describedby="fieldErrors[field.key] ? fieldErrorId(field.key) : undefined"
                    @input="onPhoneInput"
                  />
                  <div v-else-if="field.type === 'select'" class="campaign-select-wrap">
                    <select
                      :id="'cmp-' + campaign.id + '-' + field.key"
                      v-model="contact[field.key]"
                      :name="field.key"
                      class="campaign-control campaign-select"
                      :required="field.required"
                      :aria-invalid="fieldErrors[field.key] ? true : undefined"
                      :aria-describedby="
                        fieldErrors[field.key] ? fieldErrorId(field.key) : undefined
                      "
                      @change="clearFieldError(field.key)"
                    >
                      <option value="" :disabled="field.required">
                        {{ fieldPlaceholder(field) }}
                      </option>
                      <option v-for="option in field.options" :key="option" :value="option">
                        {{ option }}
                      </option>
                    </select>
                    <ChevronDown class="campaign-select-chevron" aria-hidden="true" />
                  </div>
                  <input
                    v-else
                    :id="'cmp-' + campaign.id + '-' + field.key"
                    v-model="contact[field.key]"
                    :name="field.key"
                    :type="field.type"
                    :inputmode="field.key === 'email' ? 'email' : undefined"
                    :autocomplete="autocomplete[field.key]"
                    :maxlength="field.key === 'email' ? 160 : 120"
                    :spellcheck="
                      field.key === 'email' || field.key === 'messenger' ? false : undefined
                    "
                    class="campaign-control"
                    :required="field.required"
                    :placeholder="fieldPlaceholder(field)"
                    :aria-invalid="fieldErrors[field.key] ? true : undefined"
                    :aria-describedby="fieldErrors[field.key] ? fieldErrorId(field.key) : undefined"
                    @input="clearFieldError(field.key)"
                  />
                  <p
                    v-if="fieldErrors[field.key]"
                    :id="fieldErrorId(field.key)"
                    class="campaign-error animate-reme-message"
                  >
                    {{ fieldErrors[field.key] }}
                  </p>
                </div>
              </div>

              <!-- Mandatory 152-FZ PDn Consent -->
              <div class="campaign-field">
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
                  <span class="min-w-0">
                    {{ PDN_CONSENT.beforeLink
                    }}<a
                      :href="pdnUrl"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="campaign-link"
                      @click.stop
                      >{{ PDN_CONSENT.consentLink }}</a
                    ><span class="inline-block"
                      >{{ PDN_CONSENT.betweenLinks
                      }}<a
                        :href="privacyUrl"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="campaign-link"
                        @click.stop
                        >{{ PDN_CONSENT.policyLink }}</a
                      >{{ PDN_CONSENT.afterLink }}</span
                    >
                  </span>
                </label>
                <p
                  v-if="fieldErrors.pdn"
                  :id="fieldErrorId('pdn')"
                  class="campaign-error animate-reme-message"
                >
                  Отметьте согласие на обработку персональных данных
                </p>
              </div>

              <p v-if="formError" role="alert" class="campaign-error animate-reme-message">
                {{ formError }}
              </p>

              <button
                type="submit"
                :aria-disabled="isLocked || undefined"
                :aria-busy="isLocked || undefined"
                class="campaign-cta campaign-contact-submit"
              >
                <span
                  v-if="isLocked"
                  aria-hidden="true"
                  class="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
                />
                <span>{{
                  localSubmitting
                    ? 'Проверяем участие…'
                    : localSpinning
                      ? 'Колесо вращается…'
                      : campaign.ctaLabel
                }}</span>
              </button>

              <div
                v-if="campaign.rulesSummaryText || rulesUrl"
                class="campaign-rules space-y-1.5 pt-0.5 text-legal wrap-anywhere"
              >
                <p v-if="campaign.rulesSummaryText" class="whitespace-pre-line">
                  {{ campaign.rulesSummaryText }}
                </p>
                <a
                  v-if="rulesUrl"
                  :href="rulesUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="campaign-link inline-flex min-h-11 items-center"
                >
                  Правила акции
                </a>
              </div>
            </form>
          </div>
        </section>
      </div>
    </component>
  </div>
</template>

<style scoped>
/* The wheel steps back at the end of the landing beat, just before the certificate. */
@keyframes campaign-leave {
  to {
    opacity: 0;
    transform: scale(0.985);
  }
}

.campaign-leaving {
  animation: campaign-leave var(--duration-base) var(--ease-out-standard) both;
  pointer-events: none;
}

.campaign-page-root {
  container-name: campaign-page;
}

.campaign-stage {
  display: flex;
  flex: 1;
  flex-direction: column;
  justify-content: center;
}

.campaign-participation {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-areas: 'offer' 'wheel' 'start';
  gap: 1rem;
  inline-size: min(100%, var(--cmp-content-width));
  margin-inline: auto;
  padding: 1.5rem var(--cmp-gutter);
  --campaign-wheel-size: min(84cqw, 21rem);
  /* The rotating square can extend beyond the visible disc. */
  overflow-x: clip;
}

.campaign-intro-panel {
  display: contents;
}

.campaign-offer {
  grid-area: offer;
  text-align: center;
}

.campaign-eyebrow {
  display: none;
  color: var(--cmp-ink-secondary);
  font-size: var(--text-label);
  font-weight: 500;
  line-height: var(--text-label--line-height);
}

.campaign-headline {
  max-inline-size: 17ch;
  margin-inline: auto;
  font-size: clamp(var(--text-title-lg), 8cqw, 2.375rem);
  line-height: 1.12;
  letter-spacing: -0.03em;
  overflow-wrap: anywhere;
  text-wrap: balance;
}

.campaign-summary {
  max-inline-size: 38ch;
  margin: 0.5rem auto 0;
  color: var(--cmp-ink-secondary);
  font-size: var(--text-body);
  line-height: var(--text-body--line-height);
  overflow-wrap: anywhere;
  text-wrap: pretty;
}

.campaign-wheel {
  grid-area: wheel;
  align-self: center;
  min-inline-size: 0;
}

.campaign-wheel-size {
  max-width: var(--campaign-wheel-size);
  container: campaign-wheel / inline-size;
}

/* The descriptor is 12 units in a 500-unit SVG. Keep it at least 9px at the actual wheel width. */
@container campaign-wheel (width < 375px) {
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
  gap: 0.5rem;
  inline-size: min(100%, 26rem);
  margin-inline: auto;
  text-align: center;
}

.campaign-skeleton-line {
  max-inline-size: 100%;
  margin-inline: auto;
}

.campaign-value {
  color: var(--cmp-ink-secondary);
  font-size: var(--text-body);
  line-height: var(--text-body--line-height);
  text-wrap: balance;
}

.campaign-value-lead {
  color: var(--cmp-ink);
  font-weight: 600;
}

.campaign-cta {
  display: flex;
  min-height: 3.25rem;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding-inline: 1.25rem;
  color: var(--cmp-cta-ink);
  background: var(--cmp-cta-bg);
  border-radius: var(--radius-control-token);
  font-size: var(--text-body-lg);
  font-weight: 500;
  line-height: var(--text-body-lg--line-height);
  transition:
    background-color var(--duration-fast) var(--ease-out-standard),
    transform var(--duration-instant) var(--ease-out-standard);
}

.campaign-cta:focus-visible {
  outline: 2px solid var(--cmp-ink);
  outline-offset: 3px;
}

.campaign-cta:active:not(:disabled, [aria-disabled='true']) {
  background: var(--cmp-cta-bg-hover);
  transform: scale(0.98);
}

.campaign-cta:disabled,
.campaign-cta[aria-disabled='true'] {
  cursor: progress;
  opacity: 0.82;
}

@media (hover: hover) and (pointer: fine) {
  .campaign-cta:hover:not(:disabled, [aria-disabled='true']) {
    background: var(--cmp-cta-bg-hover);
  }
}

.campaign-note {
  color: var(--cmp-ink-muted);
  font-size: var(--text-label);
  line-height: var(--text-label--line-height);
  text-wrap: balance;
}

.campaign-form-stage {
  grid-area: form;
  inline-size: min(100%, 27.5rem);
  margin-inline: auto;
  min-inline-size: 0;
}

.campaign-form-card {
  container: campaign-card / inline-size;
  --surface-focus: var(--cmp-panel-ink);
  background: var(--cmp-panel-bg);
  color: var(--cmp-panel-ink);
  border: 1px solid var(--cmp-panel-border);
  border-radius: var(--radius-card-token);
  padding: 1.25rem;
}

.campaign-inline-headline {
  font-size: var(--text-title);
  line-height: var(--text-title--line-height);
  overflow-wrap: anywhere;
  text-wrap: balance;
}

.campaign-form-subtitle {
  color: var(--cmp-panel-ink-muted);
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  overflow-wrap: anywhere;
  text-wrap: pretty;
}

.campaign-form-close {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  inline-size: 2.75rem;
  block-size: 2.75rem;
  margin: -0.625rem -0.625rem 0 0;
  color: var(--cmp-panel-ink-muted);
  border-radius: var(--radius-control-token);
  transition:
    color var(--duration-fast) var(--ease-out-standard),
    background-color var(--duration-fast) var(--ease-out-standard);
}

.campaign-form-close:focus-visible {
  outline: 2px solid var(--cmp-panel-ink);
  outline-offset: -2px;
}

@media (hover: hover) and (pointer: fine) {
  .campaign-form-close:hover:not(:disabled) {
    color: var(--cmp-panel-ink);
    background: color-mix(in srgb, var(--cmp-panel-ink) 6%, transparent);
  }
}

.campaign-form {
  display: grid;
  gap: 0.75rem;
}

.campaign-fields {
  display: grid;
  gap: 0.625rem;
}

.campaign-field {
  scroll-margin-block-start: 1rem;
}

.campaign-label {
  display: block;
  margin-block-end: 0.375rem;
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  font-weight: 500;
}

.campaign-optional {
  color: var(--cmp-panel-ink-muted);
  font-weight: 400;
}

.campaign-control {
  width: 100%;
  min-height: 3rem;
  padding-inline: 0.875rem;
  color: var(--reme-ink-900);
  background: var(--reme-white);
  border: 1px solid var(--cmp-input-border);
  border-radius: var(--radius-control-token);
  font-size: var(--text-body-lg);
  transition: border-color var(--duration-fast) var(--ease-out-standard);
}

.campaign-control:focus-visible {
  border-color: var(--cmp-accent);
  outline: 3px solid var(--cmp-focus-halo);
  outline-offset: 0;
}

.campaign-control::placeholder {
  color: var(--reme-stone-600);
}

.campaign-control[aria-invalid='true'] {
  border-color: var(--surface-status-danger);
}

.campaign-select-wrap {
  position: relative;
}

.campaign-select {
  appearance: none;
  -webkit-appearance: none;
  background-image: none;
  padding-inline-end: 2.5rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.campaign-select-chevron {
  position: absolute;
  inset-block-start: 50%;
  inset-inline-end: 0.75rem;
  inline-size: 1rem;
  block-size: 1rem;
  color: var(--reme-stone-600);
  transform: translateY(-50%);
  pointer-events: none;
}

.campaign-error {
  margin-block: 0.25rem 0;
  color: var(--status-danger-ink);
  font-size: var(--text-label);
  line-height: var(--text-label--line-height);
}

.campaign-consent {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 0.25rem;
  min-height: var(--spacing-target);
  padding-block: 0.375rem;
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  cursor: pointer;
}

.campaign-link {
  color: var(--cmp-panel-ink);
  font-weight: 500;
  text-decoration: underline;
  text-underline-offset: 2px;
}

@media (pointer: coarse) {
  .campaign-consent .campaign-link,
  .campaign-rules .campaign-link {
    display: inline-flex;
    align-items: center;
    min-block-size: var(--spacing-target);
    vertical-align: middle;
  }
}

.campaign-checkbox {
  appearance: none;
  display: grid;
  flex: none;
  place-items: center;
  inline-size: var(--spacing-target);
  block-size: var(--spacing-target);
  border-radius: var(--radius-control-token);
  color: var(--cmp-accent-ink);
  cursor: pointer;
}
.campaign-checkbox::before,
.campaign-checkbox::after {
  grid-area: 1 / 1;
}
.campaign-checkbox::before {
  content: '';
  inline-size: 1rem;
  block-size: 1rem;
  background: var(--reme-white);
  border: 1px solid var(--cmp-input-border);
  border-radius: 0.25rem;
}
.campaign-checkbox:checked::before {
  background: var(--cmp-accent);
  border-color: var(--cmp-accent);
}
.campaign-checkbox:checked::after {
  content: '';
  inline-size: 0.3125rem;
  block-size: 0.5625rem;
  border: solid currentColor;
  border-width: 0 2px 2px 0;
  transform: translateY(-1px) rotate(45deg);
}
.campaign-checkbox[aria-invalid='true']::before {
  background: var(--status-danger-bg);
  border: 2px solid var(--status-danger-ink);
}
.campaign-checkbox:focus-visible {
  outline: 2px solid var(--cmp-panel-ink);
  outline-offset: -2px;
}

.campaign-contact-submit {
  width: 100%;
}

/* On a light form card (wheel_first everywhere; desktop form_first below), use the panel accent. */
.campaign-participation:not(.campaign-participation--inline-form) .campaign-contact-submit {
  --cmp-cta-bg: var(--cmp-accent);
  --cmp-cta-bg-hover: var(--cmp-accent-hover);
  --cmp-cta-ink: var(--cmp-accent-ink);
}

.campaign-participation:not(.campaign-participation--inline-form)
  .campaign-contact-submit:focus-visible {
  outline-color: var(--cmp-panel-ink);
}

.campaign-rules {
  color: var(--cmp-panel-ink-muted);
}

@media (prefers-reduced-motion: reduce) {
  .campaign-cta {
    transition: none;
  }
}

@container campaign-card (min-width: 26rem) {
  .campaign-form-card .campaign-fields {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.75rem;
  }

  .campaign-form-card .campaign-label {
    margin-block-end: 0.375rem;
    font-size: var(--text-label);
    line-height: var(--text-label--line-height);
  }

  .campaign-form-card .campaign-field-wide {
    grid-column: 1 / -1;
  }
}

@container campaign-page (width < 48rem) {
  /* The phone composition sits slightly above centre. Short screens use the same content rhythm. */
  .campaign-framed > .campaign-stage:not(.campaign-stage--form, .campaign-stage--inline-form) {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr) auto minmax(0, 2fr);
    justify-content: stretch;
  }

  .campaign-framed > .campaign-stage:not(.campaign-stage--form, .campaign-stage--inline-form) > * {
    grid-row: 2;
  }

  .campaign-stage--form {
    justify-content: flex-start;
    background: var(--cmp-panel-bg);
  }

  .campaign-stage--inline-form {
    justify-content: flex-start;
  }

  /* Compact form-first layout directly on the campaign stage above the wheel. */
  .campaign-participation--inline-form {
    grid-template-areas: 'form' 'wheel';
    gap: 1rem;
    padding-block: 1rem 1.5rem;
    --campaign-wheel-size: min(82cqw, 20rem);
  }

  .campaign-participation--inline-form .campaign-inline-headline {
    font-size: var(--text-section);
    line-height: var(--text-section--line-height);
  }
  .campaign-inline-header .campaign-form-subtitle {
    display: none;
  }
  .campaign-inline-form-body {
    margin-block-start: 0.75rem;
  }

  .campaign-participation--inline-form .campaign-form-stage {
    inline-size: min(100%, 25rem);
  }

  .campaign-participation--inline-form .campaign-form-card {
    --surface-focus: var(--cmp-ink);
    background: transparent;
    color: var(--cmp-ink);
    border: none;
    border-radius: 0;
    padding: 0;
  }

  .campaign-participation--inline-form .campaign-form,
  .campaign-participation--inline-form .campaign-fields {
    gap: 0.5rem;
  }

  .campaign-participation--inline-form .campaign-control {
    min-height: 2.75rem;
    box-shadow: var(--shadow-control);
  }

  .campaign-participation--inline-form .campaign-control[aria-invalid='true'] {
    border-color: var(--cmp-danger-ink);
  }

  .campaign-participation--inline-form .campaign-checkbox[aria-invalid='true']::before {
    background: var(--cmp-danger-bg);
    border-color: var(--cmp-danger-ink);
  }

  .campaign-participation--inline-form .campaign-contact-submit {
    min-height: 3rem;
  }

  .campaign-participation--inline-form .campaign-consent {
    color: var(--cmp-ink-secondary);
  }

  .campaign-participation--inline-form .campaign-link {
    color: var(--cmp-ink);
  }

  .campaign-participation--inline-form .campaign-checkbox:focus-visible,
  .campaign-participation--inline-form .campaign-link:focus-visible {
    outline-color: var(--cmp-ink);
  }

  .campaign-participation--inline-form .campaign-checkbox:checked {
    color: var(--cmp-cta-ink);
  }
  .campaign-participation--inline-form .campaign-checkbox:checked::before {
    background: var(--cmp-cta-bg);
    border-color: var(--cmp-cta-bg);
    color: var(--cmp-cta-ink);
  }

  .campaign-participation--inline-form .campaign-error {
    color: var(--cmp-danger-ink);
  }

  .campaign-participation--inline-form .campaign-rules {
    color: var(--cmp-ink-muted);
  }

  /* Step-2 contact sheet on mobile in wheel_first mode. */
  .campaign-participation.campaign-participation--form {
    flex: 1;
    grid-template-areas: 'form';
    align-content: start;
    inline-size: 100%;
    padding: 0;
  }

  .campaign-participation.campaign-participation--form .campaign-wheel {
    display: none;
  }

  .campaign-participation.campaign-participation--form .campaign-form-stage {
    inline-size: 100%;
  }

  .campaign-participation.campaign-participation--form .campaign-form-card {
    background: transparent;
    border: none;
    border-radius: 0;
    padding: 1.25rem var(--cmp-gutter) 2rem;
  }

  /* Clear the Tilda popup modal's top-right 44x44 close button when embedded on phones. */
  .campaign-embedded .campaign-participation.campaign-participation--form .campaign-form-card {
    padding-block-start: 3.75rem;
  }
}

@container campaign-page (width < 25rem) {
  .campaign-participation {
    gap: 0.75rem;
    padding-block: 1rem;
  }

  .campaign-participation--inline-form {
    gap: 0.875rem;
    padding-block: 0.875rem 1.375rem;
  }
}

@container campaign-page (min-width: 48rem) {
  .campaign-participation {
    grid-template-columns: minmax(0, 1.1fr) minmax(22rem, 1fr);
    grid-template-rows: auto;
    grid-template-areas: 'wheel panel';
    align-items: center;
    column-gap: clamp(2rem, 5cqw, 5rem);
    row-gap: 0;
    padding-block: 3rem;
    --campaign-wheel-size: 30rem;
  }

  .campaign-intro-panel {
    display: flex;
    flex-direction: column;
    grid-area: panel;
    align-self: center;
    min-inline-size: 0;
  }

  .campaign-inline-form-body {
    margin-block-start: 0.875rem;
  }

  .campaign-form-stage {
    grid-area: panel;
    align-self: center;
    margin-inline: 0;
  }

  .campaign-form-card {
    padding: 1.75rem;
  }

  .campaign-participation--inline-form .campaign-contact-submit {
    --cmp-cta-bg: var(--cmp-accent);
    --cmp-cta-bg-hover: var(--cmp-accent-hover);
    --cmp-cta-ink: var(--cmp-accent-ink);
  }

  .campaign-participation--inline-form .campaign-contact-submit:focus-visible {
    outline-color: var(--cmp-panel-ink);
  }

  .campaign-offer {
    text-align: left;
  }

  .campaign-eyebrow {
    display: block;
    margin-block-end: 0.5rem;
  }

  .campaign-summary {
    margin-inline: 0;
    font-size: var(--text-body-lg);
    line-height: var(--text-body-lg--line-height);
  }

  .campaign-headline {
    max-inline-size: 17ch;
    margin-inline: 0;
    font-size: clamp(2.25rem, 4cqw, 3rem);
  }

  .campaign-start {
    justify-items: start;
    margin-block-start: 1.5rem;
    margin-inline: 0;
    text-align: left;
  }

  .campaign-start-action {
    inline-size: min(100%, 18rem);
  }

  .campaign-skeleton-line {
    margin-inline: 0;
  }

  .campaign-value {
    font-size: var(--text-body-lg);
    line-height: var(--text-body-lg--line-height);
  }

  .campaign-note {
    font-size: var(--text-body);
    line-height: var(--text-body--line-height);
  }
}
.campaign-prizes {
  margin: 0.25rem auto 0;
  max-inline-size: 26rem;
  color: var(--cmp-ink);
  font-size: var(--text-body);
}
.campaign-prizes summary {
  align-content: center;
  min-height: var(--spacing-target);
  text-align: center;
  cursor: pointer;
}
.campaign-prizes li {
  padding-block: 0.375rem;
  overflow-wrap: anywhere;
}
@media (orientation: landscape) and (max-height: 32rem) {
  @container campaign-page (min-width: 34rem) {
    .campaign-framed
      .campaign-participation:not(
        .campaign-participation--form,
        .campaign-participation--inline-form
      ) {
      grid-template: 'wheel panel' auto / minmax(0, 1fr) minmax(0, 1fr);
      align-items: center;
      gap: 1rem;
      padding-block: 0.75rem;
      --campaign-wheel-size: min(100%, calc(100svh - 6.5rem));
    }
    .campaign-framed .campaign-intro-panel {
      display: flex;
      grid-area: panel;
      flex-direction: column;
      gap: 0.75rem;
    }
    .campaign-framed .campaign-intro-panel .campaign-start {
      margin-block-start: 0;
    }
    .campaign-framed .campaign-headline {
      font-size: var(--text-title);
    }
  }
}
</style>
