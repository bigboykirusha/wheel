import { CURATED_PRESETS, type PresetId } from './presets'

interface CampaignBackdrop {
  id: string
  name: string
  position: string
  portrait?: string
}

type FourBackdrops = readonly [
  CampaignBackdrop,
  CampaignBackdrop,
  CampaignBackdrop,
  CampaignBackdrop,
]

export const CAMPAIGN_BACKDROPS: Record<PresetId, FourBackdrops> = {
  'brandbook-olive': [
    {
      id: 'silk',
      portrait: '/campaign-art/silk-portrait.webp',
      name: 'Шёлк шампань',
      position: '24% center',
    },
    {
      id: 'arch',
      portrait: '/campaign-art/arch-portrait.webp',
      name: 'Арка из известняка',
      position: '24% center',
    },
    { id: 'linen', name: 'Льняное полотно', position: 'center' },
    { id: 'alabaster', name: 'Срез алебастра', position: 'center' },
  ],
  'warm-travertine': [
    {
      id: 'travertine',
      portrait: '/campaign-art/travertine-portrait.webp',
      name: 'Солнечный травертин',
      position: 'center',
    },
    { id: 'terraces', name: 'Каменные ступени', position: '24% center' },
    { id: 'dune', name: 'Песчаная волна', position: '24% center' },
    { id: 'reeds', name: 'Тени камыша', position: 'center' },
  ],
  'mineral-fig': [
    {
      id: 'obsidian',
      portrait: '/campaign-art/obsidian-portrait.webp',
      name: 'Грань обсидиана',
      position: '76% center',
    },
    { id: 'brass', name: 'Матовая латунь', position: '24% center' },
    { id: 'smoke', name: 'Дымчатый кварц', position: '76% center' },
    { id: 'satin', name: 'Графитовый атлас', position: 'center' },
  ],
  'botanical-sage': [
    {
      id: 'sage',
      portrait: '/campaign-art/sage-portrait.webp',
      name: 'Листья шалфея',
      position: '24% center',
    },
    { id: 'herbarium', name: 'Гербарий', position: '76% center' },
    { id: 'eucalyptus', name: 'Тень эвкалипта', position: 'center' },
    { id: 'mist', name: 'Утренний сад', position: '24% center' },
  ],
  'warm-terracotta': [
    {
      id: 'clay',
      portrait: '/campaign-art/clay-portrait.webp',
      name: 'Красная глина',
      position: 'center',
    },
    { id: 'pottery', name: 'Керамика', position: '24% center' },
    { id: 'pigment', name: 'Охра и пудра', position: '76% center' },
    { id: 'peach-linen', name: 'Персиковый лён', position: '24% center' },
  ],
  'new-year-fir': [
    {
      id: 'fir',
      portrait: '/campaign-art/fir-portrait.webp',
      name: 'Иней на хвое',
      position: '18% center',
    },
    { id: 'velvet', name: 'Бархат и золото', position: '83% center' },
    { id: 'candles', name: 'Свет свечей', position: '24% center' },
    { id: 'winter-glass', name: 'Зимнее стекло', position: '76% center' },
  ],
}

/** The first backdrop also illustrates the theme in the picker. */
export function presetBackdrop(preset: PresetId) {
  return CAMPAIGN_BACKDROPS[preset][0]
}

export function backdropPath(id: string, thumbnail = false) {
  return '/campaign-art/' + id + (thumbnail ? '-thumb.webp' : '.webp')
}

export function findBackdrop(path?: string | null) {
  if (!path) return
  for (const preset of CURATED_PRESETS) {
    const item = CAMPAIGN_BACKDROPS[preset.id].find((item) => backdropPath(item.id) === path)
    if (item) return { ...item, preset: preset.id, tone: preset.tone }
  }
}

export const HOLIDAY_LOGO = '/campaign-art/wordmark-holiday.png'
export const MANAGED_UPLOAD_PATH = /^\/uploads\/[a-f0-9]{32,64}\.(webp|png|jpg)$/
