<script setup lang="ts">
import CampaignPage, {
  type SpinSubmitPayload,
  type SpinSubmitResult,
} from '~/components/campaign/CampaignPage.vue'
import CampaignNotice from '~/components/campaign/CampaignNotice.vue'
import { useConsentPixels } from '~/composables/useConsentPixels'
import type { CampaignViewModel, PresetId, PublicScreenState } from '~~/shared/constants/presets'
import { formatCampaignCountdownMsk } from '~~/shared/domain/msk'
import type { EntitlementViewDTO, PublicCampaignDTO } from '~~/shared/schemas/public'

definePageMeta({ layout: false, key: (route) => route.path })

const route = useRoute()
const rawSlug = computed(() => String(route.params.slug || '').trim())
const slug = computed(() => rawSlug.value.toLowerCase())
if (rawSlug.value && rawSlug.value !== slug.value) {
  await navigateTo(
    {
      path: `/c/${slug.value}`,
      query: route.query,
    },
    { redirectCode: 302, replace: true }
  )
}
const isEmbed = computed(() => route.query.embed === '1')
const setupStartedAt = import.meta.client ? performance.now() : 0

const {
  data: publicDto,
  error: loadError,
  status: loadStatus,
  refresh,
} = await useFetch<PublicCampaignDTO>(() => `/api/public/campaigns/${slug.value}`, {
  key: () => `public-campaign-${slug.value}`,
})

if (loadError.value?.statusCode === 404) {
  throw createError({
    statusCode: 404,
    statusMessage: 'Not Found',
    message: 'Акция не найдена',
    fatal: true,
  })
}

const config = useRuntimeConfig()
const countdownNow = ref<number | null>(null)

const ogOrigin = computed(() => String(config.public.appOrigin).replace(/\/$/, ''))
const ogTitle = computed(
  () => publicDto.value?.appearance.metaTitle || 'Колесо фортуны — Re’Me Clinic'
)
const ogDescription = computed(
  () =>
    publicDto.value?.appearance.metaDescription ||
    'Получите подарочный сертификат клиники эстетической медицины Re’Me Clinic.'
)
const ogImageUrl = computed(() => {
  const version = publicDto.value?.updatedAtMs ? `?v=${publicDto.value.updatedAtMs}` : ''
  return `${ogOrigin.value}/api/public/campaigns/${slug.value}/og.png${version}`
})

useSeoMeta({
  title: ogTitle,
  description: ogDescription,
  ogSiteName: 'Re’Me Clinic',
  ogLocale: 'ru_RU',
  ogTitle,
  ogDescription,
  ogType: 'website',
  ogUrl: () => `${ogOrigin.value}/c/${slug.value}`,
  ogImage: ogImageUrl,
  ogImageWidth: 1200,
  ogImageHeight: 630,
  ogImageType: 'image/png',
  ogImageAlt: ogTitle,
  twitterCard: 'summary_large_image',
  twitterTitle: ogTitle,
  twitterDescription: ogDescription,
  twitterImage: ogImageUrl,
})

// Mirror campaign preset onto <html> so fixed-height embeds/popups never expose a mismatched canvas band.
// UTM and embed variants of one campaign point search engines at the one clean URL.
useHead({
  link: [{ rel: 'canonical', href: () => `${ogOrigin.value}/c/${slug.value}` }],
  htmlAttrs: {
    'data-surface': 'campaign',
    'data-preset': () => publicDto.value?.themePreset || 'brandbook-olive',
  },
})

