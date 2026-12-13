import { holdCookie } from '../../../../utils/spin-holds'
import { recordRejection } from '../../../../utils/journeys'
import { normalizePhoneToE164 } from '../../../../../shared/domain/phone'
import { publicSpinRequestSchema } from '../../../../../shared/schemas/public'
import { getSqlite } from '../../../../db/client'
import { verifyAltchaPayload } from '../../../../utils/altcha'
import { getClientIp } from '../../../../utils/client-ip'
import { getAppEnv } from '../../../../utils/env'
import { parseBodyOrThrow, throwApiError } from '../../../../utils/errors'
import { checkSpinIpRateLimit } from '../../../../utils/rate-limit'
import { setRecoveryCookies } from '../../../../utils/recovery'
import { executeAtomicSpin } from '../../../../utils/spin-engine'

export default defineEventHandler(async (event) => {
  const slug = getRouterParam(event, 'slug')?.trim().toLowerCase()
  if (!slug) {
    throwApiError(event, {
      statusCode: 404,
      code: 'CAMPAIGN_NOT_FOUND',
      message: 'Акция не найдена.',
    })
  }

  const env = getAppEnv()
  const clientIp = getClientIp(event)
  const userAgent = getRequestHeader(event, 'user-agent') || ''

  // 1. CGNAT-safe per-IP sliding-window limit (A7)
  const rl = checkSpinIpRateLimit(clientIp, env.SPIN_RATE_LIMIT_PER_HOUR_PER_IP)
  if (!rl.allowed) {
    setResponseHeader(event, 'Retry-After', rl.retryAfterSec)
    throwApiError(event, {
      statusCode: 429,
      code: 'RATE_LIMITED',
      message: 'Слишком много попыток с вашего подключения. Пожалуйста, повторите чуть позже.',
    })
  }

  // 2. Zod v4 body validation
  const body = await parseBodyOrThrow(event, publicSpinRequestSchema)

  // 3. Honeypot check (ADR-008)
  if (body.companyWebsite && body.companyWebsite.trim().length > 0) {
    throwApiError(event, {
      statusCode: 400,
      code: 'BOT_DETECTED',
      message: 'Не удалось обработать запрос. Обновите страницу и попробуйте снова.',
    })
  }

  // 4. Optional self-hosted ALTCHA PoW check (ADR-008)
  if (env.ALTCHA_ENABLED) {
    if (!body.altchaPayload || !(await verifyAltchaPayload(body.altchaPayload))) {
      throwApiError(event, {
        statusCode: 400,
        code: 'ALTCHA_REQUIRED',
        message: 'Не пройдена проверка защиты от автоматических запросов. Попробуйте ещё раз.',
      })
    }
  }

  // 5. Canonical E.164 phone normalization (INV-4.1, AT-06)
  const canonicalPhone = normalizePhoneToE164(body.phone)
  if (!canonicalPhone) {
    throwApiError(event, {
      statusCode: 400,
      code: 'INVALID_PHONE',
      message: 'Введите корректный номер телефона (например, +7 999 123-45-67).',
    })
  }

  // Campaign-specific validation follows idempotency lookup inside the transaction.
  const sqlite = getSqlite()
  const result = executeAtomicSpin(
    sqlite,
    {
      campaignSlug: slug,
      revision: body.revision,
      journey: body.journey,
      untracked: body.untracked,
      token: getCookie(event, holdCookie(slug)),
      selection: body.selection,
      idempotencyKey: body.idempotencyKey,
      canonicalPhone,
      submittedFields: {
        name: body.name,
        email: body.email,
        messenger: body.messenger,
        visit_type: body.visitType,
      },
      pdnConsent: true,
      attribution: body.attribution,
      clientIp,
      userAgent,
    },
    { appOrigin: env.ADMIN_APP_ORIGIN }
  )

  if (!result.ok) {
    recordRejection(sqlite, slug, body.journey, result.code)
    throwApiError(event, {
      statusCode: result.statusCode,
      code: result.code,
      message: result.message,
    })
  }

  deleteCookie(event, holdCookie(slug), { path: `/api/public/campaigns/${slug}` })
  if (result.recoverySecret) {
    setRecoveryCookies(event, slug, result.recoveryMaxAgeSec, result.recoverySecret)
  }

  setResponseHeader(event, 'Cache-Control', 'no-store')

  return {
    replayed: result.replayed,
    winningSectorId: result.winningSectorId,
    landingOffsetRatio: result.landingOffsetRatio,
    entitlement: result.entitlement,
  }
})
