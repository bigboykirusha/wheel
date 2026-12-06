import { randomUUID } from 'node:crypto'
import type { SqliteClient } from '../db/client'
import {
  validateCampaignConfig,
  type PublishReadinessResult,
} from '../../shared/domain/campaign-validation'
import {
  formatMskDateRu,
  formatMskDateTimeRu,
  mskDateEndInclusiveMs,
  mskDateStartMs,
  parseRuOrIsoDateToYmd,
} from '../../shared/domain/msk'
import {
  campaignEditorPayloadSchema,
  type CampaignEditorPayload,
  type SectorEditorInput,
} from '../../shared/schemas/campaign'
import { writeAuditLog } from './audit'
import {
  campaignRowToEditorPayload,
  formatValidityDisplay,
  safeJsonParse,
  type DbCampaignRow,
  type DbSectorRow,
} from './campaign-mapper'

export interface AdminCampaignDetailDTO {
  id: string
  status: DbCampaignRow['status']
  isArchived: boolean
  publishedAtMs: number | null
  updatedAtMs: number
  updatedAtLabel: string
  startsAtLabel: string
  endsAtLabel: string
  expiresDisplay: string
  spinsCount: number
  redeemedCount: number
  failedTelegramCount: number
  hasPendingDraft: boolean
  /** The active editor payload (pending draft if present, else live published config) */
  editor: CampaignEditorPayload
  /** Live published payload (always reflects what /c/:slug renders when ACTIVE) */
  live: CampaignEditorPayload
}

export function loadAdminCampaignDetail(
  sqlite: SqliteClient,
  campaignId: string
): AdminCampaignDetailDTO | null {
  const row = sqlite.prepare('SELECT * FROM campaigns WHERE id = ?').get(campaignId) as
    DbCampaignRow | undefined
  if (!row) return null

  const sectorRows = sqlite
    .prepare('SELECT * FROM campaign_sectors WHERE campaign_id = ? ORDER BY display_order ASC')
    .all(campaignId) as DbSectorRow[]

  const stats = sqlite
    .prepare(
      `SELECT
         COUNT(*) AS spins_count,
         SUM(CASE WHEN status = 'REDEEMED' THEN 1 ELSE 0 END) AS redeemed_count
       FROM entitlements
       WHERE campaign_id = ?`
    )
    .get(campaignId) as { spins_count: number; redeemed_count: number | null }

  const tgFailed = sqlite
    .prepare(
      `SELECT COUNT(*) AS cnt FROM telegram_deliveries
       WHERE campaign_id = ? AND status = 'FAILED'`
    )
    .get(campaignId) as { cnt: number }

  const live = campaignRowToEditorPayload(row, sectorRows)
  let editor = live
  let hasPendingDraft = false

  if (row.pending_draft_json) {
    const parsed = campaignEditorPayloadSchema.safeParse(
      safeJsonParse(row.pending_draft_json, null)
    )
    if (parsed.success) {
      // Keep live issuedCount synced into draft sectors so admin sees real-time stock consumption
      const liveIssuedById = new Map(sectorRows.map((s) => [s.id, s.issued_count]))
      editor = {
        ...parsed.data,
        sectors: parsed.data.sectors.map((s) => ({
          ...s,
          issuedCount: s.id ? (liveIssuedById.get(s.id) ?? s.issuedCount ?? 0) : 0,
        })),
      }
      hasPendingDraft = true
    }
  }

  return {
    id: row.id,
    status: row.status,
    isArchived: Boolean(row.is_archived),
    publishedAtMs: row.published_at_ms,
    updatedAtMs: row.updated_at_ms,
    updatedAtLabel: formatMskDateTimeRu(row.updated_at_ms),
    startsAtLabel: row.starts_at_ms ? formatMskDateRu(row.starts_at_ms) : 'Не задан',
    endsAtLabel: row.ends_at_ms ? formatMskDateRu(row.ends_at_ms) : 'Бессрочно',
    expiresDisplay: formatValidityDisplay(row),
    spinsCount: stats.spins_count || 0,
    redeemedCount: stats.redeemed_count || 0,
    failedTelegramCount: tgFailed.cnt || 0,
    hasPendingDraft,
    editor,
    live,
  }
}

