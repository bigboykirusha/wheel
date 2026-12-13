import { randomUUID } from 'node:crypto'
import { markJourney } from '../../../../utils/journeys'
import type { DbCampaignRow } from '../../../../utils/campaign-mapper'
import { publicEventRequestSchema } from '../../../../../shared/schemas/public'
import { getSqlite } from '../../../../db/client'
import { getClientIp } from '../../../../utils/client-ip'
import { parseBodyOrThrow, throwApiError } from '../../../../utils/errors'
import { checkPublicEventRateLimit } from '../../../../utils/rate-limit'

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

  // Over the limit the event is dropped quietly: the visitor's page must never notice.
  if (!checkPublicEventRateLimit(getClientIp(event))) {
    setResponseStatus(event, 204)
    return null
  }

  const sqlite = getSqlite()
  const campaign = sqlite
    .prepare("SELECT * FROM campaigns WHERE slug = ? AND status != 'DRAFT'")
    .get(slug) as DbCampaignRow | undefined

  if (!campaign) {
    setResponseStatus(event, 204)
    return null
  }

  const now = Date.now()
  const canOpen =
    campaign.status === 'ACTIVE' &&
    (campaign.ends_at_ms === null || now <= campaign.ends_at_ms) &&
    (campaign.starts_at_ms === null || now >= campaign.starts_at_ms) &&
    (body.revision === undefined || campaign.offer_revision === body.revision)
  if (
    body.eventType === 'wheel_open' &&
    (!canOpen ||
      !sqlite
        .prepare(
          "SELECT 1 FROM campaign_sectors WHERE campaign_id=? AND status='ACTIVE' AND weight>0 AND (stock_cap IS NULL OR issued_count<stock_cap) LIMIT 1"
        )
        .get(campaign.id))
  ) {
    setResponseStatus(event, 204)
    return null
  }
  if (body.journey || body.eventType === 'wheel_open') {
    const steps = {
      wheel_open: 'open',
      form_start: 'input',
      form_error: 'error',
      certificate_shown: 'shown',
      sqns_booking_click: 'click',
    } as const
    if (body.eventType !== 'wheel_spin')
      markJourney(
        sqlite,
        campaign,
        body.journey ?? randomUUID(),
        now,
        steps[body.eventType],
        undefined,
        { untracked: !body.journey || body.untracked, errorKind: body.errorKind }
      )
  }
  if (['form_start', 'form_error', 'certificate_shown'].includes(body.eventType)) {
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
      null,
      body.deviceType ?? null,
      null,
      null,
      body.readyMs ?? null,
      Date.now()
    )

  setResponseStatus(event, 204)
  return null
})
