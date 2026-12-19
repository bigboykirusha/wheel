import { MARKETING_CONSENT } from '../../shared/constants/domain'
import { getEffectiveEntitlementStatus } from '../../shared/domain/entitlement-state'
import type { SqliteClient } from '../db/client'
import { writeAuditLog } from './audit'
import { safeJsonParse } from './campaign-mapper'
import { sha256Hex } from './crypto'

export type ReminderConsentResult =
  { ok: true; remindersEnabled: boolean } | { ok: false; reason: 'REVOKED' | 'NOT_AVAILABLE' }

/**
 * Turns certificate reminders (the separate advertising consent, 38-FZ Art. 18) on or off for the
 * winner who holds the recovery cookie (A3). Asked on the certificate after the win, never on the form.
 * Turning on needs a live certificate and stores the current consent text; turning off always works.
 */
export function setReminderConsent(
  sqlite: SqliteClient,
  input: {
    slug: string
    entitlementId: string
    recoverySecret: string
    enabled: boolean
    nowMs?: number
  }
): ReminderConsentResult {
  return sqlite
    .transaction((): ReminderConsentResult => {
      const nowMs = input.nowMs ?? Date.now()
      const row = sqlite
        .prepare(
          `SELECT e.id AS entitlement_id, e.status, e.expires_at_ms, e.recovery_expires_at_ms,
              l.id AS lead_id, l.erased_at_ms, l.marketing_consent, l.consent_snapshot_json
       FROM entitlements e
       JOIN campaigns c ON c.id = e.campaign_id
       JOIN leads l ON l.id = e.lead_id
       WHERE c.slug = ? AND e.id = ? AND e.recovery_token_hash = ? AND l.canonical_phone IS NOT NULL
         AND coalesce(json_extract(e.terms_snapshot_json,'$.giftChannel'),'phone') = 'phone'`
        )
        .get(input.slug, input.entitlementId, sha256Hex(input.recoverySecret)) as
        | {
            entitlement_id: string
            status: 'ISSUED' | 'REDEEMED' | 'VOIDED'
            expires_at_ms: number
            recovery_expires_at_ms: number | null
            lead_id: string
            erased_at_ms: number | null
            marketing_consent: number
            consent_snapshot_json: string | null
          }
        | undefined

      if (
        !row ||
        row.status === 'VOIDED' ||
        row.erased_at_ms !== null ||
        row.recovery_expires_at_ms === null ||
        nowMs >= row.recovery_expires_at_ms
      ) {
        return { ok: false, reason: 'REVOKED' }
      }
      if (
        input.enabled &&
        getEffectiveEntitlementStatus(row.status, row.expires_at_ms, nowMs) !== 'ISSUED'
      ) {
        return { ok: false, reason: 'NOT_AVAILABLE' }
      }

      const snapshot = safeJsonParse<Record<string, unknown>>(row.consent_snapshot_json, {})
      const changed =
        Boolean(row.marketing_consent) !== input.enabled ||
        (input.enabled && snapshot.marketingConsentText !== MARKETING_CONSENT)
      const nextSnapshot = input.enabled
        ? {
            ...snapshot,
            marketingAccepted: true,
            marketingConsentText: MARKETING_CONSENT,
            marketingConsentAtMs: nowMs,
            marketingConsentSource: 'certificate',
            // Older certificates can opt in to a newer prompt. The issuance bundle stays frozen.
            marketingEdition: sha256Hex(MARKETING_CONSENT),
            marketingChannel: 'phone',
            marketingPurpose: 'gift_reminder',
          }
        : { ...snapshot, marketingAccepted: false, marketingWithdrawnAtMs: nowMs }

      if (changed) {
        sqlite
          .prepare('UPDATE leads SET marketing_consent = ?, consent_snapshot_json = ? WHERE id = ?')
          .run(input.enabled ? 1 : 0, JSON.stringify(nextSnapshot), row.lead_id)
        writeAuditLog(sqlite, {
          category: 'ENTITLEMENT',
          action: input.enabled ? 'MARKETING_CONSENT_GIVEN' : 'MARKETING_CONSENT_WITHDRAWN',
          entityType: 'lead',
          entityId: row.lead_id,
          diff: { entitlementId: row.entitlement_id, source: 'certificate' },
          createdAtMs: nowMs,
        })
      }
      return { ok: true, remindersEnabled: input.enabled }
    })
    .immediate()
}
