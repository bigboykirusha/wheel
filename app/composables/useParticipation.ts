import type { PublicScreenState } from '~~/shared/constants/presets'
import type { SpinSubmitPayload, SpinSubmitResult } from './useCampaignDraw'
import type { EntitlementViewDTO, HeldPrize, PublicCampaignDTO } from '~~/shared/schemas/public'

const failureStates: Partial<Record<string, PublicScreenState>> = {
  ALREADY_PARTICIPATED: 'already-participated',
  CAMPAIGN_PAUSED: 'paused',
  CAMPAIGN_ENDED: 'ended',
  CAMPAIGN_NOT_STARTED: 'prestart',
  CAMPAIGN_EXHAUSTED: 'exhausted',
}

/** Both reservation and issue can fail if the offer changes while the page is open. */
export function participationFailure(error: unknown) {
  type Issue = { code?: string; message?: string }
  const { data } = (error ?? {}) as {
    data?: {
      error?: boolean | Issue
      statusMessage?: string
      message?: string
      data?: { error?: Issue }
    }
  }
  const issue = data?.error && typeof data.error === 'object' ? data.error : data?.data?.error
  const code = issue?.code || data?.statusMessage || 'NETWORK_ERROR'
  const detail = issue?.message || data?.message
  const message =
    detail && /[а-яё]/i.test(detail) ? detail : 'Нет ответа. Нажмите ещё раз, это безопасно.'
  return { ok: false as const, code, message, nextState: failureStates[code] }
}

// Random, time-bounded tab keys. Storage can be unavailable in an embedded browser.
function tabKey(name: string, ttl: number) {
  let memory: { value: string; until: number } | undefined
  let storedInTab = false
  function get() {
    if (memory && memory.until > Date.now()) return memory.value
    try {
      const stored = JSON.parse(sessionStorage.getItem(name) ?? 'null')
      if (
        stored?.until > Date.now() &&
        stored.until <= Date.now() + ttl &&
        typeof stored.value === 'string' &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(stored.value)
      ) {
        memory = stored
        storedInTab = true
        return stored.value as string
      }
    } catch {
      /* memory only */
    }
    memory = { value: crypto.randomUUID(), until: Date.now() + ttl }
    try {
      sessionStorage.setItem(name, JSON.stringify(memory))
      storedInTab = true
    } catch {
      storedInTab = false
    }
    return memory.value
  }
  function clear() {
    memory = undefined
    try {
      sessionStorage.removeItem(name)
    } catch {
      /* memory only */
    }
  }
  return { get, clear, identifiers: () => ({ journey: get(), untracked: !storedInTab }) }
}
function detectDeviceType(): 'mobile' | 'tablet' | 'desktop' {
  if (typeof window === 'undefined') return 'mobile'
  const w = window.innerWidth
  if (w < 768) return 'mobile'
  if (w < 1024) return 'tablet'
  return 'desktop'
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
    entryUrl: window.location.origin + window.location.pathname,
    referrer: document.referrer ? new URL(document.referrer).origin : undefined,
    deviceType: detectDeviceType(),
  }
}

export function useParticipation(
  slug: string,
  publicDto: Readonly<Ref<PublicCampaignDTO | undefined>>
) {
  async function solveOptionalAltcha(): Promise<string | undefined> {
    if (!publicDto.value?.altchaEnabled) return undefined
    try {
      const challenge = await $fetch<{
        algorithm: string
        challenge: string
        maxnumber?: number
        salt: string
        signature: string
      }>('/api/public/altcha/challenge', { timeout: 15_000, retry: 0 })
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

  const journey = tabKey('reme_visit_' + slug, 30 * 60_000)
  const retry = tabKey('reme_retry_' + slug, 15 * 60_000)
  async function attempt(action: 'draw' | 'respin' | 'restore', phone?: string) {
    const altchaPayload = action === 'draw' ? await solveOptionalAltcha() : undefined
    return $fetch<HeldPrize | null>(`/api/public/campaigns/${slug}/attempt`, {
      method: 'POST',
      timeout: 15_000,
      body: {
        action,
        revision: publicDto.value?.revision,
        phone,
        pdnConsent: phone ? true : undefined,
        altchaPayload,
        ...journey.identifiers(),
      },
    })
  }
  async function submitSpin(payload: SpinSubmitPayload): Promise<SpinSubmitResult> {
    try {
      const idempotencyKey = retry.get()
      const altchaPayload = await solveOptionalAltcha()
      const response = await $fetch<{
        replayed: boolean
        winningSectorId: string
        landingOffsetRatio: number
        entitlement: EntitlementViewDTO
      }>(`/api/public/campaigns/${slug}/spin`, {
        method: 'POST',
        timeout: 15_000,
        body: {
          idempotencyKey,
          revision: publicDto.value?.revision,
          ...journey.identifiers(),
          selection: payload.selection,
          phone: payload.phone,
          name: payload.name,
          messenger: payload.messenger,
          email: payload.email,
          visitType: payload.visitType,
          pdnConsent: payload.pdnConsent,
          companyWebsite: payload.companyWebsite,
          altchaPayload,
          attribution: captureAttribution(),
        },
      })

      retry.clear()

      return {
        ok: true,
        winningSectorId: response.winningSectorId,
        landingOffsetRatio: response.landingOffsetRatio,
        entitlement: response.entitlement,
        replayed: response.replayed,
      }
    } catch (err: unknown) {
      const failure = participationFailure(err)
      if (['OFFER_CHANGED', 'HOLD_EXPIRED', 'ALREADY_PARTICIPATED'].includes(failure.code))
        retry.clear()
      return failure
    }
  }

  return { attempt, journey, submitSpin, detectDeviceType }
}
