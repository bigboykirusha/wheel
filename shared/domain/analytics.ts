export interface JourneyCohort {
  mode: 'form_first' | 'spin_first'
  entries: number
  inputs: number
  errors: number
  rejected: number
  spins: number
  respins: number
  issued: number
  shown: number
  clicks: number
  contacted: number
  bookings: number
  visits: number
  mature: number
  visits30: number
  redeemed: number
  unresolved: number
  withdrawn: number
}

export const VISIT_WINDOW_MS = 30 * 86_400_000

export interface AnalyticsResponse {
  window: { fromMs: number | null; toMs: number | null; asOfMs: number }
  cohorts: JourneyCohort[]
  untrackedEntries: number
  hasData: boolean
  kpis: {
    cohortIssued: number
    cohortRedeemed: number
    bookings: number
    visits: number
    views: number
    issued: number
    wheelSpins: number
    sqnsClicks: number
    redeemed: number
  }
  outcomes: { active: number; expired: number; voided: number }
  utmBreakdown: Array<{
    source: string
    spins: number
    redeemed: number
    sharePct: number
    redeemPct: number
  }>
  deviceSplit: Array<{
    key: 'mobile' | 'tablet' | 'desktop' | 'unknown'
    label: string
    count: number
    pct: number
  }>
  prizeScopeCampaignName: string
  prizeDistribution: Array<{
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
  }>
}
