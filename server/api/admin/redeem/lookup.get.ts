import { getEffectiveEntitlementStatus } from '../../../../shared/domain/entitlement-state'
import { formatMskDateTimeRu } from '../../../../shared/domain/msk'
import { extractLookupPhoneDigits, formatPhoneDisplay } from '../../../../shared/domain/phone'
import { parseRedeemQuery } from '../../../../shared/domain/redeem-lookup'
import { getSqlite } from '../../../db/client'
import {
  safeJsonParse,
  type DbEntitlementRow,
  type FrozenTermsSnapshot,
} from '../../../utils/campaign-mapper'
import { requireStaff } from '../../../utils/staff-guard'

interface LookupJoinedRow {
  entitlement_id: string
  lead_id: string
  lead_opaque_id: string
  campaign_id: string
  campaign_name: string
  campaign_slug: string
  customer_name: string | null
  canonical_phone: string | null
  follow_up_note: string | null
  code: string
  code_mode: 'AUTO_GENERATED' | 'STATIC'
  status: DbEntitlementRow['status']
  expires_at_ms: number
  terms_snapshot_json: string
  redeemed_at_ms: number | null
  redeemed_by_name: string | null
  redemption_note: string | null
  void_reason: string | null
  created_at_ms: number
}

function mapLookupRow(row: LookupJoinedRow, nowMs: number) {
  const snap = safeJsonParse<Partial<FrozenTermsSnapshot>>(row.terms_snapshot_json, {})
  const effectiveStatus = getEffectiveEntitlementStatus(row.status, row.expires_at_ms, nowMs)
  return {
    entitlementId: row.entitlement_id,
    leadOpaqueId: row.lead_opaque_id,
    campaignId: row.campaign_id,
    campaignName: row.campaign_name,
    campaignSlug: row.campaign_slug,
    customerName: row.customer_name || 'Без имени',
    canonicalPhone: row.canonical_phone || '',
    phoneFormatted: row.canonical_phone ? formatPhoneDisplay(row.canonical_phone) : '—',
    prizeNominal: snap.shortLabel || 'Подарок',
    prizeTitle: snap.fullTitle || 'Подарочный сертификат',
    eligibleServices: snap.eligibleServices || 'Процедуры клиники Re’Me',
    minCheckRub: snap.minCheckRub ?? null,
    minAge: snap.minAge ?? 18,
    singleUse: snap.singleUse ?? true,
    nonStackable: snap.nonStackable ?? true,
    transferability: snap.transferability ?? 'PHONE_BOUND',
    code: row.code,
    codeMode: row.code_mode,
    status: effectiveStatus,
    expiresAtMs: row.expires_at_ms,
    expiresAtMsk: formatMskDateTimeRu(row.expires_at_ms),
    originalExpiresAtMsk: snap.originalExpiresAtMsk || formatMskDateTimeRu(row.expires_at_ms),
    redeemedAtMsk: row.redeemed_at_ms ? formatMskDateTimeRu(row.redeemed_at_ms) : null,
    redeemedBy: row.redeemed_by_name || null,
    redemptionNote: row.redemption_note || null,
    voidReason: row.void_reason || null,
    staffNote: row.follow_up_note || '',
  }
}

