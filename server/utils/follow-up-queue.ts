import { MARKETING_CONSENT, type FollowUpStatus } from '../../shared/constants/domain'
import {
  appendFollowUpNote,
  expiringWindowEndMs,
  FOLLOW_UP_CLOSED_STATUSES,
  FOLLOW_UP_OUTCOME_LABELS,
  followUpStatusAfter,
  mskDaysUntil,
} from '../../shared/domain/follow-up'
import { formatMskDateLongRu, formatMskDateTimeRu } from '../../shared/domain/msk'
import type { FollowUpOutcome } from '../../shared/schemas/admin'
import type { SqliteClient } from '../db/client'
import { writeAuditLog } from './audit'
import { safeJsonParse, type FrozenTermsSnapshot } from './campaign-mapper'

/**
 * A reminder call is advertising (38-FZ Art. 18). A lead may be called only if it gave the
 * separate advertising consent under the current text, which names phone calls; consents given
 * under an older text (personal offers, no channels named) do not count.
 */
const CURRENT_MARKETING_TEXT = MARKETING_CONSENT

const CLOSED = FOLLOW_UP_CLOSED_STATUSES.map((s) => `'${s}'`).join(', ')

/** Live certificate burning within the window; the lead is not erased, booked, won or lost. */
const IN_QUEUE = `
  e.status = 'ISSUED'
  AND e.expires_at_ms >= @now AND e.expires_at_ms <= @windowEnd
  AND l.erased_at_ms IS NULL AND coalesce(l.next_contact_ms,0)<=@now AND l.contact_attempts<3
  AND l.follow_up_status NOT IN (${CLOSED})`

const CALLABLE = `
  l.marketing_consent = 1
  AND l.canonical_phone IS NOT NULL
  AND json_extract(l.consent_snapshot_json, '$.marketingConsentText') = @consentText`

interface ExpiringRow {
  lead_opaque_id: string
  campaign_name: string
  customer_name: string | null
  canonical_phone: string
  follow_up_status: FollowUpStatus
  follow_up_note: string | null
  expires_at_ms: number
  terms_snapshot_json: string
}

interface ExpiringFollowUpItem {
  leadOpaqueId: string
  campaignName: string
  customerName: string
  phoneSuffix: string
  prizeNominal: string
  prizeTitle: string
  expiresAtMs: number
  expiresAtLabel: string
  daysLeft: number
  followUpStatus: FollowUpStatus
  lastNote: string
}

export interface ExpiringFollowUps {
  /** Leads reception may call, nearest expiry first. */
  items: ExpiringFollowUpItem[]
  /** Leads in the window without a usable advertising consent: counted, never listed. */
  withoutConsent: number
}

function queueParams(nowMs: number) {
  return { now: nowMs, windowEnd: expiringWindowEndMs(nowMs), consentText: CURRENT_MARKETING_TEXT }
}

/** Sizes of the queue for the badge: no personal data is read. */
export function countExpiringFollowUps(sqlite: SqliteClient, nowMs: number = Date.now()) {
  const row = sqlite
    .prepare(
      `SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN ${CALLABLE} THEN 1 ELSE 0 END), 0) AS callable
         FROM entitlements e JOIN leads l ON l.id = e.lead_id
        WHERE ${IN_QUEUE}`
    )
    .get(queueParams(nowMs)) as { total: number; callable: number }
  return { callable: row.callable, withoutConsent: row.total - row.callable }
}

export function listExpiringFollowUps(
  sqlite: SqliteClient,
  nowMs: number = Date.now()
): ExpiringFollowUps {
  const rows = sqlite
    .prepare(
      `SELECT l.opaque_id AS lead_opaque_id, c.name AS campaign_name,
              l.display_name AS customer_name, l.canonical_phone,
              l.follow_up_status, l.follow_up_note,
              e.expires_at_ms, e.terms_snapshot_json
         FROM entitlements e
         JOIN leads l ON l.id = e.lead_id
         JOIN campaigns c ON c.id = e.campaign_id
        WHERE ${IN_QUEUE} AND ${CALLABLE}
        ORDER BY e.expires_at_ms ASC
        LIMIT 200`
    )
    .all(queueParams(nowMs)) as ExpiringRow[]

  const items = rows.map((row) => {
    const snap = safeJsonParse<Partial<FrozenTermsSnapshot>>(row.terms_snapshot_json, {})
    return {
      leadOpaqueId: row.lead_opaque_id,
      campaignName: row.campaign_name,
      customerName: row.customer_name || 'Без имени',
      phoneSuffix: row.canonical_phone.slice(-4),
      prizeNominal: snap.shortLabel || 'Подарок',
      prizeTitle: snap.fullTitle || 'Подарочный сертификат',
      expiresAtMs: row.expires_at_ms,
      expiresAtLabel: formatMskDateLongRu(row.expires_at_ms),
      daysLeft: mskDaysUntil(row.expires_at_ms, nowMs),
      followUpStatus: row.follow_up_status,
      lastNote: (row.follow_up_note || '').split('\n')[0] || '',
    }
  })
  return { items, withoutConsent: countExpiringFollowUps(sqlite, nowMs).withoutConsent }
}

