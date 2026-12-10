<script setup lang="ts">
import { ArrowUpRight, ChevronDown, Clock, Phone, X } from '@lucide/vue'
import CampaignBrand from './CampaignBrand.vue'
import { findBackdrop, MANAGED_UPLOAD_PATH } from '~~/shared/constants/campaign-art'
import CertificateCard from '~/components/campaign/CertificateCard.vue'
import UiSkeleton from '~/components/ui/UiSkeleton.vue'
import WheelStage from '~/components/wheel/WheelStage.vue'
import { formatRuPhoneInput, isValidRuPhone } from '~/utils/clipboard'
import { PDN_CONSENT } from '~~/shared/constants/domain'
import {
  getPresetById,
  type CampaignFormFieldView,
  type CampaignSectorView,
  type CampaignViewModel,
  type EntitlementStatus,
  type PublicScreenState,
} from '~~/shared/constants/presets'
import { isSafeHttpUrl } from '~~/shared/domain/sqns'
import { typo } from '~~/shared/domain/typography'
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

    entitlement?: EntitlementViewDTO | null
    onSubmitSpin?: (payload: SpinSubmitPayload) => Promise<SpinSubmitResult>

    simulateDepleted?: boolean
    selectedSectorId?: string | null
    /** Skeleton shape while loading: certificate card during recovery, wheel otherwise. */
    loadingVariant?: 'wheel' | 'result'
  }>(),
  {
    mode: 'standalone',
    embedded: false,
    screenState: 'wheel',
    resultStatus: 'ISSUED',
    wonSectorId: null,
    entitlement: null,
    onSubmitSpin: undefined,
    simulateDepleted: false,
    selectedSectorId: null,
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
const contactOpen = defineModel<boolean>('contactOpen', { default: false })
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

const backdrop = computed(() => findBackdrop(props.campaign.backgroundImagePath))
const safeBackgroundImagePath = computed(() => {
  const path = props.campaign.backgroundImagePath
  return path && (backdrop.value || MANAGED_UPLOAD_PATH.test(path)) ? path : null
})
const enabledFormFields = computed(() => props.campaign.formFields.filter((item) => item.enabled))

function onKeydown(event: KeyboardEvent) {
  if (props.mode !== 'standalone' || event.key !== 'Escape') return
  if (isLocked.value) {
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

const effectiveWonSector = computed(() => {
  const targetId = props.entitlement?.sectorId || props.wonSectorId || props.selectedSectorId
  if (targetId) {
    const found = props.campaign.sectors.find((s) => s.id === targetId)
    if (found) return found
  }
  return props.campaign.sectors[0]
})

const certificateCode = computed(() =>
  props.mode === 'preview' ? 'TEST-0000' : props.entitlement?.code
)
const isResultActive = computed(() => props.screenState === 'result')
const contentTag = computed(() => (props.mode === 'preview' ? 'section' : 'main'))
const isLocked = computed(() => localSubmitting.value || localSpinning.value)

const showForm = computed(() => isFormFirst.value || contactOpen.value)
const introCta = ref<HTMLButtonElement | null>(null)

watch(
  () => props.screenState,
  (state) => {
    if (state === 'wheel') return
    clearTimeout(landingTimer)
    landedSectorId.value = null
    stageLeaving.value = false
    contactOpen.value = false
    localSpinning.value = false
  }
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

/** Bring the contact step or wheel into view on the parent Tilda page. */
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
  if (isLocked.value) return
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
  // An empty field asks; a wrong one names the format, short enough for one line at 360px.
  if (!localPhone.value.replace(/\D/g, '').replace(/^[78]/, '')) {
    errors.phone = 'Укажите номер телефона'
  } else if (!isValidRuPhone(localPhone.value)) {
    errors.phone = 'Номер: +7 и 10 цифр'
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
      errors.email = 'Проверьте адрес почты'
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

  localSpinning.value = true
  announcement.value = 'Тестовая прокрутка колеса…'
  void nextTick(() => {
    wheelRegion.value?.scrollIntoView({ block: 'nearest' })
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
    // The published wheel may have changed while this form was open.
    if (winIdx < 0 || !wheelStageRef.value) {
      finish()
      return
    }

    localSpinning.value = true
    announcement.value = 'Колесо вращается…'
    emit('spinStart')
    await nextTick()
    const stage = wheelRegion.value
    if (stage) void revealInFrame(stage)
    if (window.self === window.top && stage) stage.scrollIntoView({ block: 'nearest' })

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
      const matchingTone = backdrop.value?.tone === preset.value.tone
      const opacity = matchingTone ? '35%' : '88%'
      const veil = 'color-mix(in srgb, var(--cmp-canvas) ' + opacity + ', transparent)'
      const scrim = 'linear-gradient(' + veil + ', ' + veil + ')'
      base.backgroundImage = `${scrim}, url("${safeBackgroundImagePath.value}")`
    } else {
      base.backgroundImage = `url("${safeBackgroundImagePath.value}")`
    }
    base.backgroundSize = 'cover'
    base.backgroundPosition = backdrop.value?.position ?? 'center'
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

    <!-- Unified Brand Header (omitted in compact Tilda iframe embed where parent page owns chrome) -->
    <header
      v-if="
        !embedded &&
        (campaign.showLogo ||
          (campaign.showCountdown && screenState === 'wheel' && campaign.countdownLabel))
      "
      class="campaign-header"
    >
      <div class="campaign-header-inner">
        <div class="flex min-w-0 items-center">
          <CampaignBrand
            v-if="campaign.showLogo"
            :campaign="campaign"
            class="h-6 w-auto @3xl:h-7"
          />
        </div>

        <div
          v-if="campaign.showCountdown && screenState === 'wheel' && campaign.countdownLabel"
          class="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-label font-medium tabular-nums text-[var(--cmp-header-ink,var(--cmp-ink-secondary))] @3xl:text-body"
        >
          <Clock class="size-3.5 shrink-0 @3xl:size-4" aria-hidden="true" />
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
      :class="{
        'campaign-stage--form': isFormFirst && loadingVariant !== 'result',
        'campaign-stage--result': loadingVariant === 'result',
      }"
      aria-busy="true"
      aria-label="Загрузка акции"
    >
      <div
        v-if="loadingVariant === 'result'"
        class="mx-auto w-full max-w-[var(--cmp-certificate-width)] px-[var(--cmp-gutter)] pt-5 pb-8 @3xl:pt-12 @3xl:pb-16"
      >
        <!-- The result title and its line, then the ticket: the live result's rows. -->
        <div class="mb-5 space-y-2 @3xl:mb-8">
          <UiSkeleton height-class="h-9 @3xl:h-12" width-class="w-44 @3xl:w-64" />
          <UiSkeleton height-class="h-5" width-class="w-64 @3xl:w-96" />
        </div>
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
        :class="{ 'campaign-participation--form': isFormFirst }"
      >
        <div class="campaign-wheel">
          <div class="campaign-wheel-size mx-auto aspect-square w-full">
            <UiSkeleton height-class="h-full" width-class="w-full" rounded-class="rounded-full" />
          </div>
        </div>
        <div v-if="isFormFirst" class="campaign-form-stage space-y-2.5">
          <UiSkeleton height-class="h-7" width-class="campaign-skeleton-line w-52" />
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
            <UiSkeleton
              height-class="h-[3.25rem]"
              width-class="w-full"
              rounded-class="rounded-control"
            />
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
      class="campaign-stage campaign-message px-[var(--cmp-gutter)] py-10 text-center"
    >
      <div class="mx-auto w-full max-w-[var(--cmp-message-width)]">
        <h1
          tabindex="-1"
          class="reme-display text-title-lg text-balance tracking-[-0.025em] @3xl:text-[2.75rem] @3xl:leading-[1.08]"
        >
          <template v-if="screenState === 'prestart'">
            Старт {{ campaign.startsAtLabel }} в 00:00 МСК
          </template>
          <template v-else-if="screenState === 'paused'">Обновляем условия акции Re’Me</template>
          <template v-else-if="screenState === 'exhausted'">
            Призовой фонд акции исчерпан
          </template>
          <template v-else-if="screenState === 'ended'">
            {{ typo(campaign.customEndedHeadline || 'Выдача сертификатов завершена') }}
          </template>
          <template v-else-if="screenState === 'already-participated'">
            Этот номер уже участвовал в акции
          </template>
          <template v-else>Страница временно недоступна</template>
        </h1>

        <p
          class="mx-auto mt-3 max-w-[40ch] text-body-lg text-pretty text-[var(--cmp-ink-secondary)]"
        >
          <template v-if="screenState === 'prestart'">
            {{
              typo(
                'Колесо откроется по расписанию. На консультацию врача-косметолога можно записаться уже сейчас.'
              )
            }}
          </template>
          <template v-else-if="screenState === 'paused'">
            {{
              typo(
                'Выданные сертификаты действуют. Загляните чуть позже или запишитесь в клинику онлайн.'
              )
            }}
          </template>
          <template v-else-if="screenState === 'exhausted'">
            {{
              typo(
                'Все подарки этой акции разобраны. Выданные сертификаты действуют до даты, указанной в сертификате.'
              )
            }}
          </template>
          <template v-else-if="screenState === 'ended'">
            {{
              typo(
                campaign.customEndedDescription ||
                  'Полученные сертификаты действуют до даты, указанной в сертификате.'
              )
            }}
          </template>
          <template v-else-if="screenState === 'already-participated'">
            {{
              typo(
                'Подарок уже закреплён за вами. В новом браузере промокод не показываем: назовите номер телефона администратору при визите.'
              )
            }}
          </template>
          <template v-else>
            {{
              typo(
                'Идёт плановое обновление. Записаться на процедуру можно онлайн или по телефону.'
              )
            }}
          </template>
        </p>

        <div class="mx-auto mt-7 flex flex-col gap-2 @xl:flex-row @xl:justify-center">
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
      class="flex flex-1 flex-col justify-start @3xl:justify-center"
      :style="{
        backgroundColor: safeBackgroundImagePath ? 'transparent' : 'var(--cmp-result-stage-bg)',
      }"
    >
      <CertificateCard
        v-if="certificateCode && (entitlement || effectiveWonSector)"
        :campaign="campaign"
        :sector="effectiveWonSector"
        :code="certificateCode"
        :entitlement="entitlement"
        :entitlement-status="entitlement?.status ?? resultStatus"
        :arriving="certificateArriving"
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
        'campaign-stage--form': showForm,
      }"
    >
      <div
        class="campaign-participation"
        :class="{
          'campaign-leaving': stageLeaving,
          'campaign-participation--form': showForm,
          'campaign-participation--contacts': showForm && !isFormFirst && !localSpinning,
          'campaign-participation--spinning': localSpinning,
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

        <div v-if="!showForm && !localSpinning" class="campaign-intro-panel">
          <div class="campaign-offer">
            <h1 class="reme-display campaign-headline">{{ typo(campaign.headline) }}</h1>
          </div>

          <div class="campaign-start">
            <button
              ref="introCta"
              type="button"
              class="campaign-cta"
              :aria-disabled="isLocked || undefined"
              @click="openForm"
            >
              Участвовать в акции
            </button>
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
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0 flex-1">
                <h1
                  id="campaign-contact-heading"
                  ref="formHeadingRef"
                  :tabindex="isFormFirst ? undefined : -1"
                  class="reme-display campaign-inline-headline font-normal tracking-tight focus:outline-none"
                  :class="{ 'campaign-inline-headline--hero': isFormFirst }"
                >
                  {{ isFormFirst ? typo(campaign.headline) : 'Укажите контакты' }}
                </h1>
              </div>
              <button
                v-if="!isFormFirst"
                type="button"
                aria-label="Вернуться к колесу"
                class="campaign-form-close"
                :disabled="isLocked"
                @click="closeForm"
              >
                <X class="size-4" aria-hidden="true" />
              </button>
            </div>

            <form
              ref="participationForm"
              class="campaign-form"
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
                <div v-for="field in enabledFormFields" :key="field.id" class="campaign-field">
                  <label :for="'cmp-' + campaign.id + '-' + field.key" class="sr-only">
                    {{ field.label }}<span v-if="!field.required"> (по желанию)</span>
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
                    :disabled="isLocked"
                    class="campaign-control tabular-nums"
                    :required="field.required"
                    :placeholder="field.required ? field.label : field.label + ' (по желанию)'"
                    :aria-invalid="fieldErrors[field.key] ? true : undefined"
                    :aria-describedby="fieldErrors[field.key] ? fieldErrorId(field.key) : undefined"
                    @input="onPhoneInput"
                  />
                  <div v-else-if="field.type === 'select'" class="campaign-select-wrap">
                    <select
                      :id="'cmp-' + campaign.id + '-' + field.key"
                      v-model="contact[field.key]"
                      :name="field.key"
                      :disabled="isLocked"
                      class="campaign-control campaign-select"
                      :class="{ 'campaign-select--empty': !contact[field.key] }"
                      :required="field.required"
                      :aria-invalid="fieldErrors[field.key] ? true : undefined"
                      :aria-describedby="
                        fieldErrors[field.key] ? fieldErrorId(field.key) : undefined
                      "
                      @change="clearFieldError(field.key)"
                    >
                      <option value="" :disabled="field.required">
                        {{ field.required ? field.label : field.label + ' (по желанию)' }}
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
                    :disabled="isLocked"
                    class="campaign-control"
                    :required="field.required"
                    :placeholder="field.required ? field.label : field.label + ' (по желанию)'"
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
                    :disabled="isLocked"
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
                      class="campaign-link campaign-link--rise"
                      @click.stop
                      >{{ PDN_CONSENT.consentLink }}</a
                    >{{ PDN_CONSENT.afterConsentLink
                    }}<span class="inline-block"
                      >{{ PDN_CONSENT.betweenLinks
                      }}<a
                        :href="privacyUrl"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="campaign-link campaign-link--drop"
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
                  Отметьте согласие, чтобы получить подарок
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
                  {{ typo(campaign.rulesSummaryText) }}
                </p>
                <a
                  v-if="rulesUrl"
                  :href="rulesUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="campaign-link"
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

.campaign-header {
  background: var(--cmp-header-bg);
}

.campaign-header-inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  max-inline-size: var(--cmp-content-width);
  min-block-size: 3.5rem;
  margin-inline: auto;
  padding-inline: var(--cmp-gutter);
  /* One hairline inside the content frame: the architectural rule of the brandbook. */
  background: linear-gradient(var(--cmp-hairline), var(--cmp-hairline)) bottom center /
    calc(100% - 2 * var(--cmp-gutter)) 1px no-repeat;
}

@container campaign-page (min-width: 48rem) {
  .campaign-header-inner {
    min-block-size: 4.5rem;
  }
}

.campaign-message h1 {
  max-inline-size: 22ch;
  margin-inline: auto;
}

.campaign-stage {
  display: flex;
  flex: 1;
  flex-direction: column;
  justify-content: center;
}

/* The certificate starts under the header on phones, as the live result does. */
@container campaign-page (width < 48rem) {
  .campaign-stage--result {
    justify-content: flex-start;
  }
}

.campaign-participation {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-areas: 'offer' 'wheel' 'start';
  gap: 1rem;
  inline-size: min(100%, var(--cmp-content-width));
  margin-inline: auto;
  padding: 1.5rem var(--cmp-gutter);
  --campaign-wheel-size: min(
    84cqw,
    21rem,
    max(9rem, calc(var(--campaign-viewport-height, 100svh) - 16rem))
  );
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

.campaign-headline {
  max-inline-size: 15ch;
  margin-inline: auto;
  font-size: clamp(var(--text-title-lg), 8.4cqw, 2.5rem);
  line-height: 1.08;
  letter-spacing: -0.035em;
  overflow-wrap: break-word;
  text-wrap: balance;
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

.campaign-form-stage {
  grid-area: form;
  inline-size: min(100%, 27.5rem);
  margin-inline: auto;
  min-inline-size: 0;
}

.campaign-form-card {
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
  margin-block-start: 0.75rem;
  gap: 0.5rem;
}

.campaign-fields {
  display: grid;
  gap: 0.625rem;
}

.campaign-field {
  scroll-margin-block-start: 1rem;
}

.campaign-control {
  width: 100%;
  min-height: var(--spacing-target);
  padding-inline: 0.875rem;
  color: var(--cmp-field-ink);
  background: var(--cmp-field-bg);
  border: 1px solid var(--cmp-input-border);
  border-radius: var(--radius-control-token);
  font-size: var(--text-body-lg);
  /* At 320px the longest placeholder ends in an ellipsis, not a cut letter; the label stays whole. */
  text-overflow: ellipsis;
  transition: border-color var(--duration-fast) var(--ease-out-standard);
}

.campaign-control:focus-visible {
  border-color: var(--cmp-accent);
  outline: 3px solid var(--cmp-focus-halo);
  outline-offset: 0;
}

.campaign-select--empty,
.campaign-control::placeholder {
  color: var(--cmp-field-placeholder);
}

.campaign-control[aria-invalid='true'],
.campaign-control[aria-invalid='true']:focus-visible {
  border-color: var(--cmp-form-danger-ink);
}

.campaign-control[aria-invalid='true']:focus-visible {
  outline-color: color-mix(in srgb, var(--cmp-form-danger-ink) 24%, transparent);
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
  color: var(--cmp-field-placeholder);
  transform: translateY(-50%);
  pointer-events: none;
}

.campaign-error {
  margin-block: 0.25rem 0;
  text-wrap: balance;
  color: var(--cmp-form-danger-ink);
  font-size: var(--text-label);
  line-height: var(--text-label--line-height);
}

/* The consent keeps its natural line height. Its links get a 44px tall hit area from a
   pseudo-element, not from the line box. The first line's link grows upward and the second
   line's downward, so neither area covers the other link's text. */
.campaign-consent {
  display: flex;
  min-width: 0;
  align-items: flex-start;
  /* The 44px checkbox box rises by half its slack so its 18px square sits on the first line. */
  padding-block: 0.875rem 0.25rem;
  gap: 0.125rem;
  min-height: var(--spacing-target);
  /* The visual box of the 44px checkbox lines up with the fields' left edge. */
  margin-inline-start: -0.875rem;
  font-size: var(--text-label);
  line-height: var(--text-label--line-height);
  cursor: pointer;
}

.campaign-link {
  position: relative;
  color: var(--cmp-panel-ink);
  font-weight: 500;
  text-decoration: underline;
  text-decoration-thickness: 1px;
  text-underline-offset: 3px;
}

.campaign-link::after {
  content: '';
  position: absolute;
  inset: -0.8125rem -0.25rem;
}

.campaign-link--rise::after {
  inset: -1.625rem -0.25rem 0;
}

.campaign-link--drop::after {
  inset: 0 -0.25rem -1.625rem;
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
.campaign-consent .campaign-checkbox {
  margin-block-start: -0.8125rem;
}

.campaign-checkbox::before,
.campaign-checkbox::after {
  grid-area: 1 / 1;
}
.campaign-checkbox::before {
  content: '';
  inline-size: 1.125rem;
  block-size: 1.125rem;
  background: var(--cmp-field-bg);
  border: 1px solid var(--cmp-input-border);
  border-radius: 0.3125rem;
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
/* The preset's own error pair: a dark well with a coral edge on the obsidian card. */
.campaign-checkbox[aria-invalid='true']::before {
  background: var(--cmp-danger-bg);
  border: 2px solid var(--cmp-form-danger-ink);
}
.campaign-checkbox:focus-visible {
  outline: 2px solid var(--cmp-panel-ink);
  outline-offset: -2px;
}

.campaign-contact-submit {
  width: 100%;
}

.campaign-rules {
  color: var(--cmp-panel-ink-muted);
}

@media (prefers-reduced-motion: reduce) {
  .campaign-cta {
    transition: none;
  }
}

@container campaign-page (width < 48rem) {
  .campaign-stage--form {
    justify-content: flex-start;
  }
  .campaign-participation--form {
    grid-template-areas: 'form' 'wheel';
    gap: 0.75rem;
    padding-block: 1rem;
    --campaign-wheel-size: min(82cqw, 20rem);
  }
  .campaign-participation--contacts {
    grid-template-areas: 'form';
  }
  /* With the form first, its heading is the page's hero: the same display step as wheel_first. */
  .campaign-inline-headline--hero {
    font-size: clamp(var(--text-title-lg), 8.4cqw, 2.5rem);
    line-height: 1.08;
    letter-spacing: -0.035em;
  }
  .campaign-participation--contacts .campaign-wheel {
    display: none;
  }
  .campaign-form-card {
    --cmp-panel-ink: var(--cmp-ink);
    --cmp-panel-ink-muted: var(--cmp-ink-secondary);
    --cmp-form-danger-ink: var(--cmp-danger-ink);
    --surface-focus: var(--cmp-ink);
    background: transparent;
    border: 0;
    padding: 0;
  }
  .campaign-embedded .campaign-participation--contacts {
    padding-block-start: 3.5rem;
  }
  .campaign-participation--spinning {
    grid-template-areas: 'wheel' 'form';
    --campaign-wheel-size: min(
      84cqw,
      21rem,
      calc(var(--campaign-viewport-height, 100svh) - 6.5rem)
    );
  }
}
@container campaign-page (min-width: 48rem) {
  .campaign-participation {
    grid-template: 'wheel panel' auto / minmax(0, 1.1fr) minmax(22rem, 1fr);
    align-items: center;
    gap: clamp(2rem, 5cqw, 5rem);
    padding-block: 3rem;
    --campaign-wheel-size: 30rem;
  }
  .campaign-wheel {
    justify-self: start;
    inline-size: min(100%, var(--campaign-wheel-size));
  }
  .campaign-intro-panel,
  .campaign-form-stage {
    grid-area: panel;
    justify-self: end;
    inline-size: min(100%, 28rem);
    margin-inline: 0;
  }
  .campaign-intro-panel {
    display: grid;
    gap: 2rem;
    grid-template-areas: 'offer' 'start';
  }
  .campaign-start {
    inline-size: 100%;
  }
  .campaign-offer {
    text-align: left;
  }
  .campaign-headline {
    max-inline-size: 100%;
    margin-inline: 0;
    font-size: clamp(2.5rem, 4.6cqw, 3.5rem);
    line-height: 1.04;
  }
  .campaign-form-card {
    padding: 2rem;
  }
  .campaign-contact-submit {
    --cmp-cta-bg: var(--cmp-accent);
    --cmp-cta-bg-hover: var(--cmp-accent-hover);
    --cmp-cta-ink: var(--cmp-accent-ink);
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
        .campaign-participation--spinning
      ) {
      grid-template: 'wheel panel' auto / minmax(0, 1fr) minmax(0, 1fr);
      align-items: center;
      gap: 1rem;
      padding-block: 0.75rem;
      --campaign-wheel-size: min(100%, calc(var(--campaign-viewport-height, 100svh) - 6.5rem));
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
