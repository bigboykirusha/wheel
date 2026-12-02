import { campaignEditorPayloadSchema } from '../../../../../shared/schemas/campaign'
import { getSqlite } from '../../../../db/client'
import type { DbCampaignRow } from '../../../../utils/campaign-mapper'
import {
  applyCampaignPayloadLive,
  loadAdminCampaignDetail,
} from '../../../../utils/campaign-service'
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
      message: 'Завершённую кампанию нельзя опубликовать повторно. Дублируйте её в черновик.',
    })
  }

  const rawBody = await readBody(event).catch(() => null)
  const currentDetail = loadAdminCampaignDetail(sqlite, id)!
  let payload = currentDetail.editor

  if (rawBody && typeof rawBody === 'object' && 'sectors' in (rawBody as Record<string, unknown>)) {
    const parsed = campaignEditorPayloadSchema.safeParse(rawBody)
    if (!parsed.success) {
      throwApiError(event, {
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message || 'Некорректные данные кампании.',
        details: parsed.error.issues,
      })
    }
    payload = parsed.data
  }

  const isLiveUpdate = existing.status === 'ACTIVE'
  const res = applyCampaignPayloadLive(sqlite, {
    campaignId: id,
    payload,
    actorUserId: user.id,
    actorRole: user.role,
    clientIp,
    auditAction: isLiveUpdate ? 'CAMPAIGN_UPDATE_LIVE' : 'CAMPAIGN_PUBLISH',
    nextStatus: 'ACTIVE',
  })

  if (!res.ok) {
    throwApiError(event, {
      statusCode: 422,
      code: 'PUBLISH_BLOCKED',
      message:
        res.validation.issues[0]?.message || 'Нельзя опубликовать кампанию — исправьте ошибки.',
      details: res.validation.issues,
    })
  }

  return {
    campaign: loadAdminCampaignDetail(sqlite, id),
  }
})
