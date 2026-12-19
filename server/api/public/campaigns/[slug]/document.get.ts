import { z } from 'zod'
import { loadPublishedCampaign } from '../../../../utils/public-campaign'
import { parseCampaignConfigs } from '../../../../utils/campaign-mapper'
import { throwApiError } from '../../../../utils/errors'

const documentQuery = z.object({
  kind: z.enum(['pdn', 'rules']),
  revision: z.coerce.number().int().positive(),
})

/** Serve only the requested public text, and only for the revision the guest is reading. */
export default defineEventHandler((event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const query = documentQuery.safeParse(getQuery(event))
  if (!query.success) {
    throwApiError(event, {
      statusCode: 400,
      code: 'INVALID_DOCUMENT',
      message: 'Проверьте ссылку на документ.',
    })
  }
  const { campaign } = loadPublishedCampaign(event)
  if (campaign.offer_revision !== query.data.revision) {
    throwApiError(event, {
      statusCode: 409,
      code: 'OFFER_CHANGED',
      message: 'Условия акции изменились. Обновите страницу.',
    })
  }
  const { valid, legal } = parseCampaignConfigs(campaign)
  const text = query.data.kind === 'pdn' ? legal.pdnDocument : legal.rulesUrl && legal.rulesDocument
  if (!valid || !text)
    throwApiError(event, {
      statusCode: 404,
      code: 'DOCUMENT_NOT_FOUND',
      message: 'Откройте документ на сайте клиники.',
    })
  return { text }
})
