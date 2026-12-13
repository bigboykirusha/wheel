import { PRIZE_HOLD_MS } from '../../../../../shared/constants/domain'
import { getSqlite } from '../../../../db/client'
import {
  buildEntitlementViewDTO,
  type DbCampaignRow,
  type DbEntitlementRow,
} from '../../../../utils/campaign-mapper'
import { sha256Hex } from '../../../../utils/crypto'
import { getAppEnv } from '../../../../utils/env'
import { throwApiError } from '../../../../utils/errors'
import {
  buildRecoveryCookieName,
  buildRecoveryHintCookieName,
  heldRecoveryCredential,
  setRecoveryCookies,
} from '../../../../utils/recovery'
import { holdCookie } from '../../../../utils/spin-holds'

/**
 * Bounded, revocable zero-PII session recovery (INV-5.2, A3).
 * Reads STRICTLY from the HttpOnly path-scoped cookie (never query strings!).
 * Returns:
 * - 200 EntitlementViewDTO when active/redeemed/expired
 * - 204 when this browser holds no usable recovery cookie (every first visit: not an error)
 * - 404 (+ clears cookie) when the cookie is past its recovery TTL
 * - 410 Gone (+ clears cookie) when the token is unknown, VOIDED or 152-FZ erased
 */
export default defineEventHandler((event) => {
  const slug = getRouterParam(event, 'slug')?.trim().toLowerCase()
  if (!slug) {
    throwApiError(event, {
      statusCode: 404,
      code: 'CAMPAIGN_NOT_FOUND',
      message: 'Акция не найдена.',
    })
  }

  setResponseHeader(event, 'Cache-Control', 'no-store')

  const env = getAppEnv()
  const isSecure = env.NODE_ENV === 'production' && env.PUBLIC_APP_ORIGIN.startsWith('https://')
  const cookieName = buildRecoveryCookieName(slug)
  const hintCookieName = buildRecoveryHintCookieName(slug)
  const clearHintCookie = () => {
    deleteCookie(event, hintCookieName, {
      httpOnly: true,
      secure: isSecure,
      sameSite: 'lax',
      path: `/c/${slug}`,
    })
  }
  const cookie = getCookie(event, cookieName)
  const hold = !cookie ? getCookie(event, holdCookie(slug)) : undefined
  const recoverySecret = hold ? heldRecoveryCredential(slug, hold) : cookie
  if (!recoverySecret || recoverySecret.length < 16) {
    clearHintCookie()
    setResponseStatus(event, 204)
    return null
  }

  const sqlite = getSqlite()
  const campaign = sqlite.prepare('SELECT id, slug FROM campaigns WHERE slug = ?').get(slug) as
    DbCampaignRow | undefined

  if (!campaign) {
    throwApiError(event, {
      statusCode: 404,
      code: 'CAMPAIGN_NOT_FOUND',
      message: 'Акция не найдена.',
    })
  }

  const clearCookie = () => {
    deleteCookie(event, cookieName, {
      httpOnly: true,
      secure: isSecure,
      sameSite: 'lax',
      path: `/api/public/campaigns/${slug}`,
    })
    clearHintCookie()
  }

  const tokenHash = sha256Hex(recoverySecret)
  const row = sqlite
    .prepare(
      `SELECT e.*, l.erased_at_ms AS lead_erased_at_ms, l.marketing_consent AS lead_marketing_consent
       FROM entitlements e
       JOIN leads l ON l.id = e.lead_id
       WHERE e.campaign_id = ? AND e.recovery_token_hash = ?`
    )
    .get(campaign!.id, tokenHash) as
    | (DbEntitlementRow & {
        recovery_expires_at_ms: number | null
        lead_erased_at_ms: number | null
      })
    | undefined

  const nowMs = Date.now()
  // A normal, unclaimed hold has no certificate. Leave it untouched for /attempt restore.
  if (hold && (!row || nowMs >= row.created_at_ms + PRIZE_HOLD_MS)) {
    clearHintCookie()
    setResponseStatus(event, 204)
    return null
  }
  if (!row) {
    // A present but unknown token was nulled by VOID / 152-FZ erasure (A3): 410 + clear cookie.
    clearCookie()
    throwApiError(event, {
      statusCode: 410,
      code: 'RECOVERY_REVOKED',
      message: 'Сохранённый доступ к сертификату аннулирован или устарел.',
    })
  }

  if (row.status === 'VOIDED' || row.lead_erased_at_ms !== null) {
    clearCookie()
    throwApiError(event, {
      statusCode: 410,
      code: 'ENTITLEMENT_REVOKED',
      message: 'Сертификат аннулирован и больше недоступен.',
    })
  }

  if (row.recovery_expires_at_ms === null || nowMs >= row.recovery_expires_at_ms) {
    clearCookie()
    throwApiError(event, {
      statusCode: 404,
      code: 'RECOVERY_EXPIRED',
      message: 'Срок хранения сертификата в браузере истёк.',
    })
  }

  const remainingSec = Math.ceil((row.recovery_expires_at_ms - nowMs) / 1000)
  if (hold) deleteCookie(event, holdCookie(slug), { path: `/api/public/campaigns/${slug}` })
  setRecoveryCookies(event, slug, remainingSec, hold ? recoverySecret : undefined)

  return {
    entitlement: buildEntitlementViewDTO(row, nowMs),
  }
})
