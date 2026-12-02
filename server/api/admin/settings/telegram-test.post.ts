import { randomUUID } from 'node:crypto'
import { formatMskDateTimeRu } from '../../../../shared/domain/msk'
import { getSqlite } from '../../../db/client'
import { writeAuditLog } from '../../../utils/audit'
import { throwApiError } from '../../../utils/errors'
import { requireStaff } from '../../../utils/staff-guard'
import {
  getConfiguredTelegramChatIds,
  sendTelegramBotMessage,
} from '../../../utils/telegram-outbox'

export default defineEventHandler(async (event) => {
  const { user, clientIp } = await requireStaff(event, { roles: ['admin_marketer'] })
  const sqlite = getSqlite()
  const tgConfig = getConfiguredTelegramChatIds(sqlite)

  if (tgConfig.chatIds.length === 0) {
    throwApiError(event, {
      statusCode: 400,
      code: 'NO_CHAT_ID',
      message: 'Сначала укажите хотя бы один Chat ID и сохраните настройки Telegram.',
    })
  }

  const nowMs = Date.now()
  const text = [
    'Тестовое уведомление Re’Me Clinic Wheel',
    '',
    `Время: ${formatMskDateTimeRu(nowMs)}`,
    `Режим ПДн: ${tgConfig.includePii ? 'включён (с ПДн)' : 'отключён (безопасный по умолчанию)'}`,
  ].join('\n')

  const results = []
  let allOk = true

  for (const chatId of tgConfig.chatIds) {
    const res = await sendTelegramBotMessage(chatId, text)
    if (!res.ok) allOk = false

    sqlite
      .prepare(
        `INSERT INTO telegram_deliveries
           (id, event_type, chat_id, payload_text, status, attempt_count, max_attempts, next_attempt_at_ms, sent_at_ms, last_http_status, last_error, created_at_ms, updated_at_ms)
         VALUES (?, 'TEST', ?, ?, ?, 1, 1, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        randomUUID(),
        chatId,
        text,
        res.ok ? 'SENT' : 'FAILED',
        nowMs,
        res.ok ? nowMs : null,
        res.httpStatus,
        res.errorMessage ?? null,
        nowMs,
        nowMs
      )

    results.push({
      chatId,
      ok: res.ok,
      httpStatus: res.httpStatus,
      error: res.errorMessage ?? null,
    })
  }

  const statusLabel = allOk ? 'OK' : 'ERROR'
  sqlite
    .prepare(
      'UPDATE clinic_settings SET last_telegram_test_at_ms = ?, last_telegram_test_status = ? WHERE id = 1'
    )
    .run(nowMs, statusLabel)

  writeAuditLog(sqlite, {
    category: 'CONFIG',
    action: 'TELEGRAM_TEST',
    actorUserId: user.id,
    actorRole: user.role,
    entityType: 'clinic_settings',
    entityId: '1',
    diff: { status: statusLabel, testedChats: tgConfig.chatIds.length },
    ipAddress: clientIp,
    createdAtMs: nowMs,
  })

  return {
    ok: allOk,
    status: statusLabel,
    testedAtMsk: formatMskDateTimeRu(nowMs),
    results,
  }
})
