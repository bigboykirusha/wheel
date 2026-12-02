import { getSqlite } from '../../../../db/client'
import { writeAuditLog } from '../../../../utils/audit'
import type { DbCampaignRow } from '../../../../utils/campaign-mapper'
import {
  loadAdminCampaignDetail,
  validateCampaignAgainstDb,
} from '../../../../utils/campaign-service'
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
  if (existing.status !== 'PAUSED') {
    throwApiError(event, {
      statusCode: 409,
      code: 'INVALID_STATUS_TRANSITION',
      message: 'Возобновить можно только кампанию на паузе.',
    })
  }

  // Re-validate invariants before resuming (docs/product/04 §2.1)
  const detail = loadAdminCampaignDetail(sqlite, id!)!
  const validation = validateCampaignAgainstDb(sqlite, id!, detail.live)
  if (!validation.ready) {
    throwApiError(event, {
      statusCode: 422,
      code: 'RESUME_BLOCKED',
      message:
        validation.issues[0]?.message ||
        'Нельзя возобновить кампанию — проверьте сектора и правила.',
      details: validation.issues,
    })
  }

  const nowMs = Date.now()
  sqlite
    .prepare("UPDATE campaigns SET status = 'ACTIVE', updated_at_ms = ? WHERE id = ?")
    .run(nowMs, id)

  writeAuditLog(sqlite, {
    category: 'CONFIG',
    action: 'CAMPAIGN_RESUME',
    actorUserId: user.id,
    actorRole: user.role,
    entityType: 'campaign',
    entityId: id!,
    diff: { prevStatus: 'PAUSED', nextStatus: 'ACTIVE' },
    ipAddress: clientIp,
    createdAtMs: nowMs,
  })

  return { campaign: loadAdminCampaignDetail(sqlite, id!) }
})
