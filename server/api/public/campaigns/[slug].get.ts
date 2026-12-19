import { enabledBots } from '../../../../shared/domain/gift-delivery'
import { giftBot } from '../../../utils/gift-bot-config'
import { buildPublicCampaignDTO, getClinicSettingsRow } from '../../../utils/campaign-mapper'
import { getAppEnv } from '../../../utils/env'
import { loadPublishedCampaign } from '../../../utils/public-campaign'
import { layoutVariant } from '../../../utils/layout-comparison'

export default defineEventHandler((event) => {
  const { sqlite, campaign, sectors } = loadPublishedCampaign(event)
  const settings = getClinicSettingsRow(sqlite)
  const env = getAppEnv()

  // Prevent browser caching stale stock / lifecycle status
  setResponseHeader(event, 'Cache-Control', 'no-store')

  const dto = buildPublicCampaignDTO(campaign, sectors, settings, Date.now(), env.ALTCHA_ENABLED)
  const method = dto.appearance.giftMethod
  if (method === 'choice')
    dto.appearance.availableBots = enabledBots(method).filter((channel) => giftBot(channel))
  if (
    (method === 'telegram' || method === 'max') &&
    !giftBot(method) &&
    dto.publicState === 'wheel'
  )
    dto.publicState = 'paused'
  if (dto.appearance.compareLayouts && dto.publicState === 'wheel') {
    dto.appearance.pageLayout = layoutVariant(event, campaign.slug, true)!
  }
  return dto
})
