import type { H3Event } from 'h3'
import { getSqlite } from '../db/client'
import type { DbCampaignRow, DbSectorRow } from './campaign-mapper'
import { throwApiError } from './errors'

/** The link cover and the guest page both read the live version. Never send these rows to a client. */
export function loadPublishedCampaign(event: H3Event) {
  const slug = getRouterParam(event, 'slug')?.trim().toLowerCase()
  if (!slug) {
    throwApiError(event, {
      statusCode: 404,
      code: 'CAMPAIGN_NOT_FOUND',
      message: 'Акция не найдена.',
    })
  }

  const sqlite = getSqlite()
  const campaign = sqlite.prepare('SELECT * FROM campaigns WHERE slug = ?').get(slug) as
    DbCampaignRow | undefined

  if (!campaign || campaign.status === 'DRAFT') {
    throwApiError(event, {
      statusCode: 404,
      code: 'CAMPAIGN_NOT_FOUND',
      message: 'Акция не найдена или ещё не опубликована.',
    })
  }

  const sectors = sqlite
    .prepare('SELECT * FROM campaign_sectors WHERE campaign_id = ? ORDER BY display_order ASC')
    .all(campaign.id) as DbSectorRow[]

  return { sqlite, campaign, sectors }
}
