import { recordFollowUpOutcomeSchema } from '../../../../shared/schemas/admin'
import { getSqlite } from '../../../db/client'
import { writeAuditLog } from '../../../utils/audit'
import { parseBodyOrThrow, throwApiError } from '../../../utils/errors'
import { recordFollowUpOutcome } from '../../../utils/follow-up-queue'
import { requireStaff } from '../../../utils/staff-guard'

/**
 * Records the result of a reminder call. Narrower than the marketer's follow-up PATCH: reception
 * picks one outcome and may add a short comment; the dated line goes on top of the clinic note.
 */
export default defineEventHandler(async (event) => {
  const { user, clientIp } = await requireStaff(event, { roles: ['admin_marketer', 'reception'] })
  const opaqueId = getRouterParam(event, 'opaqueId') ?? ''
  const body = await parseBodyOrThrow(event, recordFollowUpOutcomeSchema)

  const sqlite = getSqlite()
  const result = recordFollowUpOutcome(
    sqlite,
    opaqueId,
    body.outcome,
    body.note,
    Date.now(),
    user.id
  )
  if (!result.ok) {
    throwApiError(event, {
      statusCode: 409,
      code: 'LEAD_NOT_IN_QUEUE',
      message:
        'Эта заявка не в списке «Сгорают»: подарок уже погашен, записан или без согласия на звонки.',
    })
  }

  writeAuditLog(sqlite, {
    category: 'ACCESS',
    action: 'LEAD_FOLLOWUP_OUTCOME',
    actorUserId: user.id,
    actorRole: user.role,
    entityType: 'lead',
    entityId: result.leadId,
    diff: {
      outcome: body.outcome,
      prevFollowUpStatus: result.prevStatus,
      nextFollowUpStatus: result.nextStatus,
    },
    ipAddress: clientIp,
  })

  return { ok: true, followUpStatus: result.nextStatus, lastNote: result.line }
})
