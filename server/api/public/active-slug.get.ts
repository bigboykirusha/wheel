import { getSqlite } from '../../db/client'

export default defineEventHandler(() => {
  const sqlite = getSqlite()
  const nowMs = Date.now()
  const row = sqlite
    .prepare(
      `SELECT slug, name FROM campaigns
       WHERE status = 'ACTIVE'
         AND is_archived = 0
         AND (starts_at_ms IS NULL OR starts_at_ms <= ?)
         AND (ends_at_ms IS NULL OR ends_at_ms >= ?)
       ORDER BY published_at_ms DESC, updated_at_ms DESC
       LIMIT 1`
    )
    .get(nowMs, nowMs) as { slug: string; name: string } | undefined

  return {
    activeCampaign: row ?? null,
  }
})
