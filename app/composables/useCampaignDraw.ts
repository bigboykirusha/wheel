import type { CampaignViewModel, PublicScreenState } from '~~/shared/constants/presets'
import type { EntitlementViewDTO, HeldPrize } from '~~/shared/schemas/public'
import type { previewDraw } from '~/utils/campaignPreview'
import type CampaignContactForm from '~/components/campaign/CampaignContactForm.vue'
import type WheelStage from '~/components/wheel/WheelStage.vue'
import type GiftReveal from '~/components/campaign/GiftReveal.vue'
import { revealInFrame } from '~/utils/fullyVisible'
import { isCompactCampaignWidth } from '~/utils/campaignLayout'
import { participationFailure } from './useParticipation'
export interface SpinSubmitPayload {
  selection?: { sectorId: string; respun: boolean }
  phone: string
  name: string
  messenger: string
  email: string
  visitType: string
  pdnConsent: true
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

interface DrawOptions {
  campaign: CampaignViewModel
  mode: 'standalone' | 'preview'
  embedded: boolean
  screenState: PublicScreenState
  attempt?: (
    action: 'draw' | 'restore' | 'respin',
    phone?: string,
    companyWebsite?: string
  ) => Promise<HeldPrize | null>
  onSubmitSpin?: (payload: SpinSubmitPayload) => Promise<SpinSubmitResult>