const viewModel = computed<CampaignViewModel | null>(() => {
  const dto = publicDto.value
  if (!dto) return null
  return {
    id: dto.id,
    slug: dto.slug,
    name: dto.name,
    status: dto.status,
    startsAtLabel: dto.startsAtLabel,
    countdownLabel:
      countdownNow.value === null
        ? dto.countdownLabel
        : formatCampaignCountdownMsk(dto.endsAtMs, countdownNow.value),
    expiresDisplay: dto.expiresDisplay,
    showCountdown: dto.showCountdown,
    exhaustedMode: dto.exhaustedSectorMode,
    transferability: dto.legal.transferability,
    minAge: dto.legal.minAge,
    singleUse: dto.legal.singleUse,
    nonStackable: dto.legal.nonStackable,
    presetId: dto.themePreset as PresetId,
    rimStyle: dto.appearance.rimStyle,
    textMode: dto.appearance.textMode,
    headline: dto.appearance.headline,
    ctaLabel: dto.appearance.ctaLabel,
    resultHeadline: dto.result.resultHeadline,
    resultDescription: dto.result.resultDescription,
    sqnsBookingUrl: dto.result.sqnsBookingUrl,
    showLogo: dto.appearance.showLogo,
    showResultQr: dto.result.showResultQr,
    showSaveCertificate: dto.result.showSaveCertificate,
    backgroundImagePath: dto.appearance.backgroundImagePath,
    backgroundOverlay: dto.appearance.backgroundOverlay,
    logoImagePath: dto.appearance.logoImagePath,
    pdnConsentUrl: dto.legal.pdnConsentUrl,
    privacyPolicyUrl: dto.legal.privacyPolicyUrl,
    advertisingConsentUrl: dto.legal.advertisingConsentUrl,
    rulesUrl: dto.legal.rulesUrl,
    rulesSummaryText: dto.legal.rulesSummaryText,
    medicalDisclaimerText: dto.legal.medicalDisclaimerText,
    customEndedHeadline: dto.result.customEndedHeadline,
    customEndedDescription: dto.result.customEndedDescription,
    sectors: dto.sectors,
    formFields: dto.formFields,
  }
})

const safeHintSlug = slug.value.replace(/[^a-z0-9_-]/gi, '').slice(0, 48)
const hasRecoveryHint = useState<boolean>(`public-recovery-hint-${slug.value}`, () =>
  Boolean(
    import.meta.server &&
    useCookie<string | null>(`reme_rec_hint_${safeHintSlug}`, { decode: (v) => v ?? null })
      .value === '1'
  )
)
const screenState = ref<PublicScreenState>(
  hasRecoveryHint.value ? 'loading' : (publicDto.value?.publicState ?? 'loading')
)
const recoveredEntitlement = ref<EntitlementViewDTO | null>(null)
const wonSectorId = ref<string | null>(null)

watch(
  () => publicDto.value?.publicState,
  (next) => {
    if (
      next &&
      !hasRecoveryHint.value &&
      !recoveredEntitlement.value &&
      screenState.value !== 'already-participated'
    ) {
      screenState.value = next
    }
  }
)

const pixels = useConsentPixels({
  yandexMetricaId: () => publicDto.value?.analytics.yandexMetricaId || '',
  vkPixelId: () => publicDto.value?.analytics.vkPixelId || '',
})

function detectDeviceType(): 'mobile' | 'tablet' | 'desktop' {
  if (typeof window === 'undefined') return 'mobile'
  const w = window.innerWidth
  if (w < 768) return 'mobile'
  if (w < 1024) return 'tablet'
  return 'desktop'
}

let inMemorySpinKey: { slug: string; key: string } | undefined

function getOrCreateIdempotencyKey(): string {
  const campaignSlug = slug.value
  if (inMemorySpinKey?.slug === campaignSlug) return inMemorySpinKey.key

  const storageKey = `reme_idemp_${campaignSlug}`
  const key = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('')
  inMemorySpinKey = { slug: campaignSlug, key }

  try {
    const stored = window.sessionStorage.getItem(storageKey)
    if (stored && stored.length >= 16) {
      inMemorySpinKey.key = stored
      return stored
    }
    window.sessionStorage.setItem(storageKey, key)
  } catch {
    // Embedded WebViews can deny storage. Retries still reuse the key until the frame unloads.
  }
  return key
}