export function listAdminCampaigns(sqlite: SqliteClient): AdminCampaignDetailDTO[] {
  const rows = sqlite
    .prepare('SELECT id FROM campaigns ORDER BY updated_at_ms DESC')
    .all() as Array<{ id: string }>
  const out: AdminCampaignDetailDTO[] = []
  for (const r of rows) {
    const item = loadAdminCampaignDetail(sqlite, r.id)
    if (item) out.push(item)
  }
  return out
}

function buildSectorDbValues(sec: SectorEditorInput) {
  const prizePayload = {
    amountRub: sec.prizeType === 'FIXED_DISCOUNT' ? Number(sec.prizeValue) || 0 : null,
    percent: sec.prizeType === 'PERCENT_DISCOUNT' ? Number(sec.prizeValue) || 10 : null,
    maxDiscountRub: sec.maxDiscountRub ?? null,
    giftName:
      sec.prizeType === 'FREE_SERVICE_OR_GIFT'
        ? sec.prizeValue || sec.shortLabel || sec.fullTitle
        : null,
    shortSublabel: sec.shortSublabel || '',
    serviceLine: sec.serviceLine || sec.fullTitle,
  }
  const offerRules = {
    eligibleServicesText: sec.eligibleServices || 'Процедуры клиники Re’Me',
    minCheckRub: sec.minCheckRub ?? null,
    stackableWithOtherPromos: false,
    stackableWithLoyaltyBonuses: false,
  }
  const resultOverride =
    sec.resultHeadlineOverride ||
    sec.resultDescriptionOverride ||
    sec.sqnsUrlOverride ||
    sec.resultImagePath
      ? JSON.stringify({
          headline: sec.resultHeadlineOverride || undefined,
          description: sec.resultDescriptionOverride || undefined,
          sqnsUrl: sec.sqnsUrlOverride || undefined,
          imagePath: sec.resultImagePath ?? null,
        })
      : null

  return {
    prizePayloadJson: JSON.stringify(prizePayload),
    offerRulesJson: JSON.stringify(offerRules),
    resultOverrideJson: resultOverride,
    codePrefix: (sec.codePrefix || 'REME-').trim().toUpperCase(),
    staticCode:
      sec.codeMode === 'STATIC' ? (sec.staticCode || '').trim().toUpperCase() || null : null,
  }
}

export function getExistingSlugs(sqlite: SqliteClient, excludeId?: string): Set<string> {
  const rows = (
    excludeId
      ? sqlite.prepare('SELECT slug FROM campaigns WHERE id != ?').all(excludeId)
      : sqlite.prepare('SELECT slug FROM campaigns').all()
  ) as Array<{ slug: string }>
  return new Set(rows.map((r) => r.slug.toLowerCase()))
}

export function validateCampaignAgainstDb(
  sqlite: SqliteClient,
  campaignId: string,
  payload: CampaignEditorPayload
): PublishReadinessResult {
  const existingSlugs = getExistingSlugs(sqlite, campaignId)
  const existingSectors = sqlite
    .prepare('SELECT id, issued_count FROM campaign_sectors WHERE campaign_id = ?')
    .all(campaignId) as Array<{ id: string; issued_count: number }>
  const existingMap = new Map(existingSectors.map((s) => [s.id, { issuedCount: s.issued_count }]))

  return validateCampaignConfig(payload, {
    existingSlugs,
    existingSectorsById: existingMap,
  })
}

/**
 * Applies a validated CampaignEditorPayload directly to live `campaigns` + `campaign_sectors`
 * inside a synchronous BEGIN IMMEDIATE transaction, resetting alert flags when stock is replenished (INV-3.5).
 */
