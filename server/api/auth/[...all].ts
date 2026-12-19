import type { H3Event } from 'h3'
import { getSqlite } from '../../db/client'
import { writeAuditLog } from '../../utils/audit'
import { getAuth } from '../../utils/auth'
import { getClientIp } from '../../utils/client-ip'
import { throwApiError } from '../../utils/errors'
import { checkAuthBackoff, clearAuthBackoff, recordAuthFailure } from '../../utils/rate-limit'

// Only the endpoints the workspace uses reach Better Auth. Anything else it ships (sign-up,
// password reset and change, profile updates, account deletion) stays closed even if a future
// version enables it by default: staff accounts are managed through /api/admin/staff/*.
const ALLOWED_AUTH_PATHS = new Set(['/api/auth/sign-in/email', '/api/auth/sign-out'])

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
  if (!ALLOWED_AUTH_PATHS.has(path)) {
    throwApiError(event, {
      statusCode: 403,
      code: 'ENDPOINT_DISABLED',
      message: 'Управление паролем и учётной записью выполняется через администратора клиники.',
    })
  }

  // Per-(account + IP) progressive backoff for sign-in (A13 — zero global DoS)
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
      const signedInUser =
        emailKey !== 'unknown'
          ? (sqlite.prepare('SELECT id, role FROM user WHERE LOWER(email) = ?').get(emailKey) as
              { id: string; role: string } | undefined)
          : undefined
      writeAuditLog(sqlite, {
        category: 'AUTH',
        action: 'LOGIN_CREDENTIALS_OK',
        actorUserId: signedInUser?.id ?? null,
        actorRole: signedInUser?.role ?? null,
        entityType: signedInUser ? 'user' : 'auth',
        entityId: signedInUser?.id ?? 'sign-in',
        ipAddress: clientIp,
      })
    }
    return response
  }

  const webReq = await buildSanitizedAuthRequest(event, clientIp)
  const auth = getAuth()
  const current =
    method === 'POST' && path === '/api/auth/sign-out'
      ? await auth.api.getSession({ headers: webReq.headers })
      : null
  const response = await auth.handler(webReq)
  if (response.ok && current) {
    writeAuditLog(getSqlite(), {
      category: 'AUTH',
      action: 'LOGOUT',
      actorUserId: current.user.id,
      actorRole: current.user.role,
      entityType: 'user',
      entityId: current.user.id,
      ipAddress: clientIp,
    })
  }
  return response
})
