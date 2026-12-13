import type { SqliteClient } from '../db/client'
import { eraseLeadsPiiAtomic } from './entitlement-service'
import { getClinicSettingsRow } from './campaign-mapper'

/** Keep the write lock bounded. Large backlogs are picked up by subsequent runs. */
export function runRetentionBatch(db: SqliteClient, now = Date.now()) {
  return db
    .transaction(() => {
      const cutoff = now - getClinicSettingsRow(db).data_retention_days * 86_400_000
      db.prepare('DELETE FROM spin_holds WHERE expires_ms<=?').run(now)
      db.prepare(
        'DELETE FROM journeys WHERE id IN (SELECT id FROM journeys WHERE started_ms<? AND lead_id IS NULL LIMIT 1000)'
      ).run(cutoff)
      db.prepare(
        'DELETE FROM campaign_events WHERE id IN (SELECT id FROM campaign_events WHERE created_at_ms<? LIMIT 1000)'
      ).run(cutoff)
      const leadIds = db
        .prepare(
          'SELECT id FROM leads WHERE erased_at_ms IS NULL AND created_at_ms<? ORDER BY created_at_ms LIMIT 100'
        )
        .pluck()
        .all(cutoff) as string[]
      return eraseLeadsPiiAtomic(db, {
        leadIds,
        actorRole: 'system',
        actorUserId: null,
        nowMs: now,
      })
    })
    .immediate()
}
