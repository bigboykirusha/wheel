import { isIP } from 'node:net'
import { isSqnsUrl } from '../../../../shared/domain/sqns'
import { updateClinicSettingsSchema } from '../../../../shared/schemas/admin'
import { getSqlite } from '../../../db/client'
import { writeAuditLog } from '../../../utils/audit'
import { getClinicSettingsRow, safeJsonParse } from '../../../utils/campaign-mapper'
import { isLoopbackIp } from '../../../utils/client-ip'
import { parseBodyOrThrow, throwApiError } from '../../../utils/errors'
import { requireStaff } from '../../../utils/staff-guard'

export default defineEventHandler(async (event) => {
  const { user, clientIp } = await requireStaff(event, { roles: ['admin_marketer'] })
  const body = await parseBodyOrThrow(event, updateClinicSettingsSchema)
  const sqlite = getSqlite()
  const current = getClinicSettingsRow(sqlite)

  if (body.defaultSqnsBookingUrl && !isSqnsUrl(body.defaultSqnsBookingUrl)) {
    throwApiError(event, {
      statusCode: 400,
      code: 'INVALID_SQNS_URL',
      message: 'Укажите адрес записи на https://sqns.ru или его поддомене.',
    })
  }

  const nowMs = Date.now()
  const nextEnabled =
    body.telegramEnabled !== undefined ? (body.telegramEnabled ? 1 : 0) : current.telegram_enabled
  const nextChatIds =
    body.telegramChatIds !== undefined
      ? JSON.stringify(body.telegramChatIds.map((c) => c.trim()).filter(Boolean))
      : current.telegram_chat_ids_json
  const nextYm =
    body.yandexMetricaId !== undefined ? body.yandexMetricaId.trim() : current.yandex_metrica_id
  const nextVk = body.vkPixelId !== undefined ? body.vkPixelId.trim() : current.vk_pixel_id
  const nextSqns =
    body.defaultSqnsBookingUrl !== undefined
      ? body.defaultSqnsBookingUrl.trim()
      : current.default_sqns_booking_url
  const nextIpAllowlist =
    body.clinicIpAllowlist !== undefined
      ? body.clinicIpAllowlist.trim()
      : current.clinic_ip_allowlist
  if (body.clinicIpAllowlist !== undefined && nextIpAllowlist) {
    const entries = nextIpAllowlist
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter(Boolean)
    const invalidEntry = entries.find((entry) => isIP(entry) === 0)
    if (invalidEntry) {
      throwApiError(event, {
        statusCode: 400,
        code: 'INVALID_IP_ALLOWLIST',
        message:
          'Укажите корректные IPv4/IPv6-адреса через запятую или с новой строки (подсети CIDR не поддерживаются).',
      })
    }
    if (!isLoopbackIp(clientIp) && !entries.includes(clientIp)) {
      throwApiError(event, {
        statusCode: 400,
        code: 'IP_SELF_LOCKOUT',
        message: `Добавьте свой текущий IP-адрес (${clientIp}) в список, чтобы не потерять доступ к кабинету.`,
      })
    }
  }
  const nextRetention =
    body.dataRetentionDays !== undefined ? body.dataRetentionDays : current.data_retention_days

  sqlite
    .transaction(() => {
      sqlite
        .prepare(
          `UPDATE clinic_settings
       SET telegram_enabled = ?,
           telegram_chat_ids_json = ?,
           yandex_metrica_id = ?,
           vk_pixel_id = ?,
           default_sqns_booking_url = ?,
           clinic_ip_allowlist = ?,
           data_retention_days = ?,
           updated_at_ms = ?
       WHERE id = 1`
        )
        .run(
          nextEnabled,
          nextChatIds,
          nextYm,
          nextVk,
          nextSqns,
          nextIpAllowlist,
          nextRetention,
          nowMs
        )

      writeAuditLog(sqlite, {
        category: 'CONFIG',
        action: 'SETTINGS_UPDATE',
        actorUserId: user.id,
        actorRole: user.role,
        entityType: 'clinic_settings',
        entityId: '1',
        diff: {
          telegramEnabled: Boolean(nextEnabled),
          chatCount: safeJsonParse<string[]>(nextChatIds, []).length,
          dataRetentionDays: nextRetention,
        },
        ipAddress: clientIp,
        createdAtMs: nowMs,
      })
    })
    .immediate()

  return { ok: true }
})
