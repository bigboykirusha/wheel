import { parseCampaignConfigs, publicWheel } from '../../../../utils/campaign-mapper'
import { loadPublishedCampaign } from '../../../../utils/public-campaign'
import { throwApiError } from '../../../../utils/errors'
import { renderCampaignOgPng } from '../../../../utils/og-image'

export default defineEventHandler(async (event) => {
  const method = event.method.toUpperCase()
  if (method !== 'GET' && method !== 'HEAD') {
    throwApiError(event, {
      statusCode: 405,
      code: 'METHOD_NOT_ALLOWED',
      message: 'Метод не поддерживается.',
    })
  }

  const { campaign, sectors } = loadPublishedCampaign(event)
  const { presetId, appearance } = parseCampaignConfigs(campaign)
  const { publicSectors } = publicWheel(campaign, sectors)
  const png = await renderCampaignOgPng({
    presetId,
    appearance,
    isGuaranteedPrize: Boolean(campaign.is_guaranteed_prize),
    sectors: publicSectors,
  })

  setResponseHeader(event, 'Content-Type', 'image/png')
  setResponseHeader(event, 'Content-Length', png.length)
  setResponseHeader(event, 'X-Content-Type-Options', 'nosniff')
  setResponseHeader(event, 'Cache-Control', 'public, max-age=300')

  if (method === 'HEAD') return null
  return png
})
