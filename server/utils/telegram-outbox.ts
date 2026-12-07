import { randomUUID } from 'node:crypto'
import type { SqliteClient } from '../db/client'
import { formatMskDateTimeRu } from '../../shared/domain/msk'
import { formatPhoneDisplay } from '../../shared/domain/phone'
import { getAppEnv } from './env'
import { logger } from './logger'
import { getClinicSettingsRow, safeJsonParse } from './campaign-mapper'

export type TelegramEventType = 'LEAD_WON' | 'LOW_STOCK' | 'EXHAUSTED' | 'TEST' | 'OPS_ALERT'

/** Exponential backoff schedule: 30s -> 2m -> 10m -> 30m -> 2h */
const RETRY_DELAYS_MS = [30_000, 120_000, 600_000, 1_800_000, 7_200_000] as const

export function getConfiguredTelegramChatIds(sqlite: SqliteClient): {
  enabled: boolean
  chatIds: string[]
  includePii: boolean
  includeUtm: boolean
} {
  const settings = getClinicSettingsRow(sqlite)
  const chatIds = safeJsonParse<string[]>(settings.telegram_chat_ids_json, []).filter(
    (c) => typeof c === 'string' && c.trim().length > 0
  )
  return {
    enabled: Boolean(settings.telegram_enabled),
    chatIds,
    includePii: Boolean(settings.telegram_include_pii),
    includeUtm: Boolean(settings.telegram_include_utm),
  }
}

/**
 * Formats a Telegram alert for a new prize issuance.
 * Privacy-conscious default (A6, DEC-08, AC-NTF-01):
 * ZERO patient phone, name, email, or custom fields unless telegram_include_pii is explicitly enabled.
 */
export function formatLeadWonTelegramText(params: {
  campaignName: string
  prizeTitle: string
  shortLabel: string
  issuedAtMs: number
  leadOpaqueId: string
  appOrigin: string
  includePii: boolean
  includeUtm: boolean
  displayName?: string | null
  canonicalPhone?: string | null
  utmSource?: string | null
  utmCampaign?: string | null
}): string {
  const lines = [
    'Новый сертификат Re’Me Clinic',
    '',
    `Кампания: ${params.campaignName}`,
    `Подарок: ${params.shortLabel} — ${params.prizeTitle}`,
    `Время: ${formatMskDateTimeRu(params.issuedAtMs)}`,
  ]

  if (params.includePii) {
    lines.push('')
    if (params.displayName) lines.push(`Пациент: ${params.displayName}`)
    if (params.canonicalPhone) lines.push(`Телефон: ${formatPhoneDisplay(params.canonicalPhone)}`)
  }

  if (params.includeUtm && (params.utmSource || params.utmCampaign)) {
    const utmParts = [params.utmSource, params.utmCampaign].filter(Boolean).join(' / ')
    lines.push(`Источник: ${utmParts}`)
  }

  const base = params.appOrigin.replace(/\/$/, '')
  lines.push('', `Карточка заявки: ${base}/admin/leads/${params.leadOpaqueId}`)
  return lines.join('\n')
}

export function formatLowStockTelegramText(params: {
  campaignName: string
  sectorLabel: string
  remaining: number
  stockCap: number
  campaignId: string
  appOrigin: string
}): string {
  const base = params.appOrigin.replace(/\/$/, '')
  const heading =
    params.remaining <= 0
      ? `Сектор «${params.sectorLabel}» полностью разобран`
      : `Заканчивается тираж сектора «${params.sectorLabel}»`
  return [
    heading,
    '',
    `Кампания: ${params.campaignName}`,
    `Остаток: ${params.remaining} из ${params.stockCap}`,
    '',
    `Настроить акцию: ${base}/admin/campaigns/${params.campaignId}/edit`,
  ].join('\n')
}

export function formatExhaustedTelegramText(params: {
  campaignName: string
  campaignId: string
  appOrigin: string
}): string {
  const base = params.appOrigin.replace(/\/$/, '')
  return [
    'Призовой фонд акции исчерпан',
    '',
    `Кампания: ${params.campaignName}`,
    'Новые прокрутки остановлены до пополнения лимитов.',
    '',
    `Управление акцией: ${base}/admin/campaigns/${params.campaignId}/edit`,
  ].join('\n')
}

/**
 * Inserts one or more PENDING outbox rows inside the caller's SQLite transaction.
 */
export function enqueueTelegramDeliveries(
  sqlite: SqliteClient,
  params: {
    eventType: TelegramEventType
    chatIds: string[]
    payloadText: string
    leadId?: string | null
    campaignId?: string | null
    nowMs?: number
  }
): string[] {
  const now = params.nowMs ?? Date.now()
  const ids: string[] = []
  const stmt = sqlite.prepare(
    `INSERT INTO telegram_deliveries
       (id, event_type, lead_id, campaign_id, chat_id, payload_text, status, attempt_count, max_attempts, next_attempt_at_ms, created_at_ms, updated_at_ms)
     VALUES (?, ?, ?, ?, ?, ?, 'PENDING', 0, 5, ?, ?, ?)`
  )

  for (const chatId of params.chatIds) {
    const clean = chatId.trim()
    if (!clean) continue
    const id = randomUUID()
    stmt.run(
      id,
      params.eventType,
      params.leadId ?? null,
      params.campaignId ?? null,
      clean,
      params.payloadText,
      now,
      now,
      now
    )
    ids.push(id)
  }

  return ids
}

export interface TelegramSendResult {
  ok: boolean
  httpStatus: number | null
  errorMessage?: string
  retryAfterSec?: number
}

