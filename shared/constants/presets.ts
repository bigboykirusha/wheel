import type {
  CampaignStatus,
  EntitlementEffectiveStatus as EntitlementStatus,
  PrizeType,
} from './domain'
import type { WheelSectorDisplay } from '../domain/wheel'

export type { CampaignStatus, EntitlementStatus, PrizeType }

export const PRESET_IDS = [
  'brandbook-olive',
  'warm-travertine',
  'mineral-fig',
  'botanical-sage',
  'warm-terracotta',
  'new-year-fir',
  'anime-sakura',
] as const
export type PresetId = (typeof PRESET_IDS)[number]

export const WHEEL_RIM_STYLES = ['architectural', 'sculpted', 'medallion'] as const
export type WheelRimStyle = (typeof WHEEL_RIM_STYLES)[number]

export type PublicScreenState =
  | 'wheel'
  | 'result'
  | 'loading'
  | 'prestart'
  | 'paused'
  | 'ended'
  | 'exhausted'
  | 'already-participated'
  | 'maintenance'

export interface CuratedPreset {
  id: PresetId
  name: string
  subtitle: string
  tone: 'light' | 'dark'
  accentColor: string
  swatches: [string, string, string]
  rimStyle: WheelRimStyle
  pointerPosition: 'top' | 'right'
  wedgePalette: string[]
}

export type CampaignSectorView = WheelSectorDisplay & {
  benefitLabel?: string
  fullTitle: string
  serviceLine: string
  codeMode?: 'AUTO_GENERATED' | 'STATIC'
  maxDiscountRub?: number | null
  minCheckRub?: number | null
  eligibleServices: string
  resultHeadlineOverride?: string
  resultDescriptionOverride?: string
  resultImagePath?: string | null
  bookingLabel?: string
  sqnsUrlOverride?: string
}

export interface CampaignFormFieldView {
  id: string
  key: 'phone' | 'name' | 'messenger' | 'email' | 'visit_type'
  label: string
  type: 'tel' | 'text' | 'email' | 'select'
  options?: string[]
  enabled: boolean
  required: boolean
  locked?: boolean
}

export interface CampaignViewModel {
  revision?: number
  id: string
  slug: string
  name: string
  status: CampaignStatus
  startsAtLabel: string
  countdownLabel: string
  expiresDisplay: string
  showCountdown: boolean
  exhaustedMode: 'MARK_DEPLETED' | 'AUTO_HIDE'
  presetId: PresetId
  rimStyle: WheelRimStyle
  textMode?: 'auto' | 'tangential' | 'radial'
  allowRespin?: boolean
  rulesUrl?: string
  rulesSummaryText?: string

  organizerLegalLine?: string
  minAge?: number
  singleUse?: boolean
  transferability?: 'PHONE_BOUND' | 'TRANSFERABLE'
  nonStackable?: boolean
  patientEligibility?: 'ALL' | 'NEW_ONLY' | 'EXISTING_ONLY'
  stackableWithLoyalty?: boolean
  pageLayout: 'form_first' | 'spin_first'
  headline: string
  ctaLabel: string
  resultHeadline: string
  resultDescription: string
  sqnsBookingUrl: string
  showLogo: boolean
  backgroundImagePath?: string | null
  backgroundOverlay?: boolean
  logoImagePath?: string | null
  pdnConsentUrl?: string

  customEndedHeadline?: string
  customEndedDescription?: string
  sectors: CampaignSectorView[]
  formFields: CampaignFormFieldView[]
}

