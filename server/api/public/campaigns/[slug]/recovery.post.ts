import { getSqlite } from '../../../../db/client'
import {
  buildEntitlementViewDTO,
  type DbCampaignRow,
  type DbEntitlementRow,
} from '../../../../utils/campaign-mapper'
import { sha256Hex } from '../../../../utils/crypto'
import { getAppEnv } from '../../../../utils/env'
import { throwApiError } from '../../../../utils/errors'
import { buildRecoveryCookieName } from '../../../../utils/spin-engine'

/**
 * Bounded, revocable zero-PII session recovery (INV-5.2, A3).
 * Reads STRICTLY from the HttpOnly path-scoped cookie (never query strings!).
 * Returns:
 * - 200 EntitlementViewDTO when active/redeemed/expired
 * - 404 when cookie missing, unknown, or past recovery TTL
 * - 410 Gone (+ clears cookie) immediately when VOIDED or 152-FZ erased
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

  const cookieName = buildRecoveryCookieName(slug)
  const recoverySecret = getCookie(event, cookieName)
  if (!recoverySecret || recoverySecret.length < 16) {
    throwApiError(event, {
      statusCode: 404,
      code: 'NO_RECOVERY_SESSION',
      message: 'Сохранённый сертификат в этом браузере не найден.',
    })
  }

  const sqlite = getSqlite()
  const campaign = sqlite.prepare('SELECT id, slug FROM campaigns WHERE slug = ?').get(slug) as
    Pick<DbCampaignRow, 'id' | 'slug'> | undefined

  if (!campaign) {
    throwApiError(event, {
      statusCode: 404,
      code: 'CAMPAIGN_NOT_FOUND',
      message: 'Акция не найдена.',
    })
  }

  const env = getAppEnv()
  const isSecure = env.NODE_ENV === 'production' && env.PUBLIC_APP_ORIGIN.startsWith('https://')
  const clearCookie = () => {
    deleteCookie(event, cookieName, {
      httpOnly: true,
      secure: isSecure,
      sameSite: 'lax',
      path: `/api/public/campaigns/${slug}`,
    })
  }

  const tokenHash = sha256Hex(recoverySecret)
  const row = sqlite
    .prepare(
      `SELECT e.*, l.erased_at_ms AS lead_erased_at_ms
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

  if (!row) {
    // Token either never existed or was nulled by VOID / 152-FZ erasure -> return 410 if cookie was present?
    // Per A3: missing/unknown returns 404; revoked/VOIDED returns 410 + clears cookie.
    clearCookie()
    throwApiError(event, {
      statusCode: 410,
      code: 'RECOVERY_REVOKED',
      message: 'Сохранённый доступ к сертификату аннулирован или устарел.',
    })
  }

  const nowMs = Date.now()
  if (row.status === 'VOIDED' || row.lead_erased_at_ms !== null) {
    clearCookie()
    throwApiError(event, {
      statusCode: 410,
      code: 'ENTITLEMENT_REVOKED',
      message: 'Сертификат аннулирован и больше недоступен.',
    })
  }

  if (row.recovery_expires_at_ms !== null && nowMs > row.recovery_expires_at_ms) {
    clearCookie()
    throwApiError(event, {
      statusCode: 404,
      code: 'RECOVERY_EXPIRED',
      message: 'Срок хранения сертификата в браузере истёк.',
    })
  }

  return {
    entitlement: buildEntitlementViewDTO(row, nowMs),
  }
})
