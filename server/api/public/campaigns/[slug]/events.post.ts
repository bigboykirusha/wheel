import { publicEventRequestSchema } from '../../../../../shared/schemas/public'
import { getSqlite } from '../../../../db/client'
import { parseBodyOrThrow, throwApiError } from '../../../../utils/errors'

/**
 * Records non-PII client funnel events (wheel_open, wheel_spin, sqns_booking_click).
 * wheel_lead_submit is recorded exclusively server-side inside the atomic spin transaction (A16).
 */
export default defineEventHandler(async (event) => {
  const slug = getRouterParam(event, 'slug')?.trim().toLowerCase()
  if (!slug) {
    throwApiError(event, {
      statusCode: 404,
      code: 'CAMPAIGN_NOT_FOUND',
      message: 'Акция не найдена.',
    })
  }

  const body = await parseBodyOrThrow(event, publicEventRequestSchema)
  const sqlite = getSqlite()
  const campaign = sqlite
    .prepare("SELECT id FROM campaigns WHERE slug = ? AND status != 'DRAFT'")
    .get(slug) as { id: string } | undefined

  if (!campaign) {
    setResponseStatus(event, 204)
    return null
  }

  sqlite
    .prepare(
      `INSERT INTO campaign_events
         (campaign_id, event_type, session_hash, device_type, utm_source, utm_campaign, ready_ms, created_at_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      campaign.id,
      body.eventType,
      body.sessionHash ?? null,
      body.deviceType ?? null,
      body.utmSource ?? null,
      body.utmCampaign ?? null,
      body.readyMs ?? null,
      Date.now()
    )

  setResponseStatus(event, 204)
  return null
})
