import { getEffectiveEntitlementStatus } from '../../../../shared/domain/entitlement-state'
import { formatMskDateTimeRu } from '../../../../shared/domain/msk'
import { getSqlite } from '../../../db/client'
import {
  safeJsonParse,
  type DbEntitlementRow,
  type FrozenTermsSnapshot,
} from '../../../utils/campaign-mapper'
import { requireStaff } from '../../../utils/staff-guard'

/**
 * In-app operational resilience panel (A6):
 * Recent winners, low-stock flags, and failed Telegram deliveries visible directly in /admin.
 */
export default defineEventHandler(async (event) => {
  await requireStaff(event, { roles: ['admin_marketer'] })
  const sqlite = getSqlite()
  const nowMs = Date.now()

  const recentWinners = sqlite
    .prepare(
      `SELECT l.opaque_id, substr(l.canonical_phone,-4) AS tail, l.display_name, l.erased_at_ms, l.created_at_ms,
              c.name AS campaign_name, e.code, e.status, e.expires_at_ms, e.terms_snapshot_json
       FROM leads l
       JOIN campaigns c ON c.id = l.campaign_id
       JOIN entitlements e ON e.lead_id = l.id
       ORDER BY l.created_at_ms DESC
       LIMIT 8`
    )
    .all() as Array<{
    opaque_id: string
    tail: string | null
    display_name: string | null
    erased_at_ms: number | null
    created_at_ms: number
    campaign_name: string
    code: string
    status: DbEntitlementRow['status']
    expires_at_ms: number
    terms_snapshot_json: string
  }>

  const lowStock = sqlite
    .prepare(
      `SELECT s.id AS sector_id, s.short_label, s.stock_cap, s.issued_count, s.low_stock_threshold,
              c.id AS campaign_id, c.name AS campaign_name
       FROM campaign_sectors s
       JOIN campaigns c ON c.id = s.campaign_id
       WHERE c.status IN ('ACTIVE', 'PAUSED')
         AND s.status = 'ACTIVE'
         AND s.stock_cap IS NOT NULL
         AND (s.stock_cap - s.issued_count) <= s.low_stock_threshold
       ORDER BY (s.stock_cap - s.issued_count) ASC
       LIMIT 10`
    )
    .all() as Array<{
    sector_id: string
    short_label: string
    stock_cap: number
    issued_count: number
    low_stock_threshold: number
    campaign_id: string
    campaign_name: string
  }>

  const failedDeliveries = sqlite
    .prepare(
      `SELECT td.id, td.event_type, td.chat_id, td.last_error, td.updated_at_ms,
              l.opaque_id AS lead_opaque_id, c.name AS campaign_name
       FROM telegram_deliveries td
       LEFT JOIN leads l ON l.id = td.lead_id
       LEFT JOIN campaigns c ON c.id = td.campaign_id
       WHERE td.status = 'FAILED' AND td.lead_id IS NOT NULL
       ORDER BY td.updated_at_ms DESC
       LIMIT 10`
    )
    .all() as Array<{
    id: string
    event_type: string
    chat_id: string
    last_error: string | null
    updated_at_ms: number
    lead_opaque_id: string | null
    campaign_name: string | null
  }>

  return {
    recentWinners: recentWinners.map((w) => {
      const snap = safeJsonParse<Partial<FrozenTermsSnapshot>>(w.terms_snapshot_json, {})
      return {
        opaqueId: w.opaque_id,
        customerName: w.erased_at_ms
          ? '[Удалено по 152-ФЗ]'
          : w.display_name || (w.tail ? `Гость ·· ${w.tail}` : 'Гость'),
        campaignName: w.campaign_name,
        prizeNominal: snap.shortLabel || 'Подарок',
        code: w.code,
        status: getEffectiveEntitlementStatus(w.status, w.expires_at_ms, nowMs),
        issuedAtMsk: formatMskDateTimeRu(w.created_at_ms),
      }
    }),
    lowStock: lowStock.map((s) => ({
      sectorId: s.sector_id,
      campaignId: s.campaign_id,
      campaignName: s.campaign_name,
      shortLabel: s.short_label,
      remaining: Math.max(0, s.stock_cap - s.issued_count),
      stockCap: s.stock_cap,
      threshold: s.low_stock_threshold,
    })),
    failedDeliveries: failedDeliveries.map((d) => ({
      id: d.id,
      eventType: d.event_type,
      chatId: d.chat_id,
      error: d.last_error || 'Ошибка отправки',
      leadOpaqueId: d.lead_opaque_id,
      campaignName: d.campaign_name || 'Система',
      updatedAtMsk: formatMskDateTimeRu(d.updated_at_ms),
    })),
  }
})