function captureAttribution() {
  if (typeof window === 'undefined') return undefined
  const sp = new URLSearchParams(window.location.search)
  const getParam = (key: string) => sp.get(key)?.trim().slice(0, 120) || undefined
  return {
    utmSource: getParam('utm_source'),
    utmMedium: getParam('utm_medium'),
    utmCampaign: getParam('utm_campaign'),
    utmContent: getParam('utm_content'),
    utmTerm: getParam('utm_term'),
    yclid: getParam('yclid'),
    rbClickid: getParam('rb_clickid'),
    ymUid: getParam('_ym_uid'),
    entryUrl: window.location.href.slice(0, 500),
    referrer: document.referrer ? document.referrer.slice(0, 500) : undefined,
    deviceType: detectDeviceType(),
  }
}

function sendPublicEvent(
  eventType: 'wheel_open' | 'wheel_spin' | 'sqns_booking_click',
  readyMs?: number
) {
  const attr = captureAttribution()
  $fetch(`/api/public/campaigns/${slug.value}/events`, {
    method: 'POST',
    body: {
      eventType,
      deviceType: attr?.deviceType,
      utmSource: attr?.utmSource,
      utmCampaign: attr?.utmCampaign,
      ...(readyMs !== undefined ? { readyMs } : {}),
    },
  }).catch(() => {
    // Analytics failure never interrupts UX
  })
  pixels.trackGoal(eventType)
}

async function solveOptionalAltcha(): Promise<string | undefined> {
  if (!publicDto.value?.altchaEnabled) return undefined
  try {
    const challenge = await $fetch<{
      algorithm: string
      challenge: string
      maxnumber?: number
      salt: string
      signature: string
    }>('/api/public/altcha/challenge')
    const { solveChallenge } = await import('altcha-lib/v1')
    const { promise } = solveChallenge(
      challenge.challenge,
      challenge.salt,
      challenge.algorithm,
      challenge.maxnumber ?? 50_000
    )
    const sol = await promise
    if (!sol) return undefined
    const payloadObj = {
      algorithm: challenge.algorithm,
      challenge: challenge.challenge,
      number: sol.number,
      salt: challenge.salt,
      signature: challenge.signature,
    }
    return btoa(JSON.stringify(payloadObj))
  } catch {
    return undefined
  }
}

const campaignContent = useTemplateRef<HTMLElement>('campaignContent')
let embedResizeObserver: ResizeObserver | undefined
let recoveryController: AbortController | undefined
const recoveryFailed = ref(false)
const recoveryNotice = ref<'expired' | 'revoked' | 'unavailable' | null>(null)
let campaignController: AbortController | undefined
const checkingRecovery = ref(false)
let spinInFlight = false
let spinSettled = false
let deferredRecoveredEntitlement: EntitlementViewDTO | null = null

function requestEmbedClose(event: KeyboardEvent) {
  if (event.key === 'Escape' && !event.defaultPrevented) {
    window.parent.postMessage({ type: 'reme-wheel:close' }, '*')
  }
}

function requestRecovery() {
  recoveryController?.abort()
  const controller = new AbortController()
  recoveryController = controller
  checkingRecovery.value = true
  void recoverCertificate(slug.value, controller.signal).finally(() => {
    if (!controller.signal.aborted) checkingRecovery.value = false
  })
}

async function recheckCampaign() {
  campaignController?.abort()
  const controller = new AbortController()
  campaignController = controller
  try {
    const latest = await $fetch<PublicCampaignDTO>(`/api/public/campaigns/${slug.value}`, {
      signal: controller.signal,
    })
    if (!controller.signal.aborted) publicDto.value = latest
  } catch {
    // A background refresh must preserve the displayed form or an ongoing issuance.
  }
}

function syncVisibleState() {
  if (document.hidden || spinInFlight) return
  if (screenState.value === 'result' || hasRecoveryHint.value || recoveryFailed.value)
    requestRecovery()
  else if (!spinSettled) void recheckCampaign()
}