/** Recheck the live consent, expiry and next eligible time for each action.
 * The list is a snapshot and must never contain a reusable call link. */
export function getCallableLead(sqlite: SqliteClient, opaqueId: string, nowMs = Date.now()) {
  return sqlite
    .prepare(
      `SELECT l.id, l.canonical_phone,l.follow_up_status,l.follow_up_note
       FROM leads l JOIN entitlements e ON e.lead_id=l.id
      WHERE l.opaque_id=@opaqueId AND ${IN_QUEUE} AND ${CALLABLE}`
    )
    .get({ ...queueParams(nowMs), opaqueId }) as
    | {
        id: string
        canonical_phone: string
        follow_up_status: FollowUpStatus
        follow_up_note: string | null
      }
    | undefined
}

export type RecordOutcomeResult =
  | {
      ok: true
      leadId: string
      prevStatus: FollowUpStatus
      nextStatus: FollowUpStatus
      line: string
    }
  | { ok: false; reason: 'NOT_IN_QUEUE' }

/**
 * Records one call outcome, only for a lead that is in the callable queue right now: reception
 * cannot change the stage of any other lead through this path. INV-9.2: no outcome, LOST
 * included, ever voids the certificate.
 */
export function recordFollowUpOutcome(
  sqlite: SqliteClient,
  opaqueId: string,
  outcome: FollowUpOutcome,
  comment: string,
  actor: { id: string; role: string; clientIp?: string },
  atMs?: number
): RecordOutcomeResult {
  return sqlite
    .transaction((): RecordOutcomeResult => {
      const nowMs = atMs ?? Date.now()
      const lead = getCallableLead(sqlite, opaqueId, nowMs)
      if (!lead) return { ok: false, reason: 'NOT_IN_QUEUE' }

      const nextStatus = followUpStatusAfter(outcome, lead.follow_up_status)
      const line = [formatMskDateTimeRu(nowMs), FOLLOW_UP_OUTCOME_LABELS[outcome], comment.trim()]
        .filter(Boolean)
        .join(' · ')
      const nextContact = ['NO_ANSWER', 'CONTACTED'].includes(outcome) ? nowMs + 86400000 : null
      sqlite
        .prepare(
          'INSERT INTO follow_up_calls(lead_id,actor_id,outcome,called_ms,next_contact_ms) VALUES(?,?,?,?,?)'
        )
        .run(lead.id, actor.id, outcome, nowMs, nextContact)
      sqlite
        .prepare(
          'UPDATE leads SET contact_attempts=contact_attempts+1,next_contact_ms=?,follow_up_status = ?, follow_up_note = ? WHERE id = ?'
        )
        .run(nextContact, nextStatus, appendFollowUpNote(lead.follow_up_note, line), lead.id)
      if (outcome !== 'NO_ANSWER')
        sqlite
          .prepare('UPDATE journeys SET contacted_ms=coalesce(contacted_ms,?) WHERE lead_id=?')
          .run(nowMs, lead.id)
      if (outcome === 'BOOKED')
        sqlite
          .prepare('UPDATE journeys SET booked_ms=coalesce(booked_ms,?) WHERE lead_id=?')
          .run(nowMs, lead.id)
      writeAuditLog(sqlite, {
        category: 'ACCESS',
        action: 'LEAD_FOLLOWUP_OUTCOME',
        actorUserId: actor.id,
        actorRole: actor.role,
        entityType: 'lead',
        entityId: lead.id,
        diff: {
          outcome,
          prevFollowUpStatus: lead.follow_up_status,
          nextFollowUpStatus: nextStatus,
        },
        ipAddress: actor.clientIp,
        createdAtMs: nowMs,
      })
      return { ok: true, leadId: lead.id, prevStatus: lead.follow_up_status, nextStatus, line }
    })
    .immediate()
}
