import { getSqlite } from '../../../../db/client'
import { writeAuditLog } from '../../../../utils/audit'
import { loadAdminCampaignDetail } from '../../../../utils/campaign-service'
import { throwApiError } from '../../../../utils/errors'
import { requireStaff } from '../../../../utils/staff-guard'

export default defineEventHandler(async (event) => {
  const { user, clientIp } = await requireStaff(event, { roles: ['admin_marketer'] })
  const id = getRouterParam(event, 'id')
  if (!id) {
    throwApiError(event, {
      statusCode: 404,
      code: 'CAMPAIGN_NOT_FOUND',
      message: 'Кампания не найдена.',
    })
  }

  const sqlite = getSqlite()
  const nowMs = Date.now()
  const res = sqlite
    .prepare('UPDATE campaigns SET pending_draft_json = NULL, updated_at_ms = ? WHERE id = ?')
    .run(nowMs, id)

  if (res.changes === 0) {
    throwApiError(event, {
      statusCode: 404,
      code: 'CAMPAIGN_NOT_FOUND',
      message: 'Кампания не найдена.',
    })
  }

  writeAuditLog(sqlite, {
    category: 'CONFIG',
    action: 'CAMPAIGN_DRAFT_DISCARD',
    actorUserId: user.id,
    actorRole: user.role,
    entityType: 'campaign',
    entityId: id,
    ipAddress: clientIp,
    createdAtMs: nowMs,
  })

  return {
    campaign: loadAdminCampaignDetail(sqlite, id),
  }
})