  previewDraw?: typeof previewDraw
}
type DrawEvents = {
  metric: [event: 'wheel_landed']
  spinStart: []
  spinComplete: [
    payload: {
      sectorId: string
      entitlement?: EntitlementViewDTO
    },
  ]
  stateChange: [nextState: PublicScreenState]

  offerChanged: []
}
export function useCampaignDraw(
  props: Readonly<DrawOptions>,
  contactOpen: Ref<boolean>,
  emit: <K extends keyof DrawEvents>(event: K, ...args: DrawEvents[K]) => void
) {
  const visibleSectors = computed(() => props.campaign.sectors)
  const rootRef = ref<HTMLElement | null>(null)
  // Only a result the visitor asked for (form submit and spin) moves focus to the heading.
  // A certificate recovered on load leaves focus at the document start.
  const spinRequested = ref(false)
  const wheelRegion = ref<HTMLElement | null>(null)
  const contactForm = ref<InstanceType<typeof CampaignContactForm> | null>(null)

  const wheelFirst = computed(() => props.campaign.pageLayout === 'spin_first')
  const held = shallowRef<HeldPrize | null>(null)
  const choiceOpen = ref(false)
  const choiceHeading = ref<HTMLElement>()
  const heldIndex = computed(() =>
    visibleSectors.value.findIndex((s) => s.id === held.value?.winningSectorId)
  )
  const heldSector = computed(() => visibleSectors.value[heldIndex.value])
  let captured: SpinSubmitPayload | undefined
  /**
   * The draw began from the contact form (a spin_first page on a wide screen, or any page that
   * asked for the phone first): a gift without a choice is claimed at once, with no second press.
   */
  let fromForm = false
  let expiry: number | undefined
  const needsHold = computed(() => wheelFirst.value || props.campaign.allowRespin)
  const wheelStageRef = ref<InstanceType<typeof WheelStage> | null>(null)
  const giftStageRef = ref<InstanceType<typeof GiftReveal> | null>(null)

  // AUTO_HIDE can remove another wedge while this tab is in the background.
  watch(
    [() => visibleSectors.value.length, heldIndex],
    ([, index]) => {
      if (held.value && index >= 0)
        wheelStageRef.value?.restore(index, held.value.landingOffsetRatio)
    },
    { flush: 'post' }
  )

  /** A form-level message without a field (server or network). */
  const formError = ref<string | null>(null)
  const announcement = ref('')
  const phase = ref<'ready' | 'requesting' | 'spinning'>('ready')
  const localSubmitting = computed(() => phase.value === 'requesting')
  const localSpinning = computed(() => phase.value === 'spinning')
  const isLocked = computed(() => phase.value !== 'ready')
  const intro = computed(() => wheelFirst.value && !contactOpen.value && !held.value)
  /** A spin_first page opens on the wheel only in a compact container; wide pages show the form. */
  function wheelOpensPage() {
    const root = rootRef.value
    if (!wheelFirst.value || !root) return false
    if (props.campaign.giftMethod && props.campaign.giftMethod !== 'phone') return true
    return isCompactCampaignWidth(root.getBoundingClientRect().width)
  }
  /** The wedge the wheel stopped on, lit for a beat before the certificate takes the stage. */
  const landedSectorId = ref<string | null>(null)
  const stageLeaving = ref(false)
  /** The certificate arrives from a spin in this visit (not recovered on load): it gets an entrance. */
  const certificateArriving = ref(false)
  let landingTimer: number | undefined

  let disposed = false
  function resetOffer() {
    clearTimeout(expiry)
    captured = undefined
    fromForm = false
    held.value = null
    choiceOpen.value = false
  }

  function cancelReveal() {
    resetOffer()
    clearTimeout(landingTimer)
    landedSectorId.value = null
    stageLeaving.value = false
    announcement.value = ''
    if (localSpinning.value) phase.value = 'ready'
  }

  function changedOffer() {
    cancelReveal()
    formError.value = 'Условия акции изменились. Проверьте их и подтвердите согласие заново.'
  }

  watch(
    () => props.campaign.revision,
    () => {
      if (props.mode === 'standalone' && props.screenState === 'wheel') changedOffer()
    }
  )

  function expireOffer() {
    if (!held.value) return
    if (isLocked.value) {
      expiry = window.setTimeout(expireOffer, 1000)
      return
    }
    const typing = !!rootRef.value
      ?.querySelector('.campaign-actions')
      ?.contains(document.activeElement)
    resetOffer()
    formError.value = 'Бронь истекла. Можно участвовать снова.'
    // On a compact page the claim form folds away again: keep focus on the way back in.
    if (typing && wheelOpensPage())
      void nextTick(() =>
        rootRef.value?.querySelector<HTMLElement>('.campaign-first-action button')?.focus()
      )
  }

  onMounted(async () => {
    if (
      !needsHold.value ||
      props.mode === 'preview' ||
      !props.attempt ||
      props.screenState !== 'wheel'
    )
      return
    const revision = props.campaign.revision
    const saved = await props.attempt('restore').catch(() => null)
    if (
      saved &&
      !disposed &&
      props.campaign.revision === revision &&
      !isLocked.value &&
      !held.value &&
      props.screenState === 'wheel'
    ) {
      if (!visibleSectors.value.some((s) => s.id === saved.winningSectorId)) return
      presentOffer(saved, false)
    }
  })
  onBeforeUnmount(() => {
    disposed = true
    resetOffer()
    window.clearTimeout(landingTimer)
  })
  /** How long the landed wedge stays lit, and the last part of it in which the wheel steps back. */
  const LANDING_HOLD_MS = 320
  const STAGE_EXIT_MS = 140

  /**
   * The end of the draw: the wheel has stopped, the winning wedge stays lit while the others step
   * back, then the wheel fades and `reveal` shows the result. The page stays locked throughout, so
   * no second submit can start. Reduced motion, or a prize no longer on this wheel, reveals at once.
   */
  function landThenReveal(sectorId: string | null, reveal: () => void, leaving = true) {
    window.clearTimeout(landingTimer)
    const done = () => {
      landedSectorId.value = null
      stageLeaving.value = false
      certificateArriving.value = leaving
      reveal()
    }
    if (
      !sectorId ||
      document.hidden ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      done()
      return
    }
    landedSectorId.value = sectorId
    if (!leaving) {
      landingTimer = window.setTimeout(done, LANDING_HOLD_MS)
      return
    }
    landingTimer = window.setTimeout(() => {
      stageLeaving.value = true
      landingTimer = window.setTimeout(done, STAGE_EXIT_MS)
    }, LANDING_HOLD_MS - STAGE_EXIT_MS)
  }

  watch(
    () => props.screenState,
    (state) => {
      if (state === 'wheel') return
      cancelReveal()
      phase.value = 'ready'
    }
  )

  function retryWithAnotherPhone() {
    formError.value = null
    emit('stateChange', 'wheel')
    resetOffer()
    contactOpen.value = false
    if (!wheelOpensPage()) void nextTick(() => contactForm.value?.focusPhone())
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
        const heading = rootRef.value?.querySelector<HTMLElement>('main h1')
        heading?.focus({ preventScroll: true })
        if (props.embedded)
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              const cta = rootRef.value?.querySelector<HTMLElement>('[data-booking]')
              if (cta) void revealInFrame(cta)
            })
          )
        else rootRef.value?.scrollIntoView({ block: 'start', behavior: 'instant' })
      }
    },
    { flush: 'post' }
  )

  // The toolbar is a direct result preview. The campaign's own controls instead rehearse
  // the guest journey, using the same choice and landing as the public page.
  function runPreviewTestSpin() {
    if (props.mode !== 'preview' || isLocked.value || (!wheelStageRef.value && !giftStageRef.value))
      return
    const prize = props.previewDraw?.simulatePrize(props.campaign)
    if (!prize) return
    resetOffer()
    animatePrize(prize, () => emit('spinComplete', { sectorId: prize.winningSectorId }))
  }

  function submitPreview() {
    if (props.mode !== 'preview' || isLocked.value) return
    if (held.value) {
      certificateArriving.value = true
      emit('spinComplete', { sectorId: held.value.winningSectorId })
    } else if (needsHold.value && !contactOpen.value) void reserve('draw', undefined, true)
    else runPreviewTestSpin()
  }

  function revealActions() {
    const actions = rootRef.value?.querySelector<HTMLElement>('.campaign-actions')
    if (!actions) return
    if (props.embedded) revealInFrame(actions)
    else if (actions.offsetHeight <= (window.visualViewport?.height ?? window.innerHeight))
      actions.scrollIntoView({ block: 'nearest' })
  }

  function showFailure(failure: Extract<SpinSubmitResult, { ok: false }>) {
    if (failure.nextState) {
      emit('stateChange', failure.nextState)
      return
    }
    if (failure.code === 'HOLD_EXPIRED') resetOffer()
    if (failure.code === 'OFFER_CHANGED') emit('offerChanged')
    formError.value = failure.message
    void nextTick(() => {
      if (failure.code === 'PHONE_REQUIRED') contactForm.value?.focusPhone()
      revealActions()
    })
  }

  function presentOffer(prize: HeldPrize, focus = true) {
    held.value = prize
    choiceOpen.value = prize.canRespin
    window.clearTimeout(expiry)
    expiry = window.setTimeout(expireOffer, Math.max(0, prize.expiresAtMs - Date.now()))
    if (focus)
      void nextTick(() => {
        choiceHeading.value?.focus({ preventScroll: true })
        if (choiceHeading.value) choiceHeading.value.scrollIntoView({ block: 'nearest' })
        revealActions()
      })
  }
  function acceptGift() {
    if (isLocked.value || !held.value) return
    if (props.mode === 'preview' && fromForm) submitPreview()
    else if (captured) void handleFormSubmit(captured)
    else {
      choiceOpen.value = false
      void nextTick(() => {
        contactForm.value?.focusClaim()
        revealActions()
      })
    }
  }
  function animatePrize(
    prize: Pick<HeldPrize, 'winningSectorId' | 'landingOffsetRatio'>,
    finish: () => void,
    leaving = true
  ) {
    const index = visibleSectors.value.findIndex((s) => s.id === prize.winningSectorId)
    const wheel = wheelStageRef.value ?? giftStageRef.value
    if (index < 0 || !wheel) {
      finish()
      return
    }
    phase.value = 'spinning'
    announcement.value =
      props.campaign.mechanic === 'scratch'
        ? 'Сотрите покрытие или нажмите «Открыть сразу»'
        : props.campaign.mechanic === 'envelope'
          ? 'Открываем конверт…'
          : props.mode === 'preview'
            ? 'Тестовая прокрутка колеса…'
            : 'Колесо вращается…'
    if (props.mode === 'standalone') emit('spinStart')
    const stage = wheelRegion.value
    if (
      stage &&
      (props.campaign.mechanic === 'scratch' ||
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    ) {
      if (window.self === window.top) stage.scrollIntoView({ block: 'nearest' })
      else void revealInFrame(stage)
    }
    const revision = props.campaign.revision
    wheel.spinTo(
      index,
      () => {
        if (disposed || props.campaign.revision !== revision || props.screenState !== 'wheel')
          return
        landThenReveal(
          prize.winningSectorId,
          () => {
            phase.value = 'ready'
            if (props.mode === 'standalone' && !document.hidden) emit('metric', 'wheel_landed')
            finish()
          },
          leaving
        )
      },
      prize.landingOffsetRatio
    )
  }
  async function reserve(
    action: 'draw' | 'respin',
    contact?: SpinSubmitPayload,
    viaForm = !!contact
  ) {
    if (isLocked.value) return
    const preview = props.mode === 'preview'
    if (!preview && !props.attempt) return
    spinRequested.value = true
    formError.value = null
    phase.value = 'requesting'
    const revision = props.campaign.revision
    try {
      const prize = preview
        ? props.previewDraw?.simulatePrize(props.campaign, action === 'respin' ? held.value : null)
        : await props.attempt?.(action, contact?.phone, contact?.companyWebsite)
      // Reduced motion can immediately start a separate claim request in animatePrize.
      phase.value = 'ready'
      if (
        !prize ||
        disposed ||
        props.campaign.revision !== revision ||
        props.screenState !== 'wheel'
      )
        return
      if (contact) captured = contact
      if (viaForm) fromForm = true
      if (action === 'respin' && !prize.respun) {
        // The alternative sold out. Ask for an explicit claim instead of spinning to
        // the same sector or silently accepting a gift the guest wanted to replace.
        captured = undefined
        fromForm = false
        presentOffer(prize)
        formError.value = 'Других подарков сейчас нет. Первый подарок по-прежнему за вами.'
        return
      }
      animatePrize(
        prize,
        () => {
          if (props.campaign.revision !== revision || props.screenState !== 'wheel') return
          presentOffer(prize)
          announcement.value = heldSector.value?.fullTitle ?? 'Подарок выбран'
          if (fromForm && (prize.respun || !prize.canRespin)) {
            if (preview) submitPreview()
            else if (captured) void handleFormSubmit(captured)
          }
        },
        false
      )
    } catch (error) {
      phase.value = 'ready'
      if (!disposed && props.screenState === 'wheel') showFailure(participationFailure(error))
    }
  }
  async function handleFormSubmit(payload: SpinSubmitPayload) {
    if (isLocked.value || props.mode !== 'standalone' || !props.onSubmitSpin) return
    if (!held.value && needsHold.value) {
      await reserve('draw', payload)
      return
    }
    spinRequested.value = true
    formError.value = null
    phase.value = 'requesting'
    const selection = held.value
      ? { sectorId: held.value.winningSectorId, respun: held.value.respun }
      : undefined
    try {
      const result = await props.onSubmitSpin({ ...payload, selection })
      if (disposed || props.screenState !== 'wheel') return
      if (!result.ok) {
        showFailure(result)
        return
      }
      clearTimeout(expiry)
      captured = undefined
      const finish = () => {
        announcement.value = `Ваш подарок — ${result.entitlement.fullTitle}`
        emit('spinComplete', { sectorId: result.winningSectorId, entitlement: result.entitlement })
      }
      if (selection || result.replayed) {
        certificateArriving.value = true
        finish()
      } else animatePrize(result, finish)
    } catch (error) {
      showFailure(participationFailure(error))
    } finally {
      if (localSubmitting.value) phase.value = 'ready'
    }
  }

  return {
    rootRef,
    wheelRegion,
    contactForm,
    wheelFirst,
    wheelOpensPage,
    held,
    choiceOpen,
    choiceHeading,
    heldSector,
    wheelStageRef,
    giftStageRef,
    formError,
    announcement,
    localSubmitting,
    localSpinning,
    intro,
    landedSectorId,
    stageLeaving,
    certificateArriving,
    isLocked,
    visibleSectors,
    retryWithAnotherPhone,
    runPreviewTestSpin,
    submitPreview,
    reserve,
    acceptGift,
    handleFormSubmit,
  }
}
