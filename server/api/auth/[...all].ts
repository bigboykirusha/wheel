import type { H3Event } from 'h3'
import { getSqlite } from '../../db/client'
import { writeAuditLog } from '../../utils/audit'
import { getAuth } from '../../utils/auth'
import { getClientIp } from '../../utils/client-ip'
import { throwApiError } from '../../utils/errors'
import { checkAuthBackoff, clearAuthBackoff, recordAuthFailure } from '../../utils/rate-limit'
import { requireStaff } from '../../utils/staff-guard'

const BLOCKED_AUTH_SUBPATHS = [
  '/api/auth/change-password',
  '/api/auth/update-user',
  '/api/auth/delete-user',
]

/**
 * Reconstructs a clean Web Request for Better Auth while overwriting client-supplied
 * forwarding headers with our validated peer-checked clientIp (prevents IP spoofing
 * against Better Auth rate limits and session IP logs — A7, A13).
 */
async function buildSanitizedAuthRequest(
  event: H3Event,
  clientIp: string,
  preReadBody?: string
): Promise<Request> {
  const method = event.method.toUpperCase()
  const headers = new Headers()
  for (const [k, v] of Object.entries(getRequestHeaders(event))) {
    const lower = k.toLowerCase()
    if (lower === 'x-forwarded-for' || lower === 'x-real-ip') continue
    if (typeof v === 'string') headers.set(k, v)
  }
  if (clientIp && clientIp !== 'unknown') {
    headers.set('x-real-ip', clientIp)
  }

  let body: BodyInit | undefined
  if (method !== 'GET' && method !== 'HEAD') {
    if (preReadBody !== undefined) {
      body = preReadBody
    } else {
      const raw = await readRawBody(event, 'utf8')
      body = raw ?? undefined
    }
  }

  return new Request(getRequestURL(event).toString(), {
    method,
    headers,
    body,
  })
}

export default defineEventHandler(async (event) => {
  const path = getRequestURL(event).pathname.replace(/\/$/, '')
  const method = event.method.toUpperCase()
  const clientIp = getClientIp(event)

  // Staff password resets & profile lifecycle are managed strictly via /api/admin/staff/*
  // which enforces mandatory password length and immediate full-session revocation (A14).
  if (BLOCKED_AUTH_SUBPATHS.some((blocked) => path.startsWith(blocked))) {
    throwApiError(event, {
      statusCode: 403,
      code: 'ENDPOINT_DISABLED',
      message: 'Управление паролем и учётной записью выполняется через администратора клиники.',
    })
  }

  // Per-(account + IP) progressive backoff for sign-in & 2FA verification (A13 — zero global DoS)
  if (method === 'POST' && path === '/api/auth/sign-in/email') {
    const rawBody = (await readRawBody(event, 'utf8')) || ''
    let emailKey = 'unknown'
    try {
      const parsed = JSON.parse(rawBody || '{}') as { email?: string }
      if (parsed.email && typeof parsed.email === 'string') {
        emailKey = parsed.email.trim().toLowerCase()
      }
    } catch {
      // let Better Auth handle invalid JSON
    }

    const backoff = checkAuthBackoff(emailKey, clientIp)
    if (!backoff.allowed) {
      setResponseHeader(event, 'Retry-After', backoff.retryAfterSec)
      throwApiError(event, {
        statusCode: 429,
        code: 'AUTH_RATE_LIMITED',
        message: `Слишком много неудачных попыток входа. Повторите через ${backoff.retryAfterSec} сек.`,
      })
    }

    const webReq = await buildSanitizedAuthRequest(event, clientIp, rawBody)
    const response = await getAuth().handler(webReq)
    const sqlite = getSqlite()

    if (response.status >= 400) {
      recordAuthFailure(emailKey, clientIp)
      writeAuditLog(sqlite, {
        category: 'AUTH',
        action: 'LOGIN_FAILED',
        entityType: 'auth',
        entityId: 'sign-in',
        diff: { status: response.status },
        ipAddress: clientIp,
      })
    } else {
      clearAuthBackoff(emailKey, clientIp)
      writeAuditLog(sqlite, {
        category: 'AUTH',
        action: 'LOGIN_CREDENTIALS_OK',
        entityType: 'auth',
        entityId: 'sign-in',
        ipAddress: clientIp,
      })
    }
    return response
  }

  if (method === 'POST' && path.startsWith('/api/auth/two-factor/verify-')) {
    const webReq = await buildSanitizedAuthRequest(event, clientIp)
    const auth = getAuth()
    const activeSession = await auth.api.getSession({ headers: webReq.headers })
    if (activeSession && path === '/api/auth/two-factor/verify-totp') {
      const { user } = await requireStaff(event, { roles: ['admin_marketer', 'reception'] })
      const response = await auth.handler(webReq)
      if (response.ok && !user.twoFactorEnabled) {
        writeAuditLog(getSqlite(), {
          category: 'AUTH',
          action: 'MFA_ENABLED',
          actorUserId: user.id,
          actorRole: user.role,
          entityType: 'user',
          entityId: user.id,
          ipAddress: clientIp,
        })
      }
      return response
    }

    const backoff = checkAuthBackoff('totp-verify', clientIp)
    if (!backoff.allowed) {
      setResponseHeader(event, 'Retry-After', backoff.retryAfterSec)
      throwApiError(event, {
        statusCode: 429,
        code: 'AUTH_RATE_LIMITED',
        message: `Слишком много неудачных проверок 2FA. Повторите через ${backoff.retryAfterSec} сек.`,
      })
    }

    const response = await auth.handler(webReq)
    const sqlite = getSqlite()
    if (response.status >= 400) {
      recordAuthFailure('totp-verify', clientIp)
      writeAuditLog(sqlite, {
        category: 'AUTH',
        action: 'LOGIN_2FA_FAILED',
        entityType: 'auth',
        entityId: 'two-factor',
        diff: { status: response.status },
        ipAddress: clientIp,
      })
    } else {
      clearAuthBackoff('totp-verify', clientIp)
      writeAuditLog(sqlite, {
        category: 'AUTH',
        action: 'LOGIN_2FA_OK',
        entityType: 'auth',
        entityId: 'two-factor',
        ipAddress: clientIp,
      })
    }
    return response
  }

  const webReq = await buildSanitizedAuthRequest(event, clientIp)
  if (
    method === 'POST' &&
    (path === '/api/auth/two-factor/enable' || path === '/api/auth/two-factor/disable')
  ) {
    const { user } = await requireStaff(event, { roles: ['admin_marketer', 'reception'] })
    const response = await getAuth().handler(webReq)
    if (response.ok && user.twoFactorEnabled && path === '/api/auth/two-factor/disable') {
      writeAuditLog(getSqlite(), {
        category: 'AUTH',
        action: 'MFA_DISABLED',
        actorUserId: user.id,
        actorRole: user.role,
        entityType: 'user',
        entityId: user.id,
        ipAddress: clientIp,
      })
    }
    return response
  }
  return getAuth().handler(webReq)
})
