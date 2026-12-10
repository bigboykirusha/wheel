import {
  formatMskDateYmd,
  mskDateEndInclusiveMs,
  mskDateStartMs,
  parseRuOrIsoDateToYmd,
} from '../../../../shared/domain/msk'
import { getSqlite } from '../../../db/client'
import { safeJsonParse } from '../../../utils/campaign-mapper'
import { requireStaff } from '../../../utils/staff-guard'

/**
 * Simplified Meaningful Analytics (FR-ANL-01, A16):
 * Complete 4-step MSK funnel (wheel_open -> wheel_lead_submit -> wheel_spin -> sqns_booking_click -> redeemed),
 * median widget ready_ms, per-prize distribution, UTM & device breakdown.
 * Zero speculative revenue/liability accounting math.
 */
export default defineEventHandler(async (event) => {
  await requireStaff(event, { roles: ['admin_marketer'] })
  const q = getQuery(event)
  const campaignId =
    typeof q.campaignId === 'string' && q.campaignId !== 'ALL' ? q.campaignId : null
  const period = typeof q.period === 'string' ? q.period : '30d'
  const nowMs = Date.now()

  let fromMs: number | null = null
  let toMs: number | null = null

  const customFrom = parseRuOrIsoDateToYmd(typeof q.from === 'string' ? q.from : undefined)
  const customTo = parseRuOrIsoDateToYmd(typeof q.to === 'string' ? q.to : undefined)

  if (customFrom || customTo) {
    fromMs = customFrom ? mskDateStartMs(customFrom) : null
    toMs = customTo ? mskDateEndInclusiveMs(customTo) : null
  } else if (period === 'today') {
    fromMs = mskDateStartMs(formatMskDateYmd(nowMs))
  } else if (period === '7d') {
    fromMs = nowMs - 7 * 24 * 60 * 60 * 1000
  } else if (period === '30d') {
    fromMs = nowMs - 30 * 24 * 60 * 60 * 1000
  }

  const sqlite = getSqlite()

  // Event funnel counts
  const evWhere = ['1 = 1']
  const evParams: unknown[] = []
  if (campaignId) {
    evWhere.push('campaign_id = ?')
    evParams.push(campaignId)
  }
  if (fromMs !== null) {
    evWhere.push('created_at_ms >= ?')
    evParams.push(fromMs)
  }
  if (toMs !== null) {
    evWhere.push('created_at_ms <= ?')
    evParams.push(toMs)
  }
  const evWhereSql = evWhere.join(' AND ')

  const eventRows = sqlite
    .prepare(
      `SELECT event_type, COUNT(*) AS cnt
       FROM campaign_events
       WHERE ${evWhereSql}
       GROUP BY event_type`
    )
    .all(...evParams) as Array<{ event_type: string; cnt: number }>

  const eventCounts: Record<string, number> = {
    wheel_open: 0,
    wheel_lead_submit: 0,
    wheel_spin: 0,
    sqns_booking_click: 0,
  }
  for (const r of eventRows) {
    eventCounts[r.event_type] = r.cnt
  }

  // Median ready_ms from wheel_open events
  const readyRows = sqlite
    .prepare(
      `SELECT ready_ms FROM campaign_events
       WHERE ${evWhereSql} AND event_type = 'wheel_open' AND ready_ms IS NOT NULL
       ORDER BY ready_ms ASC`
    )
    .all(...evParams) as Array<{ ready_ms: number }>
  const medianReadyMs =
    readyRows.length > 0 ? readyRows[Math.floor(readyRows.length / 2)]!.ready_ms : null

  // Entitlements & leads in period
  const entWhere = ['1 = 1']
  const entParams: unknown[] = []
  if (campaignId) {
    entWhere.push('e.campaign_id = ?')
    entParams.push(campaignId)
  }
  if (fromMs !== null) {
    entWhere.push('e.created_at_ms >= ?')
    entParams.push(fromMs)
  }
  if (toMs !== null) {
    entWhere.push('e.created_at_ms <= ?')
    entParams.push(toMs)
  }
  const entWhereSql = entWhere.join(' AND ')

  const entStats = sqlite
    .prepare(
      `SELECT
         COUNT(*) AS total_issued,
         SUM(CASE WHEN e.status = 'REDEEMED' THEN 1 ELSE 0 END) AS total_redeemed
       FROM entitlements e
       WHERE ${entWhereSql}`
    )
    .get(...entParams) as { total_issued: number; total_redeemed: number | null }

  const issuedCount = entStats.total_issued || 0
  const redeemedCount = entStats.total_redeemed || 0
  const leadSubmitCount = Math.max(eventCounts.wheel_lead_submit || 0, issuedCount)
  const viewsCount = Math.max(eventCounts.wheel_open || 0, leadSubmitCount)
  const spinAnimCount = eventCounts.wheel_spin || 0
  const sqnsClicks = eventCounts.sqns_booking_click || 0

  // UTM & Device breakdown from leads + entitlements
  const leadAttrRows = sqlite
    .prepare(
      `SELECT l.attribution_json, e.status
       FROM leads l
       JOIN entitlements e ON e.lead_id = l.id
       WHERE ${entWhereSql}`
    )
    .all(...entParams) as Array<{ attribution_json: string; status: string }>

  const utmMap = new Map<string, { spins: number; redeemed: number }>()
  const deviceMap = new Map<string, number>()

  for (const row of leadAttrRows) {
    const attr = safeJsonParse<Record<string, string | null>>(row.attribution_json, {})
    const source = (attr.utmSource || 'direct').trim() || 'direct'
    const device = attr.deviceType || 'mobile'

    const u = utmMap.get(source) ?? { spins: 0, redeemed: 0 }
    u.spins += 1
    if (row.status === 'REDEEMED') u.redeemed += 1
    utmMap.set(source, u)

    deviceMap.set(device, (deviceMap.get(device) ?? 0) + 1)
  }

  const totalLeadsInPeriod = Math.max(1, leadAttrRows.length)
  const utmBreakdown = Array.from(utmMap.entries())
    .map(([source, val]) => ({
      source,
      spins: val.spins,
      redeemed: val.redeemed,
      sharePct: Math.round((val.spins / totalLeadsInPeriod) * 100),
      redeemPct: val.spins > 0 ? Math.round((val.redeemed / val.spins) * 100) : 0,
    }))
    .sort((a, b) => b.spins - a.spins || a.source.localeCompare(b.source, 'ru'))

  const deviceLabels: Record<string, string> = {
    mobile: 'Мобильные устройства',
    tablet: 'Планшеты',
    desktop: 'Десктоп',
  }
  const deviceSplit = (['mobile', 'tablet', 'desktop'] as const).map((key) => {
    const count = deviceMap.get(key) ?? 0
    return {
      key,
      label: deviceLabels[key],
      count,
      pct: leadAttrRows.length > 0 ? Math.round((count / leadAttrRows.length) * 100) : 0,
    }
  })

  // Per-prize distribution
  const sectorScopeId =
    campaignId ||
    ((
      sqlite
        .prepare(
          "SELECT id FROM campaigns WHERE is_archived = 0 ORDER BY CASE WHEN status = 'ACTIVE' THEN 0 ELSE 1 END, updated_at_ms DESC LIMIT 1"
        )
        .get() as { id: string } | undefined
    )?.id ??
      null)

  let prizeDistribution: Array<{
    id: string
    colorHex: string
    label: string
    fullTitle: string
    issuedInPeriod: number
    totalIssued: number
    stockCap: number | null
    lowStockThreshold: number
    redeemed: number
    redeemPct: number
    sharePct: number
  }> = []
  let prizeScopeCampaignName = ''

  if (sectorScopeId) {
    const scopeCmp = sqlite
      .prepare('SELECT name FROM campaigns WHERE id = ?')
      .get(sectorScopeId) as { name: string } | undefined
    prizeScopeCampaignName = scopeCmp?.name || ''

    const secRows = sqlite
      .prepare(
        `SELECT s.id, s.short_label, s.full_title, s.color_hex, s.stock_cap, s.issued_count, s.low_stock_threshold
         FROM campaign_sectors s
         WHERE s.campaign_id = ?
         ORDER BY s.display_order ASC`
      )
      .all(sectorScopeId) as Array<{
      id: string
      short_label: string
      full_title: string
      color_hex: string
      stock_cap: number | null
      issued_count: number
      low_stock_threshold: number
    }>

    const secEntWhere = ['e.campaign_id = ?']
    const secEntParams: unknown[] = [sectorScopeId]
    if (fromMs !== null) {
      secEntWhere.push('e.created_at_ms >= ?')
      secEntParams.push(fromMs)
    }
    if (toMs !== null) {
      secEntWhere.push('e.created_at_ms <= ?')
      secEntParams.push(toMs)
    }

    const secCounts = sqlite
      .prepare(
        `SELECT e.sector_id, COUNT(*) AS issued_cnt,
                SUM(CASE WHEN e.status = 'REDEEMED' THEN 1 ELSE 0 END) AS redeemed_cnt
         FROM entitlements e
         WHERE ${secEntWhere.join(' AND ')}
         GROUP BY e.sector_id`
      )
      .all(...secEntParams) as Array<{
      sector_id: string
      issued_cnt: number
      redeemed_cnt: number | null
    }>

    const countBySec = new Map(secCounts.map((r) => [r.sector_id, r]))
    const totalScopeIssued = Math.max(
      1,
      secCounts.reduce((s, r) => s + r.issued_cnt, 0)
    )

    prizeDistribution = secRows.map((sec) => {
      const c = countBySec.get(sec.id)
      const issuedInPeriod = c?.issued_cnt ?? 0
      const redeemed = c?.redeemed_cnt ?? 0
      return {
        id: sec.id,
        colorHex: sec.color_hex,
        label: sec.short_label,
        fullTitle: sec.full_title,
        issuedInPeriod,
        totalIssued: sec.issued_count,
        stockCap: sec.stock_cap,
        lowStockThreshold: sec.low_stock_threshold,
        redeemed,
        redeemPct: issuedInPeriod > 0 ? Math.round((redeemed / issuedInPeriod) * 100) : 0,
        sharePct:
          issuedInPeriod > 0 ? Math.round((issuedInPeriod / totalScopeIssued) * 1000) / 10 : 0,
      }
    })
  }

  return {
    hasData: viewsCount > 0 || issuedCount > 0,
    kpis: {
      views: viewsCount,
      leadSubmits: leadSubmitCount,
      wheelSpins: spinAnimCount,
      sqnsClicks,
      redeemed: redeemedCount,
      spinRatePct: viewsCount > 0 ? Math.round((leadSubmitCount / viewsCount) * 1000) / 10 : 0,
      redeemRatePct: issuedCount > 0 ? Math.round((redeemedCount / issuedCount) * 1000) / 10 : 0,
      medianReadyMs,
    },
    funnel: [
      { id: 'wheel_open', label: 'Открытие страницы акции', count: viewsCount },
      { id: 'wheel_lead_submit', label: 'Заявка и выдача сертификата', count: leadSubmitCount },
      { id: 'wheel_spin', label: 'Запуск анимации колеса', count: spinAnimCount },
      { id: 'sqns_booking_click', label: 'Переход на онлайн-запись SQNS', count: sqnsClicks },
      { id: 'redeemed', label: 'Погашение на ресепшн клиники', count: redeemedCount },
    ],
    utmBreakdown,
    deviceSplit,
    prizeScopeCampaignName,
    prizeDistribution,
  }
})
