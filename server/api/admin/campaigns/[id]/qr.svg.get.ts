import QRCode from 'qrcode'
import { resolveEffectivePublicOrigin } from '../../../../../shared/domain/hosts'
import { getSqlite } from '../../../../db/client'
import { getAppEnv } from '../../../../utils/env'
import { throwApiError } from '../../../../utils/errors'
import { requireStaff } from '../../../../utils/staff-guard'

export default defineEventHandler(async (event) => {
  await requireStaff(event, { roles: ['admin_marketer'] })
  const id = getRouterParam(event, 'id')
  const query = getQuery(event)
  const utmSource = typeof query.utm_source === 'string' ? query.utm_source.trim().slice(0, 64) : ''

  const row = getSqlite().prepare('SELECT slug FROM campaigns WHERE id = ?').get(id) as
    { slug: string } | undefined

  if (!row) {
    throwApiError(event, {
      statusCode: 404,
      code: 'CAMPAIGN_NOT_FOUND',
      message: 'Кампания не найдена.',
    })
  }

  const env = getAppEnv()
  const base = resolveEffectivePublicOrigin({
    publicOrigin: env.PUBLIC_APP_ORIGIN,
    hostHeader: getRequestHeader(event, 'host'),
    nodeEnv: env.NODE_ENV,
  }).replace(/\/$/, '')
  const url = utmSource
    ? `${base}/c/${row.slug}?utm_source=${encodeURIComponent(utmSource)}`
    : `${base}/c/${row.slug}`

  const svg = await QRCode.toString(url, {
    type: 'svg',
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 512,
    color: { dark: '#18181B', light: '#FFFFFF' },
  })

  setResponseHeader(event, 'Content-Type', 'image/svg+xml; charset=utf-8')
  setResponseHeader(
    event,
    'Content-Disposition',
    `attachment; filename="reme-wheel-${row.slug}.svg"`
  )
  return svg
})
