import { normalizePhoneToE164 } from '../../../../../shared/domain/phone'
import { publicSpinRequestSchema } from '../../../../../shared/schemas/public'
import { getSqlite } from '../../../../db/client'
import { verifyAltchaPayload } from '../../../../utils/altcha'
import { parseCampaignConfigs, type DbCampaignRow } from '../../../../utils/campaign-mapper'
import { getClientIp } from '../../../../utils/client-ip'
import { getAppEnv } from '../../../../utils/env'
import { parseBodyOrThrow, throwApiError } from '../../../../utils/errors'
import { checkSpinIpRateLimit } from '../../../../utils/rate-limit'
import {
  buildRecoveryCookieName,
  buildRecoveryHintCookieName,
  executeAtomicSpin,
} from '../../../../utils/spin-engine'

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

  // 6. Validate campaign-configured required fields before transaction
  const sqlite = getSqlite()
  const campaignRow = sqlite.prepare('SELECT * FROM campaigns WHERE slug = ?').get(slug) as
    DbCampaignRow | undefined

  if (!campaignRow || campaignRow.status === 'DRAFT') {
    throwApiError(event, {
      statusCode: 404,
      code: 'CAMPAIGN_NOT_FOUND',
      message: 'Акция не найдена.',
    })
  }

  const { form } = parseCampaignConfigs(campaignRow)
  const enabledFields = new Set(
    form.fields.filter((field) => field.enabled).map((field) => field.key)
  )
  for (const field of form.fields) {
    if (!field.enabled || field.key === 'phone') continue
    if (field.key === 'name' && field.required && !body.name) {
      throwApiError(event, {
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: `Заполните поле «${field.label}».`,
      })
    }
    if (field.key === 'messenger' && field.required && !body.messenger) {
      throwApiError(event, {
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: `Заполните поле «${field.label}».`,
      })
    }
    if (field.key === 'email' && (field.required || body.email)) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) {
        throwApiError(event, {
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          message: 'Введите корректный адрес электронной почты.',
        })
      }
    }
    if (
      field.key === 'visit_type' &&
      (field.required || body.visitType) &&
      !field.options?.includes(body.visitType)
    ) {
      throwApiError(event, {
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: `Выберите значение для поля «${field.label}».`,
      })
    }
  }

  const customFields: Record<string, string> = {}
  if (enabledFields.has('messenger') && body.messenger) customFields.messenger = body.messenger
  if (enabledFields.has('visit_type') && body.visitType) customFields.visitType = body.visitType

  // 7. Execute synchronous BEGIN IMMEDIATE atomic spin (A1, A2, A3, A9, A11, A16)
  const result = executeAtomicSpin(
    sqlite,
    {
      campaignSlug: slug,
      idempotencyKey: body.idempotencyKey,
      canonicalPhone,
      displayName: enabledFields.has('name') ? body.name : '',
      email: enabledFields.has('email') ? body.email : '',
      customFields,
      pdnConsent: true,
      marketingConsent: body.marketingConsent,
      attribution: body.attribution,
      clientIp,
      userAgent,
    },
    { appOrigin: env.ADMIN_APP_ORIGIN }
  )

  if (!result.ok) {
    throwApiError(event, {
      statusCode: result.statusCode,
      code: result.code,
      message: result.message,
    })
  }

  // 8. Set HttpOnly bounded revocable host-only recovery cookie scoped strictly to this campaign (A3),
  // plus a zero-secret 1-byte SSR hint cookie on /c/<slug> so reloads never flash the wheel before recovery.
  if (result.recoverySecret) {
    const isSecure = env.NODE_ENV === 'production' && env.PUBLIC_APP_ORIGIN.startsWith('https://')
    setCookie(event, buildRecoveryCookieName(slug), result.recoverySecret, {
      httpOnly: true,
      secure: isSecure,
      sameSite: 'lax',
      path: `/api/public/campaigns/${slug}`,
      maxAge: result.recoveryMaxAgeSec,
    })
    setCookie(event, buildRecoveryHintCookieName(slug), '1', {
      httpOnly: true,
      secure: isSecure,
      sameSite: 'lax',
      path: `/c/${slug}`,
      maxAge: result.recoveryMaxAgeSec,
    })
  }

  setResponseHeader(event, 'Cache-Control', 'no-store')

  return {
    replayed: result.replayed,
    winningSectorId: result.winningSectorId,
    landingOffsetRatio: result.landingOffsetRatio,
    entitlement: result.entitlement,
  }
})
