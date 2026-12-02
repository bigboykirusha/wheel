import { z } from 'zod'
import { getSqlite } from '../../../db/client'
import { writeAuditLog } from '../../../utils/audit'
import { parseBodyOrThrow } from '../../../utils/errors'
import { requireStaff } from '../../../utils/staff-guard'

const authAuditSchema = z.object({
  action: z.literal('LOGOUT'),
})

export default defineEventHandler(async (event) => {
  const { user, clientIp } = await requireStaff(event, {
    roles: ['admin_marketer', 'reception'],
  })
  const body = await parseBodyOrThrow(event, authAuditSchema)

  writeAuditLog(getSqlite(), {
    category: 'AUTH',
    action: body.action,
    actorUserId: user.id,
    actorRole: user.role,
    entityType: 'user',
    entityId: user.id,
    ipAddress: clientIp,
  })

  return { ok: true }
})
