import { getSqlite } from '../../../../db/client'
import { writeAuditLog } from '../../../../utils/audit'
import type { DbCampaignRow } from '../../../../utils/campaign-mapper'
import { loadAdminCampaignDetail } from '../../../../utils/campaign-service'
import { throwApiError } from '../../../../utils/errors'
import { requireStaff } from '../../../../utils/staff-guard'

export default defineEventHandler(async (event) => {
  const { user, clientIp } = await requireStaff(event, { roles: ['admin_marketer'] })
  const id = getRouterParam(event, 'id')
  const sqlite = getSqlite()
  const existing = sqlite.prepare('SELECT * FROM campaigns WHERE id = ?').get(id) as
    DbCampaignRow | undefined

  if (!existing) {
    throwApiError(event, {
      statusCode: 404,
      code: 'CAMPAIGN_NOT_FOUND',
      message: 'Кампания не найдена.',
    })
  }
  if (existing.status !== 'ACTIVE') {
    throwApiError(event, {
      statusCode: 409,
      code: 'INVALID_STATUS_TRANSITION',
      message: 'Поставить на паузу можно только активную кампанию.',
    })
  }

  const nowMs = Date.now()
  sqlite
    .prepare("UPDATE campaigns SET status = 'PAUSED', updated_at_ms = ? WHERE id = ?")
    .run(nowMs, id)

  writeAuditLog(sqlite, {
    category: 'CONFIG',
    action: 'CAMPAIGN_PAUSE',
    actorUserId: user.id,
    actorRole: user.role,
    entityType: 'campaign',
    entityId: id!,
    diff: { prevStatus: 'ACTIVE', nextStatus: 'PAUSED' },
    ipAddress: clientIp,
    createdAtMs: nowMs,
  })

  return { campaign: loadAdminCampaignDetail(sqlite, id!) }
})
