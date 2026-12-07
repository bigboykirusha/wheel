import { LIVE_DRAFT_SAVE_BLOCKERS } from '../../../../shared/domain/campaign-validation'
import { campaignEditorPayloadSchema } from '../../../../shared/schemas/campaign'
import { getSqlite } from '../../../db/client'
import { writeAuditLog } from '../../../utils/audit'
import type { DbCampaignRow } from '../../../utils/campaign-mapper'
import {
  applyCampaignPayloadLive,
  loadAdminCampaignDetail,
  validateCampaignAgainstDb,
} from '../../../utils/campaign-service'
import { parseBodyOrThrow, throwApiError } from '../../../utils/errors'
import { requireStaff } from '../../../utils/staff-guard'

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

  const body = await parseBodyOrThrow(event, campaignEditorPayloadSchema, 'editor')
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

  if (existing.status === 'ENDED') {
    throwApiError(event, {
      statusCode: 409,
      code: 'CAMPAIGN_ENDED',
      message: 'Завершённую кампанию нельзя редактировать — продублируйте её в новый черновик.',
    })
  }

  // Draft/Published separation: when editing an ACTIVE/PAUSED campaign with saveToDraft=true,
  // persist changes in pending_draft_json without altering the live public page until Publish!
  if ((existing.status === 'ACTIVE' || existing.status === 'PAUSED') && body.saveToDraft) {
    const validation = validateCampaignAgainstDb(sqlite, id, body)
    const hardBlockers = validation.issues.filter((i) => LIVE_DRAFT_SAVE_BLOCKERS.has(i.code))
    if (hardBlockers.length > 0) {
      throwApiError(event, {
        statusCode: 422,
        code: 'INVARIANT_VIOLATION',
        message: hardBlockers[0]!.message,
        details: hardBlockers,
      })
    }

    const nowMs = Date.now()
    const { saveToDraft: _, ...draftPayload } = body
    sqlite
      .prepare('UPDATE campaigns SET pending_draft_json = ?, updated_at_ms = ? WHERE id = ?')
      .run(JSON.stringify(draftPayload), nowMs, id)

    writeAuditLog(sqlite, {
      category: 'CONFIG',
      action: 'CAMPAIGN_DRAFT_SAVE',
      actorUserId: user.id,
      actorRole: user.role,
      entityType: 'campaign',
      entityId: id,
      diff: { slug: body.slug, pendingDraft: true },
      ipAddress: clientIp,
      createdAtMs: nowMs,
    })

    return {
      campaign: loadAdminCampaignDetail(sqlite, id),
      validation,
    }
  }

  // Direct live or DRAFT save
  const res = applyCampaignPayloadLive(sqlite, {
    campaignId: id,
    payload: body,
    actorUserId: user.id,
    actorRole: user.role,
    clientIp,
    auditAction:
      existing.status === 'ACTIVE' || existing.status === 'PAUSED'
        ? 'CAMPAIGN_UPDATE_LIVE'
        : 'CAMPAIGN_SAVE',
  })

  if (!res.ok) {
    throwApiError(event, {
      statusCode: 422,
      code: 'INVARIANT_VIOLATION',
      message: res.validation.issues[0]?.message || 'Исправьте ошибки конфигурации кампании.',
      details: res.validation.issues,
    })
  }

  return {
    campaign: loadAdminCampaignDetail(sqlite, id),
  }
})
