import { hashPassword } from 'better-auth/crypto'
import { updateStaffSchema } from '../../../../shared/schemas/admin'
import { getDb, getSqlite } from '../../../db/client'
import { writeAuditLog } from '../../../utils/audit'
import { parseBodyOrThrow, throwApiError } from '../../../utils/errors'
import { requireStaff, revokeAllUserSessions } from '../../../utils/staff-guard'

export default defineEventHandler(async (event) => {
  const { user, clientIp } = await requireStaff(event, { roles: ['admin_marketer'] })
  const targetId = getRouterParam(event, 'id')
  const body = await parseBodyOrThrow(event, updateStaffSchema)
  const sqlite = getSqlite()

  const target = sqlite
    .prepare('SELECT id, name, role, is_active FROM user WHERE id = ?')
    .get(targetId) as
    | {
        id: string
        name: string
        role: 'admin_marketer' | 'reception'
        is_active: number
      }
    | undefined

  if (!target) {
    throwApiError(event, {
      statusCode: 404,
      code: 'STAFF_NOT_FOUND',
      message: 'Сотрудник не найден.',
    })
  }

  const nextRole = body.role ?? target.role
  const nextActive = body.isActive !== undefined ? body.isActive : Boolean(target.is_active)

  // Guard: never disable or demote the last active admin_marketer!
  if (target.role === 'admin_marketer' && (!nextActive || nextRole !== 'admin_marketer')) {
    const activeAdmins = sqlite
      .prepare(
        "SELECT COUNT(*) AS cnt FROM user WHERE role = 'admin_marketer' AND is_active = 1 AND id != ?"
      )
      .get(target.id) as { cnt: number }
    if (activeAdmins.cnt < 1) {
      throwApiError(event, {
        statusCode: 409,
        code: 'LAST_ADMIN_PROTECTED',
        message: 'Нельзя отключить или понизить единственного активного администратора клиники.',
      })
    }
  }

  const newPasswordHash = body.newPassword ? await hashPassword(body.newPassword) : null
  const nowMs = Date.now()
  const securityChanged =
    nextRole !== target.role || nextActive !== Boolean(target.is_active) || Boolean(newPasswordHash)

  const tx = sqlite.transaction(() => {
    sqlite
      .prepare(
        `UPDATE user
         SET name = ?, role = ?, is_active = ?,
             updated_at = ?
         WHERE id = ?`
      )
      .run(body.name?.trim() || target.name, nextRole, nextActive ? 1 : 0, nowMs, target.id)

    if (newPasswordHash) {
      sqlite
        .prepare(
          "UPDATE account SET password = ?, updated_at = ? WHERE user_id = ? AND provider_id = 'credential'"
        )
        .run(newPasswordHash, nowMs, target.id)
    }

    writeAuditLog(sqlite, {
      category: 'AUTH',
      action: !nextActive && target.is_active ? 'STAFF_DISABLE' : 'STAFF_UPDATE',
      actorUserId: user.id,
      actorRole: user.role,
      entityType: 'user',
      entityId: target.id,
      diff: {
        prevRole: target.role,
        nextRole,
        prevActive: Boolean(target.is_active),
        nextActive,
        passwordReset: Boolean(newPasswordHash),
      },
      ipAddress: clientIp,
      createdAtMs: nowMs,
    })
  })

  tx.immediate()

  // A14: Immediately revoke all sessions on password, role or active-flag change
  if (securityChanged) {
    await revokeAllUserSessions(getDb(), target.id)
  }

  return { ok: true }
})
