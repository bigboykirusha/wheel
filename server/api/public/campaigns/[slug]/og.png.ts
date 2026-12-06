import { getSqlite } from '../../../../db/client'
import {
  parseCampaignConfigs,
  type DbCampaignRow,
  type DbSectorRow,
} from '../../../../utils/campaign-mapper'
import { throwApiError } from '../../../../utils/errors'
import { renderCampaignOgPng } from '../../../../utils/og-image'
import { resolveVisibleWheelSectors } from '../../../../../shared/domain/wheel'

export default defineEventHandler(async (event) => {
  const method = event.method.toUpperCase()
  if (method !== 'GET' && method !== 'HEAD') {
    throwApiError(event, {
      statusCode: 405,
      code: 'METHOD_NOT_ALLOWED',
      message: 'Метод не поддерживается.',
    })
  }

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
      message: 'Акция не найдена.',
    })
  }

  const sectorRows = sqlite
    .prepare('SELECT * FROM campaign_sectors WHERE campaign_id = ? ORDER BY display_order ASC')
    .all(campaign.id) as DbSectorRow[]

  const { presetId, appearance } = parseCampaignConfigs(campaign)
  const visibleSectors = resolveVisibleWheelSectors(
    sectorRows
      .filter((s) => s.status === 'ACTIVE')
      .map((s) => ({
        id: s.id,
        shortLabel: s.short_label,
        colorHex: s.color_hex,
        weight: s.weight,
        stockCap: s.stock_cap,
        issuedCount: s.issued_count,
        status: s.status,
      })),
    campaign.exhausted_sector_mode
  )

  const png = await renderCampaignOgPng({
    presetId,
    rimStyle: appearance.rimStyle,
    textMode: appearance.textMode,
    headline: appearance.headline,
    subtitle: appearance.subtitle,
    ctaLabel: appearance.ctaLabel,
    isGuaranteedPrize: Boolean(campaign.is_guaranteed_prize),
    ogImagePath: appearance.ogImagePath ?? null,
    sectors: visibleSectors,
  })

  setResponseHeader(event, 'Content-Type', 'image/png')
  setResponseHeader(event, 'Content-Length', png.length)
  setResponseHeader(event, 'X-Content-Type-Options', 'nosniff')
  setResponseHeader(event, 'Cache-Control', 'public, max-age=300')

  if (method === 'HEAD') return null
  return png
})