onMounted(() => {
  document.addEventListener('visibilitychange', syncVisibleState)
  watch(
    () => {
      if (screenState.value === 'result') {
        const certificate = recoveredEntitlement.value
        return certificate?.status === 'ISSUED' ? certificate.expiresAtMs : null
      }
      if (screenState.value === 'prestart') return publicDto.value?.startsAtMs
      return screenState.value === 'wheel' ? publicDto.value?.endsAtMs : null
    },
    (deadline, _, onCleanup) => {
      if (!deadline) return
      let timer: number
      const schedule = () => {
        const remaining = deadline + 1 - Date.now()
        if (remaining <= 0) {
          syncVisibleState()
          // Recheck if a device clock is ahead of the server or the network was unavailable.
          timer = window.setTimeout(schedule, 60_000)
        } else timer = window.setTimeout(schedule, Math.min(remaining, 2_147_483_647))
      }
      schedule()
      onCleanup(() => window.clearTimeout(timer))
    },
    { immediate: true }
  )
  watch(
    () =>
      screenState.value === 'wheel' && publicDto.value?.showCountdown && publicDto.value?.endsAtMs,
    (endsAtMs, _, onCleanup) => {
      if (!endsAtMs) return
      const updateCountdown = () => {
        countdownNow.value = Date.now()
      }
      updateCountdown()
      const timer = window.setInterval(updateCountdown, 15_000)
      onCleanup(() => window.clearInterval(timer))
    },
    { immediate: true }
  )
  if (isEmbed.value && window.parent !== window && campaignContent.value) {
    window.addEventListener('keydown', requestEmbedClose)
    embedResizeObserver = new ResizeObserver(([entry]) => {
      if (!entry) return
      window.parent.postMessage(
        { type: 'reme-wheel:resize', height: entry.contentRect.height },
        '*'
      )
    })
    embedResizeObserver.observe(campaignContent.value)
  }

  let opened = false
  watch(
    publicDto,
    (campaign) => {
      if (!campaign || opened) return
      opened = true
      pixels.hydrateConsent()
      const readyMs = Math.min(60_000, Math.round(performance.now() - setupStartedAt))
      sendPublicEvent('wheel_open', readyMs)
      requestRecovery()
    },
    { immediate: true, flush: 'post' }
  )
})

function applyRecoveredEntitlement(entitlement: EntitlementViewDTO) {
  recoveredEntitlement.value = entitlement
  wonSectorId.value = entitlement.sectorId
  screenState.value = 'result'
  hasRecoveryHint.value = false
}

function endedLocally() {
  const deadline = recoveredEntitlement.value?.expiresAtMs
  return deadline !== undefined && Date.now() > deadline
}

async function recoverCertificate(campaignSlug: string, signal: AbortSignal) {
  try {
    // 204 (no cookie in this browser) resolves to an empty body.
    const rec = await $fetch<{ entitlement: EntitlementViewDTO } | null>(
      `/api/public/campaigns/${campaignSlug}/recovery`,
      { method: 'POST', signal }
    )
    if (signal.aborted || (spinSettled && screenState.value !== 'result')) return
    recoveryFailed.value = false
    if (rec?.entitlement) {
      recoveryNotice.value = null
      if (spinInFlight) {
        deferredRecoveredEntitlement = rec.entitlement
      } else {
        applyRecoveredEntitlement(rec.entitlement)
      }
      return
    }
    if (!spinInFlight && (hasRecoveryHint.value || recoveredEntitlement.value)) {
      recoveryNotice.value = endedLocally() ? 'expired' : 'unavailable'
    }
  } catch (error) {
    if (signal.aborted || (spinSettled && screenState.value !== 'result')) return
    const status = (error as { statusCode?: number }).statusCode
    if (status !== 404 && status !== 410 && (hasRecoveryHint.value || recoveredEntitlement.value)) {
      recoveryFailed.value = true
      return
    }
    if (!spinInFlight && (hasRecoveryHint.value || recoveredEntitlement.value)) {
      recoveryNotice.value = status === 410 ? 'revoked' : endedLocally() ? 'expired' : 'unavailable'
    }
  }
  if (spinInFlight || signal.aborted) return
  recoveryFailed.value = false
  hasRecoveryHint.value = false
  if (screenState.value === 'loading' || screenState.value === 'result') {
    recoveredEntitlement.value = null
    wonSectorId.value = null
    spinSettled = false
    screenState.value = publicDto.value?.publicState ?? 'loading'
    await refresh()
  }
}

