import { getSqlite } from '../../../db/client'
import {
  buildPublicCampaignDTO,
  getClinicSettingsRow,
  type DbCampaignRow,
  type DbSectorRow,
} from '../../../utils/campaign-mapper'
import { getAppEnv } from '../../../utils/env'
import { throwApiError } from '../../../utils/errors'

export default defineEventHandler((event) => {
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

  const settings = getClinicSettingsRow(sqlite)
  const env = getAppEnv()

  // Prevent browser caching stale stock / lifecycle status
  setResponseHeader(event, 'Cache-Control', 'no-store')

  return buildPublicCampaignDTO(campaign, sectors, settings, Date.now(), env.ALTCHA_ENABLED)
})
