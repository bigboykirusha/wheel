import { getSqlite } from '../../../../db/client'
import { writeAuditLog } from '../../../../utils/audit'
import { safeJsonParse, type FrozenTermsSnapshot } from '../../../../utils/campaign-mapper'
import { getAppEnv } from '../../../../utils/env'
import { throwApiError } from '../../../../utils/errors'
import { requireStaff } from '../../../../utils/staff-guard'
import {
  enqueueTelegramDeliveries,
  formatLeadWonTelegramText,
  getConfiguredTelegramChatIds,
  processPendingTelegramDeliveries,
} from '../../../../utils/telegram-outbox'

export default defineEventHandler(async (event) => {
  const { user, clientIp } = await requireStaff(event, { roles: ['admin_marketer'] })
  const opaqueId = getRouterParam(event, 'opaqueId')
  const sqlite = getSqlite()

  const lead = sqlite
    .prepare(
      `SELECT l.id, l.opaque_id, l.campaign_id, l.canonical_phone, l.display_name, l.attribution_json, l.erased_at_ms, l.created_at_ms,
              c.name AS campaign_name, e.terms_snapshot_json
       FROM leads l
       JOIN campaigns c ON c.id = l.campaign_id
       JOIN entitlements e ON e.lead_id = l.id
       WHERE l.opaque_id = ?`
    )
    .get(opaqueId) as
    | {
        id: string
        opaque_id: string
        campaign_id: string
        canonical_phone: string | null
        display_name: string | null
        attribution_json: string
        erased_at_ms: number | null
        created_at_ms: number
        campaign_name: string
        terms_snapshot_json: string
      }
    | undefined

  if (!lead) {
    throwApiError(event, { statusCode: 404, code: 'LEAD_NOT_FOUND', message: 'Заявка не найдена.' })
  }
  if (lead.erased_at_ms !== null) {
    throwApiError(event, {
      statusCode: 409,
      code: 'LEAD_ERASED',
      message: 'Повторная отправка невозможна: данные удалены по 152-ФЗ.',
    })
  }

  const nowMs = Date.now()
  const existingFailed = sqlite
    .prepare(
      "SELECT id FROM telegram_deliveries WHERE lead_id = ? AND status IN ('FAILED', 'PENDING')"
    )
    .all(lead.id) as Array<{ id: string }>

  if (existingFailed.length > 0) {
    sqlite
      .prepare(
        `UPDATE telegram_deliveries
         SET status = 'PENDING', attempt_count = 0, next_attempt_at_ms = ?, last_error = NULL, updated_at_ms = ?
         WHERE lead_id = ? AND status IN ('FAILED', 'PENDING')`
      )
      .run(nowMs, nowMs, lead.id)
  } else {
    const tgConfig = getConfiguredTelegramChatIds(sqlite)
    if (tgConfig.chatIds.length === 0) {
      throwApiError(event, {
        statusCode: 400,
        code: 'TELEGRAM_NOT_CONFIGURED',
        message: 'Не указан Chat ID рабочего чата Telegram в настройках клиники.',
      })
    }
    const snap = safeJsonParse<Partial<FrozenTermsSnapshot>>(lead.terms_snapshot_json, {})
    const attr = safeJsonParse<Record<string, string | null>>(lead.attribution_json, {})
    enqueueTelegramDeliveries(sqlite, {
      eventType: 'LEAD_WON',
      chatIds: tgConfig.chatIds,
      leadId: lead.id,
      campaignId: lead.campaign_id,
      payloadText: formatLeadWonTelegramText({
        campaignName: lead.campaign_name,
        prizeTitle: snap.fullTitle || 'Подарок',
        shortLabel: snap.shortLabel || 'Сертификат',
        issuedAtMs: lead.created_at_ms,
        leadOpaqueId: lead.opaque_id,
        appOrigin: getAppEnv().ADMIN_APP_ORIGIN,
        includePii: tgConfig.includePii,
        includeUtm: tgConfig.includeUtm,
        displayName: lead.display_name,
        canonicalPhone: lead.canonical_phone,
        utmSource: attr.utmSource,
        utmCampaign: attr.utmCampaign,
      }),
      nowMs,
    })
  }

  const outcome = await processPendingTelegramDeliveries(sqlite, {
    limit: 10,
    leadId: lead.id,
  })

  writeAuditLog(sqlite, {
    category: 'ACCESS',
    action: 'TELEGRAM_RETRY',
    actorUserId: user.id,
    actorRole: user.role,
    entityType: 'lead',
    entityId: lead.id,
    diff: outcome,
    ipAddress: clientIp,
  })

  return { ok: true, ...outcome }
})