export default defineEventHandler(async (event) => {
  await requireStaff(event, { roles: ['admin_marketer', 'reception'] })
  const query = getQuery(event)
  const rawQ = typeof query.q === 'string' ? query.q.trim() : ''
  const rawPhone = typeof query.phone === 'string' ? query.phone.trim() : ''

  if (!rawQ) {
    return {
      query: '',
      testCodeRejected: false,
      requirePhoneForStaticCode: false,
      matches: [],
    }
  }

  const parsed = parseRedeemQuery(rawQ)
  const upper = parsed.code
  // INV-10.3: Hard-reject TEST-* codes at /admin/redeem
  if (upper.startsWith('TEST-') || upper === 'TEST') {
    return {
      query: rawQ,
      testCodeRejected: true,
      requirePhoneForStaticCode: false,
      matches: [],
    }
  }

  const sqlite = getSqlite()
  const nowMs = Date.now()

  const baseSelect = `
    SELECT
      e.id AS entitlement_id,
      e.lead_id,
      l.opaque_id AS lead_opaque_id,
      e.campaign_id,
      c.name AS campaign_name,
      c.slug AS campaign_slug,
      l.display_name AS customer_name,
      l.canonical_phone,
      l.follow_up_note,
      e.code,
      e.code_mode,
      e.status,
      e.expires_at_ms,
      e.terms_snapshot_json,
      e.redeemed_at_ms,
      u.name AS redeemed_by_name,
      e.redemption_note,
      e.void_reason,
      e.created_at_ms
    FROM entitlements e
    JOIN leads l ON l.id = e.lead_id
    JOIN campaigns c ON c.id = e.campaign_id
    LEFT JOIN user u ON u.id = e.redeemed_by_user_id
  `

  let rows: LookupJoinedRow[]

  // 1. Opaque QR lookup token (v1:ent_<opaque_lookup_token> or raw token)
  if (upper.startsWith('V1:ENT_')) {
    const token = rawQ.slice(7).trim()
    rows = sqlite
      .prepare(`${baseSelect} WHERE e.opaque_lookup_token = ? OR l.opaque_id = ? LIMIT 20`)
      .all(token, token) as LookupJoinedRow[]
  } else {
    // 2. Exact code match first (handles both AUTO_GENERATED and shared STATIC without LIMIT 50 truncation)
    const hasExactStatic = sqlite
      .prepare(
        `SELECT 1 AS found FROM entitlements WHERE UPPER(code) = ? AND code_mode = 'STATIC' LIMIT 1`
      )
      .get(upper) as { found: number } | undefined

    if (hasExactStatic) {
      // INV-3.4 / FR-RED-02: Shared STATIC code requires phone disambiguation in SQL!
      const phoneDigits = extractLookupPhoneDigits(rawPhone)
      if (phoneDigits.length < 4) {
        return {
          query: rawQ,
          testCodeRejected: false,
          requirePhoneForStaticCode: true,
          matches: [],
        }
      }
      const staticFiltered = sqlite
        .prepare(
          `${baseSelect}
           WHERE UPPER(e.code) = ?
             AND e.code_mode = 'STATIC'
             AND REPLACE(COALESCE(l.canonical_phone, ''), '+', '') LIKE ?
           ORDER BY e.expires_at_ms ASC
           LIMIT 30`
        )
        .all(upper, `%${phoneDigits}`) as LookupJoinedRow[]

      return {
        query: rawQ,
        testCodeRejected: false,
        requirePhoneForStaticCode: true,
        matches: staticFiltered
          .map((r) => mapLookupRow(r, nowMs))
          .sort((a, b) => {
            if (a.status === 'ISSUED' && b.status !== 'ISSUED') return -1
            if (a.status !== 'ISSUED' && b.status === 'ISSUED') return 1
            return a.expiresAtMs - b.expiresAtMs
          }),
      }
    }

    const exactAutoRows = sqlite
      .prepare(`${baseSelect} WHERE UPPER(e.code) = ? AND e.code_mode = 'AUTO_GENERATED' LIMIT 20`)
      .all(upper) as LookupJoinedRow[]

    if (exactAutoRows.length > 0) {
      rows = exactAutoRows
    } else {
      // 3. Phone digits or partial AUTO_GENERATED code or opaque_lookup_token search.
      // Shared STATIC codes are NEVER matched by partial code text without phone disambiguation (INV-3.4).
      // A partial query needs 4+ code characters or phone digits, and digits match the end of
      // the number only: reception finds one guest, never browses the base (no /admin/leads access).
      if (parsed.phoneSuffix) {
        rows = sqlite
          .prepare(
            `${baseSelect}
             WHERE REPLACE(COALESCE(l.canonical_phone, ''), '+', '') LIKE ?
                OR (? <> '' AND e.code_mode = 'AUTO_GENERATED' AND UPPER(e.code) LIKE ?)
                OR e.opaque_lookup_token = ?
             ORDER BY e.expires_at_ms ASC
             LIMIT 20`
          )
          .all(
            `%${parsed.phoneSuffix}`,
            parsed.codeCore,
            `%${parsed.codeCore}%`,
            rawQ
          ) as LookupJoinedRow[]
      } else {
        rows = sqlite
          .prepare(
            `${baseSelect}
             WHERE (? <> '' AND e.code_mode = 'AUTO_GENERATED' AND UPPER(e.code) LIKE ?)
                OR e.opaque_lookup_token = ?
                OR l.opaque_id = ?
             ORDER BY e.expires_at_ms ASC
             LIMIT 20`
          )
          .all(parsed.codeCore, `%${parsed.codeCore}%`, rawQ, rawQ) as LookupJoinedRow[]

        if (rows.length === 0 && parsed.codeCore) {
          const partialStatic = sqlite
            .prepare(
              `SELECT 1 AS found FROM entitlements WHERE code_mode = 'STATIC' AND UPPER(code) LIKE ? LIMIT 1`
            )
            .get(`%${upper}%`) as { found: number } | undefined
          if (partialStatic) {
            return {
              query: rawQ,
              testCodeRejected: false,
              requirePhoneForStaticCode: true,
              matches: [],
            }
          }
        }
      }
    }
  }

  // Sort active ISSUED vouchers nearest-expiry first, historical below (FR-RED-02, AT-14)
  const matches = rows
    .map((r) => mapLookupRow(r, nowMs))
    .sort((a, b) => {
      if (a.status === 'ISSUED' && b.status !== 'ISSUED') return -1
      if (a.status !== 'ISSUED' && b.status === 'ISSUED') return 1
      if (a.status === 'ISSUED') return a.expiresAtMs - b.expiresAtMs
      return b.expiresAtMs - a.expiresAtMs
    })

  return {
    query: rawQ,
    testCodeRejected: false,
    requirePhoneForStaticCode: false,
    matches,
  }
})
