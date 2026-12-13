import type { SqliteClient } from '../db/client'
import { parseCampaignConfigs, type DbCampaignRow } from './campaign-mapper'
import { sha256Hex } from './crypto'
const fields = {
  open: 'started_ms',
  input: 'input_ms',
  error: 'error_ms',
  spin: 'spin_ms',
  respin: 'respin_ms',
  shown: 'shown_ms',
  click: 'clicked_ms',
} as const
export const journeyHash = (campaign: DbCampaignRow, key: string) =>
  sha256Hex([campaign.id, campaign.offer_revision, key].join(':'))

export function markJourney(
  db: SqliteClient,
  c: DbCampaignRow,
  key: string,
  now: number,
  event: keyof typeof fields,
  leadId?: string,
  options?: { untracked?: boolean; errorKind?: string }
) {
  const id = journeyHash(c, key)
  if (event === 'open' || event === 'spin' || event === 'respin') {
    const mode = parseCampaignConfigs(c).appearance.pageLayout
    db.prepare(
      'INSERT OR IGNORE INTO journeys(id,campaign_id,mode,started_ms,untracked) VALUES(?,?,?,?,?)'
    ).run(id, c.id, mode, now, options?.untracked ? 1 : 0)
  }
  if (event === 'open') return
  const field = fields[event]
  const issuedOnly = event === 'shown' || event === 'click' ? 'AND issued_ms IS NOT NULL' : ''
  db.prepare(`UPDATE journeys SET ${field}=coalesce(${field},?) WHERE id=? ${issuedOnly}`).run(
    now,
    id
  )
  if (event === 'error' && options?.errorKind)
    db.prepare('UPDATE journeys SET error_kind=coalesce(error_kind,?) WHERE id=?').run(
      options.errorKind,
      id
    )
  if (leadId)
    db.prepare('UPDATE journeys SET issued_ms=?,lead_id=? WHERE id=? AND lead_id IS NULL').run(
      now,
      leadId,
      id
    )
}

export function recordRejection(
  db: SqliteClient,
  slug: string,
  key: string | undefined,
  code: string
) {
  if (!key) return
  const c = db.prepare('SELECT id,offer_revision FROM campaigns WHERE slug=?').get(slug) as
    DbCampaignRow | undefined
  if (!c) return
  const category =
    code === 'ALREADY_PARTICIPATED'
      ? 'cooldown'
      : [
            'HOLD_EXPIRED',
            'OFFER_CHANGED',
            'BUSY',
            'CAMPAIGN_EXHAUSTED',
            'CAMPAIGN_PAUSED',
            'CAMPAIGN_ENDED',
            'CAMPAIGN_NOT_STARTED',
          ].includes(code)
        ? 'availability'
        : code === 'VALIDATION_ERROR' || code === 'PHONE_REQUIRED'
          ? 'validation'
          : 'other'
  db.prepare(
    'UPDATE journeys SET rejection=coalesce(rejection,?) WHERE id=? AND issued_ms IS NULL'
  ).run(category, journeyHash(c, key))
}
