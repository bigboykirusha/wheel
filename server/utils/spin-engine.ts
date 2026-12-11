import { randomInt, randomUUID } from 'node:crypto'
import type { SqliteClient } from '../db/client'
import { MARKETING_CONSENT, PDN_CONSENT } from '../../shared/constants/domain'
import { computeEntitlementExpiryMs, formatMskDateTimeRu } from '../../shared/domain/msk'
import { buildSqnsBookingUrl } from '../../shared/domain/sqns'
import type { EntitlementViewDTO } from '../../shared/schemas/public'
import { writeAuditLog } from './audit'
import {
  buildEntitlementViewDTO,
  getClinicSettingsRow,
  parseCampaignConfigs,
  parseSectorConfigs,
  type DbCampaignRow,
  type DbEntitlementRow,
  type DbSectorRow,
  type FrozenTermsSnapshot,
} from './campaign-mapper'
import {
  generateOpaqueToken,
  generateSafeLandingRatio,
  generateUnambiguousCode,
  sha256Hex,
} from './crypto'
import {
  enqueueTelegramDeliveries,
  formatExhaustedTelegramText,
  formatLeadWonTelegramText,
  formatLowStockTelegramText,
  getConfiguredTelegramChatIds,
} from './telegram-outbox'

const IDEMPOTENCY_WINDOW_MS = 15 * 60 * 1000 // 15 min active retry replay window
const MAX_RECOVERY_TTL_MS = 30 * 24 * 60 * 60 * 1000 // 30 days bounded recovery TTL (A3)

export interface SpinEngineInput {
  campaignSlug: string
  idempotencyKey: string
  canonicalPhone: string
  displayName?: string
  email?: string
  customFields?: Record<string, string>
  pdnConsent: true
  marketingConsent: boolean
  attribution?: {
    utmSource?: string
    utmMedium?: string
    utmCampaign?: string
    utmContent?: string
    utmTerm?: string
    yclid?: string
    rbClickid?: string
    ymUid?: string
    entryUrl?: string
    referrer?: string
    deviceType?: 'mobile' | 'tablet' | 'desktop'
  }
  clientIp: string
  userAgent: string
}

export type SpinEngineResult =
  | {
      ok: true
      replayed: boolean
      winningSectorId: string
      landingOffsetRatio: number
      recoverySecret: string | null
      recoveryMaxAgeSec: number
      entitlement: EntitlementViewDTO
      leadOpaqueId: string
    }
  | {
      ok: false
      statusCode: number
      code:
        | 'CAMPAIGN_NOT_FOUND'
        | 'CAMPAIGN_PAUSED'
        | 'CAMPAIGN_NOT_STARTED'
        | 'CAMPAIGN_ENDED'
        | 'CAMPAIGN_EXHAUSTED'
        | 'ALREADY_PARTICIPATED'
        | 'ENTITLEMENT_REVOKED'
      message: string
    }

/**
 * Authoritative synchronous BEGIN IMMEDIATE SQLite spin commit engine.
 * Guarantees:
 * - A2: Re-reads idempotency_key_hash FIRST inside BEGIN IMMEDIATE
 * - INV-8.3: Re-validates campaign ACTIVE + MSK window (0 PDn saved on reject)
 * - A1: Atomic within-campaign + cross-campaign CLINIC_COOLDOWN_DAYS phone dedup
 * - INV-1.1 / INV-1.3: Server CSPRNG crypto.randomInt draw + landingOffsetRatio in [0.15, 0.85]
 * - INV-3.1 / INV-3.2 / A11: Atomic stock decrement + unique >=8-char unambiguous code retry
 * - INV-3.5 / A9: Deduplicated LOW_STOCK / DEPLETED / EXHAUSTED Telegram alerts
 * - INV-8.1: Frozen terms_snapshot_json & consent_snapshot_json
 * - A3: Bounded revocable recovery token hash (never stored plaintext)
 * - A16: Server-side wheel_lead_submit funnel event
 * - INV-9.5 / A4: PII-free append-only audit_logs(ENTITLEMENT / ISSUED)
 */