export async function sendTelegramBotMessage(
  chatId: string,
  text: string,
  opts?: { botToken?: string; apiBaseUrl?: string; fetchFn?: typeof fetch }
): Promise<TelegramSendResult> {
  const env = getAppEnv()
  const botToken = opts?.botToken ?? env.TELEGRAM_BOT_TOKEN
  const apiBase = (opts?.apiBaseUrl ?? env.TELEGRAM_API_BASE_URL).replace(/\/$/, '')
  const fetchFn = opts?.fetchFn ?? fetch

  if (!botToken) {
    return {
      ok: false,
      httpStatus: null,
      errorMessage: 'TELEGRAM_BOT_TOKEN не настроен на сервере',
    }
  }

  try {
    const res = await fetchFn(`${apiBase}/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(8000),
    })

    if (res.ok) {
      return { ok: true, httpStatus: res.status }
    }

    let retryAfterSec: number | undefined
    let description = `HTTP ${res.status}`
    try {
      const body = (await res.json()) as {
        description?: string
        parameters?: { retry_after?: number }
      }
      if (body.description) description = `HTTP ${res.status}: ${body.description}`
      if (body.parameters?.retry_after) retryAfterSec = body.parameters.retry_after
    } catch {
      // ignore unparseable response
    }

    return {
      ok: false,
      httpStatus: res.status,
      errorMessage: description.slice(0, 300),
      retryAfterSec,
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Network error'
    return {
      ok: false,
      httpStatus: null,
      errorMessage: message.slice(0, 300),
    }
  }
}

interface PendingDeliveryRow {
  id: string
  chat_id: string
  payload_text: string
  attempt_count: number
  max_attempts: number
}

/**
 * Processes due PENDING rows in telegram_deliveries with at-least-once semantics (A10),
 * 429 Retry-After respect, and exponential backoff.
 */
export async function processPendingTelegramDeliveries(
  sqlite: SqliteClient,
  opts?: {
    limit?: number
    leadId?: string
    nowMs?: number
    botToken?: string
    apiBaseUrl?: string
    fetchFn?: typeof fetch
  }
): Promise<{ processed: number; sent: number; failed: number; rescheduled: number }> {
  const nowMs = opts?.nowMs ?? Date.now()
  const limit = opts?.limit ?? 10

  const due = opts?.leadId
    ? (sqlite
        .prepare(
          `SELECT id, chat_id, payload_text, attempt_count, max_attempts
           FROM telegram_deliveries
           WHERE status = 'PENDING' AND next_attempt_at_ms <= ? AND lead_id = ?
           ORDER BY created_at_ms ASC
           LIMIT ?`
        )
        .all(nowMs, opts.leadId, limit) as PendingDeliveryRow[])
    : (sqlite
        .prepare(
          `SELECT id, chat_id, payload_text, attempt_count, max_attempts
           FROM telegram_deliveries
           WHERE status = 'PENDING' AND next_attempt_at_ms <= ?
           ORDER BY created_at_ms ASC
           LIMIT ?`
        )
        .all(nowMs, limit) as PendingDeliveryRow[])

  let sent = 0
  let failed = 0
  let rescheduled = 0

  const markSent = sqlite.prepare(
    `UPDATE telegram_deliveries
     SET status = 'SENT', attempt_count = ?, sent_at_ms = ?, last_http_status = ?, last_error = NULL, updated_at_ms = ?
     WHERE id = ? AND status = 'PENDING'`
  )
  const markRetry = sqlite.prepare(
    `UPDATE telegram_deliveries
     SET status = 'PENDING', attempt_count = ?, next_attempt_at_ms = ?, last_http_status = ?, last_error = ?, updated_at_ms = ?
     WHERE id = ? AND status = 'PENDING'`
  )
  const markFailed = sqlite.prepare(
    `UPDATE telegram_deliveries
     SET status = 'FAILED', attempt_count = ?, last_http_status = ?, last_error = ?, updated_at_ms = ?
     WHERE id = ? AND status = 'PENDING'`
  )

  for (const row of due) {
    const nextAttemptCount = row.attempt_count + 1
    const result = await sendTelegramBotMessage(row.chat_id, row.payload_text, opts)
    const finishedMs = opts?.nowMs ?? Date.now()

    if (result.ok) {
      markSent.run(nextAttemptCount, finishedMs, result.httpStatus, finishedMs, row.id)
      sent += 1
      continue
    }

    const unrecoverableConfig =
      result.httpStatus === null && result.errorMessage?.includes('TELEGRAM_BOT_TOKEN')
    if (unrecoverableConfig || nextAttemptCount >= row.max_attempts) {
      markFailed.run(
        nextAttemptCount,
        result.httpStatus,
        result.errorMessage ?? 'Delivery failed',
        finishedMs,
        row.id
      )
      failed += 1
      logger.warn({ deliveryId: row.id, httpStatus: result.httpStatus }, 'Telegram delivery failed')
    } else {
      const delayMs = result.retryAfterSec
        ? result.retryAfterSec * 1000
        : (RETRY_DELAYS_MS[Math.min(nextAttemptCount - 1, RETRY_DELAYS_MS.length - 1)] ?? 600_000)
      markRetry.run(
        nextAttemptCount,
        finishedMs + delayMs,
        result.httpStatus,
        result.errorMessage ?? 'Transient error',
        finishedMs,
        row.id
      )
      rescheduled += 1
    }
  }

  return { processed: due.length, sent, failed, rescheduled }
}
