import { buildPublicCampaignDTO, getClinicSettingsRow } from '../../../utils/campaign-mapper'
import { getAppEnv } from '../../../utils/env'
import { loadPublishedCampaign } from '../../../utils/public-campaign'

export default defineEventHandler((event) => {
  const { sqlite, campaign, sectors } = loadPublishedCampaign(event)
  const settings = getClinicSettingsRow(sqlite)
  const env = getAppEnv()

  // Prevent browser caching stale stock / lifecycle status
  setResponseHeader(event, 'Cache-Control', 'no-store')

  return buildPublicCampaignDTO(campaign, sectors, settings, Date.now(), env.ALTCHA_ENABLED)
})