export function applyCampaignPayloadLive(
  sqlite: SqliteClient,
  params: {
    campaignId: string
    payload: CampaignEditorPayload
    actorUserId: string
    actorRole: string
    clientIp: string
    auditAction: string
    nextStatus?: DbCampaignRow['status']
  }
): { ok: true } | { ok: false; validation: PublishReadinessResult } {
  const { campaignId, payload, actorUserId, actorRole, clientIp, auditAction, nextStatus } = params

  const validation = validateCampaignAgainstDb(sqlite, campaignId, payload)
  // For DRAFT direct save (not publishing), allow saving draft unless hard DB CHECK would fail (TEST-* / stock < issued / deleted issued)
  const isPublishingOrLive = nextStatus === 'ACTIVE' || auditAction === 'CAMPAIGN_UPDATE_LIVE'
  if (isPublishingOrLive && !validation.ready) {
    return { ok: false, validation }
  }
  const hardDraftBlockers = validation.issues.filter((i) =>
    [
      'INVALID_SLUG',
      'RESERVED_SLUG',
      'DUPLICATE_SLUG',
      'INVALID_SCHEDULE_RANGE',
      'FORBIDDEN_TEST_PREFIX',
      'FORBIDDEN_TEST_STATIC',
      'STOCK_BELOW_ISSUED',
      'CANNOT_DELETE_ISSUED_SECTOR',
      'ZERO_WEIGHT_ACTIVE',
    ].includes(i.code)
  )
  if (!isPublishingOrLive && hardDraftBlockers.length > 0) {
    return {
      ok: false,
      validation: { ready: false, issues: hardDraftBlockers, warnings: validation.warnings },
    }
  }

  const nowMs = Date.now()
  const startYmd = parseRuOrIsoDateToYmd(payload.startsAtDate)
  const endYmd = parseRuOrIsoDateToYmd(payload.endsAtDate)
  const startsAtMs = startYmd ? mskDateStartMs(startYmd) : null
  const endsAtMs = endYmd ? mskDateEndInclusiveMs(endYmd) : null

  const tx = sqlite.transaction(() => {
    const existingCampaign = sqlite
      .prepare('SELECT * FROM campaigns WHERE id = ?')
      .get(campaignId) as DbCampaignRow

    const existingSectors = sqlite
      .prepare('SELECT * FROM campaign_sectors WHERE campaign_id = ?')
      .all(campaignId) as DbSectorRow[]
    const existingById = new Map(existingSectors.map((s) => [s.id, s]))

    const resolvedStatus = nextStatus ?? existingCampaign.status
    const publishedAtMs =
      resolvedStatus === 'ACTIVE'
        ? (existingCampaign.published_at_ms ?? nowMs)
        : existingCampaign.published_at_ms

    // Check if any sector now has available stock -> reset campaign exhausted_alerted (INV-3.5)
    let hasAnyEligibleAfter = false

    const keepIds = new Set<string>()
    const upsertUpdate = sqlite.prepare(
      `UPDATE campaign_sectors
       SET display_order = ?, status = ?, short_label = ?, full_title = ?, color_hex = ?, icon_path = ?,
           prize_type = ?, prize_payload_json = ?, offer_rules_json = ?, weight = ?, stock_cap = ?,
           code_mode = ?, code_prefix = ?, static_code = ?, low_stock_threshold = ?,
           low_stock_alerted = ?, depleted_alerted = ?, result_override_json = ?, updated_at_ms = ?
       WHERE id = ? AND campaign_id = ?`
    )
    const insertSector = sqlite.prepare(
      `INSERT INTO campaign_sectors
         (id, campaign_id, display_order, status, short_label, full_title, color_hex, icon_path, prize_type, prize_payload_json, offer_rules_json, weight, stock_cap, issued_count, code_mode, code_prefix, static_code, low_stock_threshold, low_stock_alerted, depleted_alerted, result_override_json, created_at_ms, updated_at_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 0, 0, ?, ?, ?)`
    )

    payload.sectors.forEach((sec, idx) => {
      const dbVals = buildSectorDbValues(sec)
      const safeWeight = Math.max(1, Math.min(9999, Math.trunc(sec.weight || 1)))
      const existing = sec.id ? existingById.get(sec.id) : undefined

      if (existing) {
        keepIds.add(existing.id)
        const remaining =
          sec.stockCap === null ? Number.POSITIVE_INFINITY : sec.stockCap - existing.issued_count
        if (sec.status === 'ACTIVE' && remaining > 0) {
          hasAnyEligibleAfter = true
        }
        // INV-3.5: Replenishing stock strictly above threshold resets alert triggers!
        const nextLowAlerted =
          sec.stockCap === null || remaining > sec.lowStockThreshold
            ? 0
            : existing.low_stock_alerted
        const nextDepletedAlerted =
          sec.stockCap === null || remaining > 0 ? 0 : existing.depleted_alerted

        upsertUpdate.run(
          idx,
          sec.status,
          sec.shortLabel,
          sec.fullTitle,
          sec.colorHex,
          sec.iconPath ?? null,
          sec.prizeType,
          dbVals.prizePayloadJson,
          dbVals.offerRulesJson,
          safeWeight,
          sec.stockCap,
          sec.codeMode,
          dbVals.codePrefix,
          dbVals.staticCode,
          sec.lowStockThreshold,
          nextLowAlerted,
          nextDepletedAlerted,
          dbVals.resultOverrideJson,
          nowMs,
          existing.id,
          campaignId
        )
      } else {
        const newId =
          sec.id && !sec.id.startsWith('sec-new-') ? sec.id : `sec_${randomUUID().slice(0, 12)}`
        keepIds.add(newId)
        if (sec.status === 'ACTIVE') {
          hasAnyEligibleAfter = true
        }
        insertSector.run(
          newId,
          campaignId,
          idx,
          sec.status,
          sec.shortLabel,
          sec.fullTitle,
          sec.colorHex,
          sec.iconPath ?? null,
          sec.prizeType,
          dbVals.prizePayloadJson,
          dbVals.offerRulesJson,
          safeWeight,
          sec.stockCap,
          sec.codeMode,
          dbVals.codePrefix,
          dbVals.staticCode,
          sec.lowStockThreshold,
          dbVals.resultOverrideJson,
          nowMs,
          nowMs
        )
      }
    })

    // Delete removed sectors with issued_count === 0 (those with issued_count > 0 were already blocked above)
    for (const oldSec of existingSectors) {
      if (!keepIds.has(oldSec.id)) {
        if (oldSec.issued_count === 0) {
          sqlite.prepare('DELETE FROM campaign_sectors WHERE id = ?').run(oldSec.id)
        } else {
          sqlite
            .prepare(
              "UPDATE campaign_sectors SET status = 'ARCHIVED', updated_at_ms = ? WHERE id = ?"
            )
            .run(nowMs, oldSec.id)
        }
      }
    }

    const nextExhaustedAlerted = hasAnyEligibleAfter ? 0 : existingCampaign.exhausted_alerted

    sqlite
      .prepare(
        `UPDATE campaigns
         SET slug = ?, name = ?, status = ?, is_guaranteed_prize = ?, starts_at_ms = ?, ends_at_ms = ?,
             show_countdown = ?, exhausted_sector_mode = ?, exhausted_alerted = ?, cooldown_mode = ?, cooldown_days = ?,
             validity_mode = ?, validity_fixed_date = ?, validity_relative_days = ?, redemption_hard_cutoff_date = ?,
             theme_preset = ?, appearance_config_json = ?, form_config_json = ?, legal_config_json = ?, result_config_json = ?,
             pending_draft_json = NULL, published_at_ms = ?, updated_at_ms = ?
         WHERE id = ?`
      )
      .run(
        payload.slug,
        payload.name,
        resolvedStatus,
        payload.isGuaranteedPrize ? 1 : 0,
        startsAtMs,
        endsAtMs,
        payload.showCountdown ? 1 : 0,
        payload.exhaustedSectorMode,
        nextExhaustedAlerted,
        payload.cooldownMode,
        payload.cooldownMode === 'CLINIC_COOLDOWN_DAYS' ? (payload.cooldownDays ?? 30) : null,
        payload.validityMode,
        payload.validityMode === 'FIXED_DATE' ? (payload.validityFixedDate ?? null) : null,
        payload.validityMode === 'RELATIVE_DAYS' ? (payload.validityRelativeDays ?? 14) : null,
        payload.redemptionHardCutoffDate ?? null,
        payload.themePreset,
        JSON.stringify(payload.appearance),
        JSON.stringify(payload.form),
        JSON.stringify(payload.legal),
        JSON.stringify(payload.result),
        publishedAtMs,
        nowMs,
        campaignId
      )

    writeAuditLog(sqlite, {
      category: 'CONFIG',
      action: auditAction,
      actorUserId,
      actorRole,
      entityType: 'campaign',
      entityId: campaignId,
      diff: {
        slug: payload.slug,
        prevStatus: existingCampaign.status,
        nextStatus: resolvedStatus,
        sectorCount: payload.sectors.filter((s) => s.status !== 'ARCHIVED').length,
        isGuaranteedPrize: payload.isGuaranteedPrize,
      },
      ipAddress: clientIp,
      createdAtMs: nowMs,
    })
  })

  tx.immediate()
  return { ok: true }
}
