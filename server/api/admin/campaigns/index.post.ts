import { randomUUID } from 'node:crypto'
import { CURATED_PRESETS } from '../../../../shared/constants/presets'
import {
  buildDefaultAppearance,
  buildDefaultLegal,
  buildDefaultResult,
  buildStarterSectors,
  createCampaignSchema,
  defaultFormFields,
} from '../../../../shared/schemas/campaign'
import { getSqlite } from '../../../db/client'
import { writeAuditLog } from '../../../utils/audit'
import { getClinicSettingsRow } from '../../../utils/campaign-mapper'
import { getExistingSlugs, loadAdminCampaignDetail } from '../../../utils/campaign-service'
import { parseBodyOrThrow } from '../../../utils/errors'
import { requireStaff } from '../../../utils/staff-guard'

export default defineEventHandler(async (event) => {
  const { user, clientIp } = await requireStaff(event, { roles: ['admin_marketer'] })
  const body = await parseBodyOrThrow(event, createCampaignSchema, 'editor')

  const sqlite = getSqlite()
  const settings = getClinicSettingsRow(sqlite)
  const preset = CURATED_PRESETS.find((p) => p.id === body.presetId) ?? CURATED_PRESETS[0]!
  const nowMs = Date.now()
  const id = `cmp_${randomUUID().slice(0, 12)}`

  const existingSlugs = getExistingSlugs(sqlite)
  let slug = body.slug || `reme-${body.presetId.split('-')[0]}-${randomUUID().slice(0, 4)}`
  while (existingSlugs.has(slug)) {
    slug = `reme-${randomUUID().slice(0, 6)}`
  }

  const name = body.name || `Новая акция — ${preset.name}`
  const appearance = buildDefaultAppearance(body.presetId)
  const form = { fields: defaultFormFields() }
  const legal = buildDefaultLegal()
  const result = buildDefaultResult(settings.default_sqns_booking_url)
  const sectors = buildStarterSectors(body.presetId)

  const tx = sqlite.transaction(() => {
    sqlite
      .prepare(
        `INSERT INTO campaigns
           (id, slug, name, status, is_archived, is_guaranteed_prize, show_countdown, exhausted_sector_mode, exhausted_alerted, cooldown_mode, validity_mode, validity_relative_days, theme_preset, appearance_config_json, form_config_json, legal_config_json, result_config_json, created_by_user_id, created_at_ms, updated_at_ms)
         VALUES (?, ?, ?, 'DRAFT', 0, 1, 1, 'MARK_DEPLETED', 0, 'INDEPENDENT', 'RELATIVE_DAYS', 14, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        slug,
        name,
        body.presetId,
        JSON.stringify(appearance),
        JSON.stringify(form),
        JSON.stringify(legal),
        JSON.stringify(result),
        user.id,
        nowMs,
        nowMs
      )

    const insSector = sqlite.prepare(
      `INSERT INTO campaign_sectors
         (id, campaign_id, display_order, status, short_label, full_title, color_hex, prize_type, prize_payload_json, offer_rules_json, weight, stock_cap, issued_count, code_mode, code_prefix, low_stock_threshold, created_at_ms, updated_at_ms)
       VALUES (?, ?, ?, 'ACTIVE', ?, ?, ?, ?, ?, ?, ?, ?, 0, 'AUTO_GENERATED', 'REME-', ?, ?, ?)`
    )

    sectors.forEach((sec, idx) => {
      const payload = {
        amountRub: sec.prizeType === 'FIXED_DISCOUNT' ? Number(sec.prizeValue) : null,
        percent: sec.prizeType === 'PERCENT_DISCOUNT' ? Number(sec.prizeValue) : null,
        giftName: sec.prizeType === 'FREE_SERVICE_OR_GIFT' ? sec.prizeValue : null,
        shortSublabel: sec.shortSublabel,
        serviceLine: sec.serviceLine,
      }
      const rules = {
        eligibleServicesText: sec.eligibleServices,
        minCheckRub: sec.minCheckRub ?? null,
        stackableWithOtherPromos: false,
        stackableWithLoyaltyBonuses: false,
      }
      insSector.run(
        `sec_${randomUUID().slice(0, 12)}`,
        id,
        idx,
        sec.shortLabel,
        sec.fullTitle,
        sec.colorHex,
        sec.prizeType,
        JSON.stringify(payload),
        JSON.stringify(rules),
        sec.weight,
        sec.stockCap,
        sec.lowStockThreshold,
        nowMs,
        nowMs
      )
    })

    writeAuditLog(sqlite, {
      category: 'CONFIG',
      action: 'CAMPAIGN_CREATE',
      actorUserId: user.id,
      actorRole: user.role,
      entityType: 'campaign',
      entityId: id,
      diff: { slug, presetId: body.presetId },
      ipAddress: clientIp,
      createdAtMs: nowMs,
    })
  })

  tx.immediate()

  setResponseStatus(event, 201)
  return {
    campaign: loadAdminCampaignDetail(sqlite, id),
  }
})
