import { getSqlite } from '../../../../db/client'
import { writeAuditLog } from '../../../../utils/audit'
import { throwApiError } from '../../../../utils/errors'
import { getCallableLead } from '../../../../utils/follow-up-queue'
import { requireStaff } from '../../../../utils/staff-guard'

export default defineEventHandler(async (event) => {
  const { user, clientIp } = await requireStaff(event, { roles: ['admin_marketer', 'reception'] })
  const sqlite = getSqlite()
  const opaqueId = getRouterParam(event, 'opaqueId') ?? ''
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  return sqlite
    .transaction(() => {
      const lead = getCallableLead(sqlite, opaqueId)
      if (!lead)
        throwApiError(event, {
          statusCode: 409,
          code: 'LEAD_NOT_IN_QUEUE',
          message: 'Звонок недоступен. Список заявок обновлён.',
        })
      writeAuditLog(sqlite, {
        category: 'ACCESS',
        action: 'LEAD_FOLLOWUP_PHONE',
        actorUserId: user.id,
        actorRole: user.role,
        entityType: 'lead',
        entityId: lead.id,
        ipAddress: clientIp,
      })
      return { phone: lead.canonical_phone }
    })
    .immediate()
})