async function handleSubmitSpin(payload: SpinSubmitPayload): Promise<SpinSubmitResult> {
  campaignController?.abort()
  spinInFlight = true
  const idempotencyKey = getOrCreateIdempotencyKey()
  const altchaPayload = await solveOptionalAltcha()

  try {
    const response = await $fetch<{
      replayed: boolean
      winningSectorId: string
      landingOffsetRatio: number
      entitlement: EntitlementViewDTO
    }>(`/api/public/campaigns/${slug.value}/spin`, {
      method: 'POST',
      body: {
        idempotencyKey,
        phone: payload.phone,
        name: payload.name,
        messenger: payload.messenger,
        email: payload.email,
        visitType: payload.visitType,
        pdnConsent: payload.pdnConsent,
        marketingConsent: payload.marketingConsent,
        companyWebsite: payload.companyWebsite,
        altchaPayload,
        attribution: captureAttribution(),
      },
    })

    spinSettled = true
    spinInFlight = false
    deferredRecoveredEntitlement = null
    recoveryController?.abort()
    pixels.trackGoal('wheel_lead_submit')

    return {
      ok: true,
      winningSectorId: response.winningSectorId,
      landingOffsetRatio: response.landingOffsetRatio,
      entitlement: response.entitlement,
      replayed: response.replayed,
    }
  } catch (err: unknown) {
    spinInFlight = false
    const fetchErr = err as {
      data?: {
        error?: boolean | { code?: string; message?: string }
        statusMessage?: string
        message?: string
        data?: { error?: { code?: string; message?: string } }
      }
      statusCode?: number
    }
    const rawErrObj =
      typeof fetchErr?.data?.error === 'object' && fetchErr.data.error !== null
        ? fetchErr.data.error
        : fetchErr?.data?.data?.error
    const code = rawErrObj?.code || fetchErr?.data?.statusMessage || 'NETWORK_ERROR'
    // Only a message written for people (in Russian) reaches the form; a proxy page or a raw
    // technical string falls back to the safe-retry text.
    const serverMessage =
      rawErrObj?.message ||
      (fetchErr?.data?.message && fetchErr.data.message !== code ? fetchErr.data.message : '')
    const message = /[а-яё]/i.test(serverMessage || '')
      ? serverMessage!
      : 'Не удалось выполнить запрос. Пожалуйста, попробуйте ещё раз — повторная попытка безопасна.'

    if (code === 'ALREADY_PARTICIPATED') {
      return { ok: false, code, message, nextState: 'already-participated' }
    }
    if (code === 'CAMPAIGN_PAUSED') {
      recoveryController?.abort()
      await refresh()
      return { ok: false, code, message, nextState: 'paused' }
    }
    if (code === 'CAMPAIGN_ENDED') {
      recoveryController?.abort()
      await refresh()
      return { ok: false, code, message, nextState: 'ended' }
    }
    if (code === 'CAMPAIGN_NOT_STARTED') {
      recoveryController?.abort()
      await refresh()
      return { ok: false, code, message, nextState: 'prestart' }
    }
    if (code === 'CAMPAIGN_EXHAUSTED') {
      recoveryController?.abort()
      await refresh()
      return { ok: false, code, message, nextState: 'exhausted' }
    }

    if (deferredRecoveredEntitlement) {
      const recovered = deferredRecoveredEntitlement
      deferredRecoveredEntitlement = null
      applyRecoveredEntitlement(recovered)
    }

    return { ok: false, code, message }
  }
}

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', syncVisibleState)
  campaignController?.abort()
  recoveryController?.abort()
  embedResizeObserver?.disconnect()
  window.removeEventListener('keydown', requestEmbedClose)
})

