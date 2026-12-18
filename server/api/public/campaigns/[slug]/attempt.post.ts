import { attemptSchema } from '../../../../../shared/schemas/public'
import { normalizePhoneToE164 } from '../../../../../shared/domain/phone'
import { getSqlite } from '../../../../db/client'
import { holdPrize, holdCookie } from '../../../../utils/spin-holds'
import { recordRejection } from '../../../../utils/journeys'
import { getAppEnv } from '../../../../utils/env'
import {
  isSqliteBusy,
  parseBodyOrThrow,
  SERVICE_BUSY,
  throwApiError,
} from '../../../../utils/errors'
import { checkSpinIpRateLimit } from '../../../../utils/rate-limit'
import { getClientIp } from '../../../../utils/client-ip'
import { verifyAltchaPayload } from '../../../../utils/altcha'
export default defineEventHandler(async (event) => {
  const slug = getRouterParam(event, 'slug')!.toLowerCase()
  const env = getAppEnv()
  const ip = getClientIp(event)
  const body = await parseBodyOrThrow(event, attemptSchema)
  const cookie = holdCookie(slug)
  const token = getCookie(event, cookie)
  setResponseHeader(event, 'Cache-Control', 'no-store')
  if (body.action === 'restore' && !token) return null
  const limit = checkSpinIpRateLimit('hold:' + ip, env.SPIN_RATE_LIMIT_PER_HOUR_PER_IP)
  if (!limit.allowed) {
    setResponseHeader(event, 'Retry-After', limit.retryAfterSec)
    throwApiError(event, {
      statusCode: 429,
      code: 'RATE_LIMITED',
      message: 'Слишком много попыток. Попробуйте позже.',
    })
  }
  if (
    body.action === 'draw' &&
    env.ALTCHA_ENABLED &&
    (!body.altchaPayload || !(await verifyAltchaPayload(body.altchaPayload)))
  )
    throwApiError(event, {
      statusCode: 400,
      code: 'ALTCHA_REQUIRED',
      message: 'Не удалось пройти проверку. Попробуйте ещё раз.',
    })
  const phone =
    body.pdnConsent && body.phone ? normalizePhoneToE164(body.phone) || undefined : undefined
  let result: ReturnType<typeof holdPrize>
  try {
    result = holdPrize(getSqlite(), {
      slug,
      action: body.action,
      revision: body.revision,
      token,
      phone,
      journey: body.journey,
      untracked: body.untracked,
    })
  } catch (err) {
    if (isSqliteBusy(err)) throwApiError(event, SERVICE_BUSY)
    throw err
  }
  if (!result.ok) {
    if (body.action === 'restore') return null
    recordRejection(getSqlite(), slug, body.journey, result.code)
    throwApiError(event, { statusCode: 409, code: result.code, message: result.message })
  }
  setCookie(event, cookie, result.token, {
    httpOnly: true,
    secure: env.PUBLIC_APP_ORIGIN.startsWith('https://'),
    sameSite: 'lax',
    path: `/api/public/campaigns/${slug}`,
    maxAge: Math.max(1, Math.ceil((result.prize.expiresAtMs - Date.now()) / 1000)),
  })
  return result.prize
})
