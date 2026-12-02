import { randomUUID } from 'node:crypto'
import { hashPassword } from 'better-auth/crypto'
import { createStaffSchema } from '../../../../shared/schemas/admin'
import { getSqlite } from '../../../db/client'
import { writeAuditLog } from '../../../utils/audit'
import { parseBodyOrThrow, throwApiError } from '../../../utils/errors'
import { requireStaff } from '../../../utils/staff-guard'

export default defineEventHandler(async (event) => {
  const { user, clientIp } = await requireStaff(event, { roles: ['admin_marketer'] })
  const body = await parseBodyOrThrow(event, createStaffSchema)

  const sqlite = getSqlite()
  const cleanEmail = body.email.trim().toLowerCase()
  const existing = sqlite.prepare('SELECT id FROM user WHERE LOWER(email) = ?').get(cleanEmail)
  if (existing) {
    throwApiError(event, {
      statusCode: 409,
      code: 'EMAIL_ALREADY_EXISTS',
      message: 'Сотрудник с таким рабочим email уже существует.',
    })
  }

  const userId = randomUUID()
  const passwordHash = await hashPassword(body.password)
  const nowMs = Date.now()

  const tx = sqlite.transaction(() => {
    sqlite
      .prepare(
        `INSERT INTO user (id, name, email, email_verified, role, is_active, two_factor_enabled, created_at, updated_at)
         VALUES (?, ?, ?, 1, ?, 1, 0, ?, ?)`
      )
      .run(userId, body.name.trim(), cleanEmail, body.role, nowMs, nowMs)

    sqlite
      .prepare(
        `INSERT INTO account (id, account_id, provider_id, user_id, password, created_at, updated_at)
         VALUES (?, ?, 'credential', ?, ?, ?, ?)`
      )
      .run(randomUUID(), userId, userId, passwordHash, nowMs, nowMs)

    writeAuditLog(sqlite, {
      category: 'AUTH',
      action: 'STAFF_CREATE',
      actorUserId: user.id,
      actorRole: user.role,
      entityType: 'user',
      entityId: userId,
      diff: { role: body.role },
      ipAddress: clientIp,
      createdAtMs: nowMs,
    })
  })

  tx.immediate()
  setResponseStatus(event, 201)

  return {
    staff: {
      id: userId,
      name: body.name.trim(),
      email: cleanEmail,
      role: body.role,
      isActive: true,
      twoFactorEnabled: false,
      lastLoginMsk: 'Не входил',
    },
  }
})