function handleSpinComplete(payload: { sectorId: string; entitlement?: EntitlementViewDTO }) {
  wonSectorId.value = payload.sectorId
  if (payload.entitlement) {
    recoveredEntitlement.value = payload.entitlement
  }
  screenState.value = 'result'
}
</script>

<template>
  <div ref="campaignContent" class="flow-root">
    <CampaignNotice
      v-if="recoveryFailed"
      :campaign="viewModel"
      :preset-id="publicDto?.themePreset"
      :embedded="isEmbed"
      title="Не удалось загрузить сертификат"
      description="Сертификат сохранён за вашим номером. Проверьте подключение и повторите."
    >
      <template #action>
        <button
          type="button"
          class="campaign-cta w-full sm:w-auto"
          :aria-disabled="checkingRecovery || undefined"
          :aria-busy="checkingRecovery || undefined"
          @click="!checkingRecovery && requestRecovery()"
        >
          {{ checkingRecovery ? 'Загружаем сертификат…' : 'Повторить' }}
        </button>
      </template>
    </CampaignNotice>
    <CampaignNotice
      v-else-if="recoveryNotice"
      :campaign="viewModel"
      :preset-id="publicDto?.themePreset"
      :embedded="isEmbed"
      :title="
        recoveryNotice === 'expired'
          ? 'Срок действия сертификата истёк'
          : recoveryNotice === 'revoked'
            ? 'Доступ к сертификату отозван'
            : 'Срок сохранённого доступа истёк'
      "
      description="По вопросам о сертификате обратитесь к администратору клиники: назовите номер телефона, на который он выдан."
    >
      <template #action>
        <button type="button" class="campaign-cta w-full sm:w-auto" @click="recoveryNotice = null">
          Вернуться к акции
        </button>
      </template>
    </CampaignNotice>
    <CampaignPage
      v-else-if="viewModel"
      :campaign="viewModel"
      mode="standalone"
      :embedded="isEmbed"
      :screen-state="screenState"
      :loading-variant="hasRecoveryHint ? 'result' : 'wheel'"
      :won-sector-id="wonSectorId"
      :entitlement="recoveredEntitlement"
      :on-submit-spin="handleSubmitSpin"
      @spin-start="sendPublicEvent('wheel_spin')"
      @spin-complete="handleSpinComplete"
      @state-change="(st) => (screenState = st)"
      @sqns-click="sendPublicEvent('sqns_booking_click')"
    />
    <CampaignNotice
      v-else-if="loadError"
      :embedded="isEmbed"
      title="Не удалось загрузить акцию"
      description="Не получилось получить данные акции. Повторите загрузку через несколько секунд."
    >
      <template #action>
        <button
          type="button"
          class="campaign-cta w-full sm:w-auto"
          :aria-disabled="loadStatus === 'pending' || undefined"
          :aria-busy="loadStatus === 'pending' || undefined"
          @click="loadStatus !== 'pending' && refresh()"
        >
          {{ loadStatus === 'pending' ? 'Загружаем…' : 'Повторить загрузку' }}
        </button>
      </template>
    </CampaignNotice>
    <!-- Nuxt keeps the previous page while the campaign loads; this canvas is a last resort. -->
    <div
      v-else
      data-surface="campaign"
      class="min-h-dvh bg-[var(--cmp-canvas)]"
      aria-busy="true"
      role="status"
    >
      <span class="sr-only">Загрузка акции</span>
    </div>
  </div>
</template>
