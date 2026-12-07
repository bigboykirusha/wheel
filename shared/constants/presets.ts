import type {
  CampaignStatus,
  EntitlementEffectiveStatus as EntitlementStatus,
  PrizeType,
} from './domain'
import type { WheelSectorDisplay, WheelSectorInput } from '../domain/wheel'

export type { CampaignStatus, EntitlementStatus, PrizeType }

export const PRESET_IDS = [
  'brandbook-olive',
  'warm-travertine',
  'mineral-fig',
  'botanical-sage',
  'warm-terracotta',
] as const
export type PresetId = (typeof PRESET_IDS)[number]

export const WHEEL_RIM_STYLES = ['architectural', 'sculpted', 'medallion'] as const
export type WheelRimStyle = (typeof WHEEL_RIM_STYLES)[number]

export const CAMPAIGN_PAGE_LAYOUTS = ['wheel_first', 'form_first'] as const
export type CampaignPageLayout = (typeof CAMPAIGN_PAGE_LAYOUTS)[number]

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

export type CampaignSectorView = (WheelSectorInput | WheelSectorDisplay) & {
  fullTitle: string
  serviceLine: string
  codeMode?: 'AUTO_GENERATED' | 'STATIC'
  staticCode?: string
  minCheckRub?: number | null
  eligibleServices: string
  resultHeadlineOverride?: string
  resultDescriptionOverride?: string
  resultImagePath?: string | null
  sqnsUrlOverride?: string
}

export interface CampaignFormFieldView {
  id: string
  key: 'phone' | 'name' | 'messenger' | 'email' | 'visit_type'
  label: string
  placeholder: string
  type: 'tel' | 'text' | 'email' | 'select'
  options?: string[]
  enabled: boolean
  required: boolean
  locked?: boolean
}

export interface CampaignViewModel {
  id: string
  slug: string
  name: string
  status: CampaignStatus
  isGuaranteedPrize: boolean
  startsAtLabel: string
  countdownLabel: string
  expiresDisplay: string
  showCountdown: boolean
  exhaustedMode: 'MARK_DEPLETED' | 'AUTO_HIDE'
  transferability: 'PHONE_BOUND' | 'TRANSFERABLE'
  minAge: number
  singleUse: boolean
  nonStackable: boolean
  presetId: PresetId
  rimStyle: WheelRimStyle
  textMode?: 'auto' | 'tangential' | 'radial'
  pageLayout?: CampaignPageLayout
  eyebrow: string
  headline: string
  subtitle: string
  ctaLabel: string
  resultHeadline: string
  resultDescription: string
  sqnsBookingUrl: string
  showLogo: boolean
  showCelebration: boolean
  showResultQr: boolean
  showSaveCertificate: boolean
  backgroundImagePath?: string | null
  backgroundOverlay?: boolean
  logoImagePath?: string | null
  pdnConsentUrl?: string
  privacyPolicyUrl?: string
  advertisingConsentUrl?: string
  rulesUrl?: string
  rulesSummaryText?: string
  medicalDisclaimerText?: string
  customEndedHeadline?: string
  customEndedDescription?: string
  sectors: CampaignSectorView[]
  formFields: CampaignFormFieldView[]
}

export const CURATED_PRESETS: CuratedPreset[] = [
  {
    id: 'brandbook-olive',
    name: 'Архитектура Re’Me',
    subtitle: 'Спокойный белый и тёплый камень (брендбук 2023)',
    tone: 'light',
    accentColor: '#5A5037',
    swatches: ['#FFFFFF', '#E5DEC9', '#5A5037'],
    rimStyle: 'architectural',
    pointerPosition: 'top',
    wedgePalette: ['#FFFFFF', '#E5DEC9', '#FFFFFF', '#E5DEC9', '#FFFFFF', '#E5DEC9'],
  },
  {
    id: 'warm-travertine',
    name: 'Тёплый травертин',
    subtitle: '3-тактный травертин, эспрессо-обод и мягкие формы reme-clinic.ru',
    tone: 'light',
    accentColor: '#5E5438',
    swatches: ['#FAF7F2', '#7B6F4B', '#DDD3BA'],
    rimStyle: 'sculpted',
    pointerPosition: 'right',
    wedgePalette: ['#FAF7F2', '#7B6F4B', '#DDD3BA', '#FAF7F2', '#7B6F4B', '#DDD3BA'],
  },
  {
    id: 'mineral-fig',
    name: 'Минеральный инжир',
    subtitle: 'Тёмная камерная сцена + светлая форма и обсидиановый сертификат',
    tone: 'dark',
    accentColor: '#5E4955',
    swatches: ['#241F1A', '#5E4955', '#CFB87C'],
    rimStyle: 'medallion',
    pointerPosition: 'top',
    wedgePalette: ['#E8DFCF', '#5E4955', '#CFB87C', '#E8DFCF', '#5E4955', '#CFB87C'],
  },
  {
    id: 'botanical-sage',
    name: 'Ботанический шалфей',
    subtitle: 'Минеральный зелёный для уходовых программ и диагностики',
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
    subtitle: 'Сдержанный терракотовый акцент для сезонных подарков',
    tone: 'light',
    accentColor: '#7A4735',
    swatches: ['#FAF7F2', '#84513E', '#DFD5C0'],
    rimStyle: 'sculpted',
    pointerPosition: 'right',
    wedgePalette: ['#FAF7F2', '#84513E', '#DFD5C0', '#FAF7F2', '#84513E', '#DFD5C0'],
  },
]

export const BRAND_SAFE_SWATCHES = [
  { hex: '#FFFFFF', name: 'Белый' },
  { hex: '#FAF7F2', name: 'Алебастр' },
  { hex: '#E8DFCF', name: 'Тёплый шёлк' },
  { hex: '#E5DEC9', name: 'Известняк' },
  { hex: '#DDD3BA', name: 'Песочный камень' },
  { hex: '#CFB87C', name: 'Матовое шампанское' },
  { hex: '#7B6F4B', name: 'Оливковая бронза' },
  { hex: '#5A5037', name: 'Глубокая олива' },
  { hex: '#43392E', name: 'Эспрессо' },
  { hex: '#2B2622', name: 'Графит' },
  { hex: '#5E4955', name: 'Пыльный инжир' },
  { hex: '#4E5D4B', name: 'Шалфей' },
]

export function getPresetById(id: string): CuratedPreset {
  return CURATED_PRESETS.find((p) => p.id === id) ?? CURATED_PRESETS[0]!
}

export function formatRuNumber(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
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
