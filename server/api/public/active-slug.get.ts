import { getSqlite } from '../../db/client'
import { formatMskDateYmd } from '../../../shared/domain/msk'

export default defineEventHandler((event) => {
  // The answer changes when a campaign is published, paused or runs out of stock.
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const sqlite = getSqlite()
  const nowMs = Date.now()
  const row = sqlite
    .prepare(
      `SELECT slug FROM campaigns
       WHERE status = 'ACTIVE'
         AND is_archived = 0
         AND (starts_at_ms IS NULL OR starts_at_ms <= @nowMs)
         AND (ends_at_ms IS NULL OR ends_at_ms >= @nowMs)
         AND CASE WHEN validity_mode = 'FIXED_DATE' THEN validity_fixed_date >= @today
                  ELSE redemption_hard_cutoff_date IS NULL OR redemption_hard_cutoff_date >= @today END
         AND EXISTS (
           SELECT 1 FROM campaign_sectors WHERE campaign_id = campaigns.id
             AND status = 'ACTIVE' AND weight > 0 AND (stock_cap IS NULL OR issued_count < stock_cap)
         )
       ORDER BY published_at_ms DESC, updated_at_ms DESC
       LIMIT 1`
    )
    .get({ nowMs, today: formatMskDateYmd(nowMs) }) as { slug: string } | undefined

  return {
    activeCampaign: row ?? null,
  }
})
