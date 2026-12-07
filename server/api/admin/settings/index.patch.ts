import { isIP } from 'node:net'
import { isSafeHttpUrl } from '../../../../shared/domain/sqns'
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

  // DEC-08 / A6: Enabling PII in Telegram alerts requires explicit confirmation flag
  if (
    body.telegramIncludePii === true &&
    !current.telegram_include_pii &&
    body.telegramIncludePiiConfirmed !== true
  ) {
    throwApiError(event, {
      statusCode: 400,
      code: 'PII_CONFIRMATION_REQUIRED',
      message: 'Включение персональных данных в Telegram требует явного подтверждения.',
    })
  }

  if (body.defaultSqnsBookingUrl && !isSafeHttpUrl(body.defaultSqnsBookingUrl)) {
    throwApiError(event, {
      statusCode: 400,
      code: 'INVALID_SQNS_URL',
      message: 'Ссылка SQNS должна начинаться с https://.',
    })
  }

  const nowMs = Date.now()
  const nextEnabled =
    body.telegramEnabled !== undefined ? (body.telegramEnabled ? 1 : 0) : current.telegram_enabled
  const nextChatIds =
    body.telegramChatIds !== undefined
      ? JSON.stringify(body.telegramChatIds.map((c) => c.trim()).filter(Boolean))
      : current.telegram_chat_ids_json
  const nextIncludePii =
    body.telegramIncludePii !== undefined
      ? body.telegramIncludePii
        ? 1
        : 0
      : current.telegram_include_pii
  const nextIncludeUtm =
    body.telegramIncludeUtm !== undefined
      ? body.telegramIncludeUtm
        ? 1
        : 0
      : current.telegram_include_utm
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
    .prepare(
      `UPDATE clinic_settings
       SET telegram_enabled = ?,
           telegram_chat_ids_json = ?,
           telegram_include_pii = ?,
           telegram_include_utm = ?,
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
      nextIncludePii,
      nextIncludeUtm,
      nextYm,
      nextVk,
      nextSqns,
      nextIpAllowlist,
      nextRetention,
      nowMs
    )

  const action =
    body.telegramIncludePii === true && !current.telegram_include_pii
      ? 'TELEGRAM_PII_ENABLED'
      : 'SETTINGS_UPDATE'

  writeAuditLog(sqlite, {
    category: 'CONFIG',
    action,
    actorUserId: user.id,
    actorRole: user.role,
    entityType: 'clinic_settings',
    entityId: '1',
    diff: {
      telegramEnabled: Boolean(nextEnabled),
      telegramIncludePii: Boolean(nextIncludePii),
      telegramIncludeUtm: Boolean(nextIncludeUtm),
      chatCount: safeJsonParse<string[]>(nextChatIds, []).length,
      dataRetentionDays: nextRetention,
    },
    ipAddress: clientIp,
    createdAtMs: nowMs,
  })

  return { ok: true }
})