export function executeAtomicSpin(
  sqlite: SqliteClient,
  input: SpinEngineInput,
  opts?: { nowMs?: number; appOrigin?: string }
): SpinEngineResult {
  const nowMs = opts?.nowMs ?? Date.now()
  const appOrigin = opts?.appOrigin ?? 'http://localhost:3000'
  const idempHash = sha256Hex(input.idempotencyKey)

  const tx = sqlite.transaction((): SpinEngineResult => {
    const campaign = sqlite
      .prepare('SELECT * FROM campaigns WHERE slug = ?')
      .get(input.campaignSlug) as DbCampaignRow | undefined

    if (!campaign || campaign.status === 'DRAFT') {
      return {
        ok: false,
        statusCode: 404,
        code: 'CAMPAIGN_NOT_FOUND',
        message: 'Акция не найдена.',
      }
    }

    // 1. A2 / INV-5.1: Re-read idempotency_key_hash FIRST inside BEGIN IMMEDIATE
    const existingEntitlement = sqlite
      .prepare(
        `SELECT e.*, l.opaque_id AS lead_opaque_id, l.erased_at_ms AS lead_erased_at_ms,
                l.marketing_consent AS lead_marketing_consent
         FROM entitlements e
         JOIN leads l ON l.id = e.lead_id
         WHERE e.campaign_id = ? AND e.idempotency_key_hash = ?`
      )
      .get(campaign.id, idempHash) as
      | (DbEntitlementRow & {
          idempotency_expires_at_ms: number
          recovery_expires_at_ms: number | null
          lead_opaque_id: string
          lead_erased_at_ms: number | null
        })
      | undefined

    if (existingEntitlement) {
      if (
        existingEntitlement.status === 'VOIDED' ||
        existingEntitlement.lead_erased_at_ms !== null
      ) {
        return {
          ok: false,
          statusCode: 410,
          code: 'ENTITLEMENT_REVOKED',
          message: 'Сертификат аннулирован и больше недоступен.',
        }
      }

      // Enforce bounded 15-minute idempotency retry window (A2, A3, INV-5.2).
      // Past window, never replay promo code — return standard zero-disclosure 409.
      if (nowMs > existingEntitlement.idempotency_expires_at_ms) {
        return {
          ok: false,
          statusCode: 409,
          code: 'ALREADY_PARTICIPATED',
          message:
            'Вы уже участвовали в этой акции. Если вы потеряли промокод, просто назовите ваш номер телефона администратору Re’Me Clinic.',
        }
      }

      // Refresh recovery token safely within the 15-minute idempotency retry window
      const refreshedSecret = generateOpaqueToken(32)
      const recoveryExpiresAtMs = Math.min(
        existingEntitlement.expires_at_ms,
        nowMs + MAX_RECOVERY_TTL_MS
      )
      sqlite
        .prepare(
          `UPDATE entitlements SET recovery_token_hash = ?, recovery_expires_at_ms = ? WHERE id = ?`
        )
        .run(sha256Hex(refreshedSecret), recoveryExpiresAtMs, existingEntitlement.id)
      const recoveryMaxAgeSec = Math.max(60, Math.floor((recoveryExpiresAtMs - nowMs) / 1000))

      return {
        ok: true,
        replayed: true,
        winningSectorId: existingEntitlement.sector_id,
        landingOffsetRatio: generateSafeLandingRatio(),
        recoverySecret: refreshedSecret,
        recoveryMaxAgeSec,
        entitlement: buildEntitlementViewDTO(existingEntitlement, nowMs),
        leadOpaqueId: existingEntitlement.lead_opaque_id,
      }
    }

    // 2. INV-8.3: Re-validate campaign status & MSK schedule window BEFORE any PDn persistence
    if (campaign.status === 'PAUSED') {
      return {
        ok: false,
        statusCode: 409,
        code: 'CAMPAIGN_PAUSED',
        message: 'Акция временно на паузе. Попробуйте чуть позже.',
      }
    }
    if (campaign.status === 'ENDED') {
      return {
        ok: false,
        statusCode: 409,
        code: 'CAMPAIGN_ENDED',
        message: 'Акция уже завершена. Выдача сертификатов остановлена.',
      }
    }
    if (campaign.starts_at_ms !== null && nowMs < campaign.starts_at_ms) {
      return {
        ok: false,
        statusCode: 409,
        code: 'CAMPAIGN_NOT_STARTED',
        message: 'Акция ещё не началась.',
      }
    }
    if (campaign.ends_at_ms !== null && nowMs > campaign.ends_at_ms) {
      return {
        ok: false,
        statusCode: 409,
        code: 'CAMPAIGN_ENDED',
        message: 'Срок проведения акции завершился (по московскому времени).',
      }
    }

    // 3. A1 / INV-4.2 / INV-4.3: Atomic within-campaign + cross-campaign phone dedup
    const sameCampaignLead = sqlite
      .prepare('SELECT id FROM leads WHERE campaign_id = ? AND canonical_phone = ?')
      .get(campaign.id, input.canonicalPhone)
    if (sameCampaignLead) {
      return {
        ok: false,
        statusCode: 409,
        code: 'ALREADY_PARTICIPATED',
        message:
          'Этот номер уже участвовал в акции. Просто назовите ваш номер телефона администратору Re’Me Clinic — подарок уже закреплён за вами.',
      }
    }

    if (campaign.cooldown_mode === 'CLINIC_COOLDOWN_DAYS' && campaign.cooldown_days) {
      const cutoffMs = nowMs - campaign.cooldown_days * 24 * 60 * 60 * 1000
      const recentClinicLead = sqlite
        .prepare('SELECT id FROM leads WHERE canonical_phone = ? AND created_at_ms >= ?')
        .get(input.canonicalPhone, cutoffMs)
      if (recentClinicLead) {
        return {
          ok: false,
          statusCode: 409,
          code: 'ALREADY_PARTICIPATED',
          message:
            'Этот номер уже участвовал в акции клиники в течение периода ограничения. Назовите номер администратору Re’Me Clinic для проверки подарка.',
        }
      }
    }

    // 4. Eligible sector set E & CSPRNG draw (INV-1.1, INV-2.3, INV-2.4, A9)
    const eligibleSectors = sqlite
      .prepare(
        `SELECT * FROM campaign_sectors
         WHERE campaign_id = ? AND status = 'ACTIVE' AND weight >= 1
           AND (stock_cap IS NULL OR issued_count < stock_cap)
         ORDER BY display_order ASC`
      )
      .all(campaign.id) as DbSectorRow[]

    const tgConfig = getConfiguredTelegramChatIds(sqlite)

    if (eligibleSectors.length === 0) {
      // A9: Deduplicated EXHAUSTED alert
      if (!campaign.exhausted_alerted) {
        sqlite
          .prepare('UPDATE campaigns SET exhausted_alerted = 1, updated_at_ms = ? WHERE id = ?')
          .run(nowMs, campaign.id)
        if (tgConfig.enabled && tgConfig.chatIds.length > 0) {
          enqueueTelegramDeliveries(sqlite, {
            eventType: 'EXHAUSTED',
            chatIds: tgConfig.chatIds,
            campaignId: campaign.id,
            payloadText: formatExhaustedTelegramText({
              campaignName: campaign.name,
              campaignId: campaign.id,
              appOrigin,
            }),
            nowMs,
          })
        }
      }
      return {
        ok: false,
        statusCode: 409,
        code: 'CAMPAIGN_EXHAUSTED',
        message: 'Призовой фонд акции исчерпан.',
      }
    }

    const totalWeight = eligibleSectors.reduce((sum, s) => sum + s.weight, 0)
    let draw = randomInt(0, totalWeight)
    let chosen = eligibleSectors[eligibleSectors.length - 1]!
    for (const sec of eligibleSectors) {
      draw -= sec.weight
      if (draw < 0) {
        chosen = sec
        break
      }
    }

    // 5. Atomic stock decrement (INV-3.1, INV-3.2)
    const updateRes = sqlite
      .prepare(
        `UPDATE campaign_sectors
         SET issued_count = issued_count + 1, updated_at_ms = ?
         WHERE id = ? AND (stock_cap IS NULL OR issued_count < stock_cap)`
      )
      .run(nowMs, chosen.id)

    if (updateRes.changes !== 1) {
      throw new Error('Unexpected inventory contention inside BEGIN IMMEDIATE')
    }

    const newIssuedCount = chosen.issued_count + 1

    // 6. Deduplicated LOW_STOCK & DEPLETED alerts (INV-3.5, A9)
    if (chosen.stock_cap !== null) {
      const remaining = chosen.stock_cap - newIssuedCount
      if (remaining === 0 && !chosen.depleted_alerted) {
        sqlite
          .prepare(
            'UPDATE campaign_sectors SET depleted_alerted = 1, low_stock_alerted = 1 WHERE id = ?'
          )
          .run(chosen.id)
        if (tgConfig.enabled && tgConfig.chatIds.length > 0) {
          enqueueTelegramDeliveries(sqlite, {
            eventType: 'LOW_STOCK',
            chatIds: tgConfig.chatIds,
            campaignId: campaign.id,
            payloadText: formatLowStockTelegramText({
              campaignName: campaign.name,
              sectorLabel: chosen.short_label,
              remaining: 0,
              stockCap: chosen.stock_cap,
              campaignId: campaign.id,
              appOrigin,
            }),
            nowMs,
          })
        }
      } else if (
        remaining > 0 &&
        remaining <= chosen.low_stock_threshold &&
        !chosen.low_stock_alerted
      ) {
        sqlite
          .prepare('UPDATE campaign_sectors SET low_stock_alerted = 1 WHERE id = ?')
          .run(chosen.id)
        if (tgConfig.enabled && tgConfig.chatIds.length > 0) {
          enqueueTelegramDeliveries(sqlite, {
            eventType: 'LOW_STOCK',
            chatIds: tgConfig.chatIds,
            campaignId: campaign.id,
            payloadText: formatLowStockTelegramText({
              campaignName: campaign.name,
              sectorLabel: chosen.short_label,
              remaining,
              stockCap: chosen.stock_cap,
              campaignId: campaign.id,
              appOrigin,
            }),
            nowMs,
          })
        }
      }
    }

    // 7. Compute frozen snapshots & inclusive MSK expiry (INV-7.2, INV-8.1)
    const { legal, result } = parseCampaignConfigs(campaign)
    const {
      payload: sectorPayload,
      rules: sectorRules,
      override: sectorOverride,
    } = parseSectorConfigs(chosen)
    const settings = getClinicSettingsRow(sqlite)

    const expiresAtMs = computeEntitlementExpiryMs({
      validityMode: campaign.validity_mode,
      validityFixedDate: campaign.validity_fixed_date,
      validityRelativeDays: campaign.validity_relative_days,
      redemptionHardCutoffDate: campaign.redemption_hard_cutoff_date,
      winEpochMs: nowMs,
    })

    const pdnConsentText = Object.values(PDN_CONSENT).join('')
    const marketingConsentText = Object.values(MARKETING_CONSENT).join('')
    const policyBundleText = JSON.stringify({
      pdnConsentText,
      marketingConsentText,
      pdnConsentUrl: legal.pdnConsentUrl,
      privacyPolicyUrl: legal.privacyPolicyUrl,
      advertisingConsentUrl: legal.advertisingConsentUrl,
      rulesUrl: legal.rulesUrl || '',
      medicalDisclaimerText: legal.medicalDisclaimerText,
      organizerLegalLine: legal.organizerLegalLine,
      minAge: legal.minAge,
      nonStackable: legal.nonStackable,
      transferability: legal.transferability,
    })
    const policySha256 = sha256Hex(policyBundleText)

    const sqnsBookingUrl = buildSqnsBookingUrl(
      sectorOverride.sqnsUrl || result.sqnsBookingUrl || settings.default_sqns_booking_url,
      campaign.slug
    )

    const termsSnapshot: FrozenTermsSnapshot = {
      sectorId: chosen.id,
      shortLabel: chosen.short_label,
      serviceLine: sectorPayload.serviceLine || chosen.full_title,
      fullTitle: chosen.full_title,
      prizeType: chosen.prize_type,
      eligibleServices: sectorRules.eligibleServicesText || 'Процедуры клиники Re’Me',
      minCheckRub: sectorRules.minCheckRub ?? null,
      minAge: sectorRules.minAge ?? legal.minAge,
      singleUse: legal.singleUse,
      nonStackable: legal.nonStackable,
      stackableWithLoyalty: legal.stackableWithLoyalty,
      transferability: sectorRules.transferability ?? legal.transferability,
      resultHeadline: sectorOverride.headline || result.resultHeadline,
      resultDescription: sectorOverride.description || result.resultDescription,
      resultImagePath: sectorOverride.imagePath ?? null,
      bookingLabel: sectorOverride.bookingLabel || undefined,
      sqnsBookingUrl,
      medicalDisclaimerText: legal.medicalDisclaimerText,
      rulesUrl: legal.rulesUrl || '',
      rulesSha256: policySha256,
      originalExpiresAtMs: expiresAtMs,
      originalExpiresAtMsk: formatMskDateTimeRu(expiresAtMs),
    }

    const consentSnapshot = {
      pdnAccepted: true,
      marketingAccepted: Boolean(input.marketingConsent),
      pdnConsentText,
      marketingConsentText,
      pdnConsentUrl: legal.pdnConsentUrl,
      privacyPolicyUrl: legal.privacyPolicyUrl,
      advertisingConsentUrl: legal.advertisingConsentUrl,
      policySha256,
      submittedAtMs: nowMs,
      capturedAtMsk: formatMskDateTimeRu(nowMs),
      clientIp: input.clientIp,
      userAgent: input.userAgent.slice(0, 400),
    }

    const attribution = {
      utmSource: input.attribution?.utmSource || null,
      utmMedium: input.attribution?.utmMedium || null,
      utmCampaign: input.attribution?.utmCampaign || null,
      utmContent: input.attribution?.utmContent || null,
      utmTerm: input.attribution?.utmTerm || null,
      yclid: input.attribution?.yclid || null,
      rbClickid: input.attribution?.rbClickid || null,
      ymUid: input.attribution?.ymUid || null,
      entryUrl: input.attribution?.entryUrl || null,
      referrer: input.attribution?.referrer || null,
      deviceType: input.attribution?.deviceType || 'mobile',
    }

    // 8. Persist Lead
    const leadId = randomUUID()
    const leadOpaqueId = `ld_${generateOpaqueToken(16)}`
    const customFieldsClean =
      input.customFields && Object.keys(input.customFields).length > 0
        ? JSON.stringify(input.customFields)
        : null

    sqlite
      .prepare(
        `INSERT INTO leads
           (id, opaque_id, campaign_id, canonical_phone, display_name, email, custom_fields_json, follow_up_status, attribution_json, consent_snapshot_json, marketing_consent, created_at_ms)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'NEW', ?, ?, ?, ?)`
      )
      .run(
        leadId,
        leadOpaqueId,
        campaign.id,
        input.canonicalPhone,
        input.displayName?.trim() || null,
        input.email?.trim() || null,
        customFieldsClean,
        JSON.stringify(attribution),
        JSON.stringify(consentSnapshot),
        input.marketingConsent ? 1 : 0,
        nowMs
      )

    // 9. Persist Entitlement with unambiguous code uniqueness retry (A11, INV-3.2)
    const entitlementId = randomUUID()
    const opaqueLookupToken = generateOpaqueToken(18)
    const recoverySecret = generateOpaqueToken(32)
    const recoveryTokenHash = sha256Hex(recoverySecret)
    const recoveryExpiresAtMs = Math.min(expiresAtMs, nowMs + MAX_RECOVERY_TTL_MS)

    const insertEntitlementStmt = sqlite.prepare(
      `INSERT INTO entitlements
         (id, lead_id, campaign_id, sector_id, idempotency_key_hash, idempotency_expires_at_ms, recovery_token_hash, recovery_expires_at_ms, opaque_lookup_token, code, code_mode, status, expires_at_ms, terms_snapshot_json, created_at_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ISSUED', ?, ?, ?)`
    )

    let issuedCode = ''
    if (chosen.code_mode === 'STATIC') {
      issuedCode = (chosen.static_code || '').trim().toUpperCase()
      if (!issuedCode || issuedCode.startsWith('TEST')) {
        throw new Error('Invalid static code configuration')
      }
      insertEntitlementStmt.run(
        entitlementId,
        leadId,
        campaign.id,
        chosen.id,
        idempHash,
        nowMs + IDEMPOTENCY_WINDOW_MS,
        recoveryTokenHash,
        recoveryExpiresAtMs,
        opaqueLookupToken,
        issuedCode,
        'STATIC',
        expiresAtMs,
        JSON.stringify(termsSnapshot),
        nowMs
      )
    } else {
      let inserted = false
      for (let attempt = 0; attempt < 10; attempt++) {
        issuedCode = generateUnambiguousCode(chosen.code_prefix)
        try {
          insertEntitlementStmt.run(
            entitlementId,
            leadId,
            campaign.id,
            chosen.id,
            idempHash,
            nowMs + IDEMPOTENCY_WINDOW_MS,
            recoveryTokenHash,
            recoveryExpiresAtMs,
            opaqueLookupToken,
            issuedCode,
            'AUTO_GENERATED',
            expiresAtMs,
            JSON.stringify(termsSnapshot),
            nowMs
          )
          inserted = true
          break
        } catch (err: unknown) {
          const sqliteCode = (err as { code?: string })?.code
          if (sqliteCode === 'SQLITE_CONSTRAINT_UNIQUE') {
            continue
          }
          throw err
        }
      }
      if (!inserted) {
        throw new Error('Exhausted unique code generation attempts')
      }
    }

    // 10. Server-side wheel_lead_submit funnel event (A16)
    sqlite
      .prepare(
        `INSERT INTO campaign_events
           (campaign_id, event_type, session_hash, device_type, utm_source, utm_campaign, created_at_ms)
         VALUES (?, 'wheel_lead_submit', ?, ?, ?, ?, ?)`
      )
      .run(
        campaign.id,
        idempHash.slice(0, 24),
        attribution.deviceType,
        attribution.utmSource,
        attribution.utmCampaign,
        nowMs
      )

    // 11. Transactional Telegram Outbox (PII-free by default per A6 / DEC-08)
    if (tgConfig.enabled && tgConfig.chatIds.length > 0) {
      enqueueTelegramDeliveries(sqlite, {
        eventType: 'LEAD_WON',
        chatIds: tgConfig.chatIds,
        leadId,
        campaignId: campaign.id,
        payloadText: formatLeadWonTelegramText({
          campaignName: campaign.name,
          prizeTitle: chosen.full_title,
          shortLabel: chosen.short_label,
          issuedAtMs: nowMs,
          leadOpaqueId,
          appOrigin,
          includePii: tgConfig.includePii,
          includeUtm: tgConfig.includeUtm,
          displayName: input.displayName,
          canonicalPhone: input.canonicalPhone,
          utmSource: attribution.utmSource,
          utmCampaign: attribution.utmCampaign,
        }),
        nowMs,
      })
    }

    // 12. Append-only AuditLog (IDs only — zero raw patient PII per A4 / INV-9.5)
    writeAuditLog(sqlite, {
      category: 'ENTITLEMENT',
      action: 'ISSUED',
      entityType: 'entitlement',
      entityId: entitlementId,
      diff: {
        campaignId: campaign.id,
        sectorId: chosen.id,
        codeMode: chosen.code_mode,
      },
      createdAtMs: nowMs,
    })

    const createdRow: DbEntitlementRow = {
      id: entitlementId,
      lead_id: leadId,
      campaign_id: campaign.id,
      sector_id: chosen.id,
      opaque_lookup_token: opaqueLookupToken,
      code: issuedCode,
      code_mode: chosen.code_mode,
      status: 'ISSUED',
      expires_at_ms: expiresAtMs,
      terms_snapshot_json: JSON.stringify(termsSnapshot),
      redeemed_at_ms: null,
      redeemed_by_user_id: null,
      redemption_note: null,
      voided_at_ms: null,
      voided_by_user_id: null,
      void_reason: null,
      created_at_ms: nowMs,
      lead_marketing_consent: input.marketingConsent ? 1 : 0,
    }

    return {
      ok: true,
      replayed: false,
      winningSectorId: chosen.id,
      landingOffsetRatio: generateSafeLandingRatio(),
      recoverySecret,
      recoveryMaxAgeSec: Math.max(60, Math.floor((recoveryExpiresAtMs - nowMs) / 1000)),
      entitlement: buildEntitlementViewDTO(createdRow, nowMs),
      leadOpaqueId,
    }
  })

  try {
    return tx.immediate()
  } catch (err: unknown) {
    const sqliteCode = (err as { code?: string })?.code
    if (sqliteCode === 'SQLITE_CONSTRAINT_UNIQUE') {
      return {
        ok: false,
        statusCode: 409,
        code: 'ALREADY_PARTICIPATED',
        message:
          'Этот номер уже участвовал в акции. Просто назовите ваш номер телефона администратору Re’Me Clinic — подарок уже закреплён за вами.',
      }
    }
    throw err
  }
}

export function buildRecoveryCookieName(slug: string): string {
  const safeSlug = slug.replace(/[^a-z0-9_-]/gi, '').slice(0, 48)
  return `reme_rec_${safeSlug}`
}

export function buildRecoveryHintCookieName(slug: string): string {
  const safeSlug = slug.replace(/[^a-z0-9_-]/gi, '').slice(0, 48)
  return `reme_rec_hint_${safeSlug}`
}
