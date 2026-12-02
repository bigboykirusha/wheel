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
  if (existing.status === 'ACTIVE') {
    throwApiError(event, {
      statusCode: 409,
      code: 'CANNOT_ARCHIVE_ACTIVE',
      message: 'Сначала завершите или поставьте на паузу активную кампанию.',
    })
  }

  const nextArchived = existing.is_archived ? 0 : 1
  const nowMs = Date.now()
  sqlite
    .prepare('UPDATE campaigns SET is_archived = ?, updated_at_ms = ? WHERE id = ?')
    .run(nextArchived, nowMs, id)

  writeAuditLog(sqlite, {
    category: 'CONFIG',
    action: nextArchived ? 'CAMPAIGN_ARCHIVE' : 'CAMPAIGN_UNARCHIVE',
    actorUserId: user.id,
    actorRole: user.role,
    entityType: 'campaign',
    entityId: id!,
    diff: { isArchived: Boolean(nextArchived) },
    ipAddress: clientIp,
    createdAtMs: nowMs,
  })

  return { campaign: loadAdminCampaignDetail(sqlite, id!) }
})