export const CURATED_PRESETS: CuratedPreset[] = [
  {
    id: 'brandbook-olive',
    name: 'Архитектура Re’Me',
    subtitle: 'Белый, известняк и песочный камень брендбука',
    tone: 'light',
    accentColor: '#5A5037',
    swatches: ['#FFFFFF', '#E9E2D2', '#5A5037'],
    rimStyle: 'architectural',
    pointerPosition: 'top',
    wedgePalette: ['#FFFFFF', '#E9E2D2', '#D2C6A8', '#FFFFFF', '#E9E2D2', '#D2C6A8'],
  },
  {
    id: 'warm-travertine',
    name: 'Тёплый травертин',
    subtitle: 'Травертин, олива и тёмный обод, как на сайте клиники',
    tone: 'light',
    accentColor: '#5E5438',
    swatches: ['#FAF7F2', '#7B6F4B', '#DDD3BA'],
    rimStyle: 'sculpted',
    pointerPosition: 'top',
    wedgePalette: ['#FAF7F2', '#7B6F4B', '#DDD3BA', '#FAF7F2', '#7B6F4B', '#DDD3BA'],
  },
  {
    id: 'mineral-fig',
    name: 'Обсидиан и шампань',
    subtitle: 'Тёмный камень и шампань от первого экрана до сертификата',
    tone: 'dark',
    accentColor: '#5A5037',
    swatches: ['#221D18', '#CFB87C', '#EDE5D6'],
    rimStyle: 'medallion',
    pointerPosition: 'top',
    wedgePalette: ['#EDE5D6', '#6E5E45', '#B59D65', '#EDE5D6', '#6E5E45', '#B59D65'],
  },
  {
    id: 'botanical-sage',
    name: 'Ботанический шалфей',
    subtitle: 'Шалфей и светлый камень для уходовых программ',
    tone: 'light',
    accentColor: '#435240',
    swatches: ['#FAF8F4', '#4E5D4B', '#DDD6C4'],
    rimStyle: 'architectural',
    pointerPosition: 'top',
    wedgePalette: ['#FFFFFF', '#4E5D4B', '#E5E1D5', '#FFFFFF', '#4E5D4B', '#E5E1D5'],
  },
  {
    id: 'warm-terracotta',
    name: 'Тёплая глина',
    subtitle: 'Терракота и тёплый камень для сезонных подарков',
    tone: 'light',
    accentColor: '#7A4735',
    swatches: ['#FAF7F2', '#84513E', '#DFD5C0'],
    rimStyle: 'sculpted',
    pointerPosition: 'top',
    wedgePalette: ['#FAF7F2', '#84513E', '#DFD5C0', '#FAF7F2', '#84513E', '#DFD5C0'],
  },
  {
    id: 'new-year-fir',
    name: 'Новогодняя хвоя',
    subtitle: 'Тёмная ель, клюква и матовое золото',
    tone: 'dark',
    accentColor: '#E3CA91',
    swatches: ['#12352C', '#843D4C', '#E3CA91'],
    rimStyle: 'medallion',
    pointerPosition: 'top',
    wedgePalette: ['#F5EFE2', '#31594D', '#DDC597', '#843D4C', '#F5EFE2', '#416D60'],
  },
  {
    id: 'anime-sakura',
    name: 'После титров',
    subtitle: 'Цветущая сакура, морской закат и сливовые чернила',
    tone: 'light',
    accentColor: '#704763',
    swatches: ['#F9EBEF', '#704763', '#E8B19E'],
    rimStyle: 'architectural',
    pointerPosition: 'top',
    wedgePalette: ['#F9EBEF', '#704763', '#E8B19E', '#594E69'],
  },
]

export const STANDARD_PRESETS = CURATED_PRESETS.filter((preset) => preset.id !== 'anime-sakura')

export const BRAND_SAFE_SWATCHES = [
  { hex: '#FFFFFF', name: 'Белый' },
  { hex: '#FAF7F2', name: 'Алебастр' },
  { hex: '#E9E2D2', name: 'Известняк' },
  { hex: '#E8DFCF', name: 'Тёплый шёлк' },
  { hex: '#D2C6A8', name: 'Песочный камень' },
  { hex: '#CFB87C', name: 'Матовое шампанское' },
  { hex: '#7B6F4B', name: 'Оливковая бронза' },
  { hex: '#6E5E45', name: 'Бронзовая умбра' },
  { hex: '#5A5037', name: 'Глубокая олива' },
  { hex: '#43392E', name: 'Эспрессо' },
  { hex: '#2B2622', name: 'Графит' },
  { hex: '#4E5D4B', name: 'Шалфей' },
]

export function getPresetById(id: string): CuratedPreset {
  return CURATED_PRESETS.find((p) => p.id === id) ?? CURATED_PRESETS[0]!
}

export function formatRuNumber(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
}

/** Russian percent: decimal comma, at most one decimal, a non-breaking space before the sign. */
export function formatRuPercent(value: number | string): string {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return '—'
  const rounded = Math.round(n * 10) / 10
  return `${String(rounded).replace('.', ',')}\u00A0%`
}

/** Never present a rare prize as impossible, or a likely one as guaranteed. */
export function formatPrizeChance(value: number): string {
  if (value > 0 && value < 0.1) return '<0,1 %'
  if (value > 99.9 && value < 100) return '>99,9 %'
  return formatRuPercent(value)
}

export function formatPrizeHeading(nominal: string, title: string): string {
  if (!title) return nominal
  return title.toLowerCase().includes(nominal.toLowerCase()) ? title : `${nominal} — ${title}`
}

export function formatDateRangeCompact(start: string, end: string): string {
  const sParts = start.split('.')
  const eParts = end.split('.')
  const hasStart = sParts.length === 3
  const hasEnd = eParts.length === 3
  if (!hasStart && !hasEnd) return 'Даты не заданы'
  if (!hasStart) return `до ${end}`
  if (!hasEnd) return `с ${start}, без даты окончания`
  if (sParts[2] === eParts[2]) {
    return `${sParts[0]}.${sParts[1]} – ${end}`
  }
  return `${start} – ${end}`
}
