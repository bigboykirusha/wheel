import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import sharp from 'sharp'
import { formatRuNumber, type PresetId, type WheelRimStyle } from '../../shared/constants/presets'
import { pickAccessibleInk } from '../../shared/domain/wcag'
import {
  buildSlicePath,
  computeSliceLabelLayout,
  polarToXY,
  resolveWheelTextMode,
  type WheelSectorDisplay,
  type WheelTextMode,
} from '../../shared/domain/wheel'
import { getAppEnv } from './env'

const WORDMARK_PATH =
  'm42.86,32.78c0-7.25-6.08-9.1-11.51-9.1h-9.63v21.94h3.75v-3.75h5.89c1.25,0,2.53-.1,3.76-.34l3.06,4.08h4.68l-4.04-5.39c2.37-1.34,4.04-3.66,4.04-7.46Zm-11.51,8.3h-5.89v-16.59h5.89c6.15,0,7.76,3.76,7.76,8.29s-1.58,8.3-7.76,8.3Zm60.59-17.39h3.75v21.94h-3.75v-20.02l-9.24,20.02h-.88l-9.32-20.2v20.2h-.8v-21.94h4.13l8.06,17.47,8.06-17.47Zm-46.25,3.75h12.84v.8h-9.1v7.89h5.35v.8h-5.35v7.89h9.1v.8h-12.84v-18.2Zm56.57.8v7.89h5.35v.8h-5.35v7.89h9.1v.8h-12.84v-18.2h12.84v.8h-9.1Zm-36.22-.8h-4.68l-4.72-6.29h4.68l4.72,6.29Z'

const MONOGRAM_PATH =
  'm43.75,33.47c0-7.4-6.2-9.29-11.75-9.29h-9.83v22.4h3.82v-3.82h6.01c1.27,0,2.58-.1,3.84-.34l3.13,4.17h4.78l-4.12-5.5c2.42-1.37,4.12-3.73,4.12-7.61Zm-11.75,8.47h-6.01v-16.94h6.01c6.28,0,7.92,3.84,7.92,8.47s-1.62,8.47-7.92,8.47Zm30.6-20.35l4.82,6.42h-4.78l-4.82-6.42h4.78Zm-15.96,6.42h13.11v.82h-9.29v8.06h5.46v.82h-5.46v8.06h9.29v.82h-13.11v-18.58Z'

const MANAGED_UPLOAD_RE = /^\/uploads\/([a-f0-9]{32,64}\.(webp|png|jpg))$/
const OG_FONT = "'DejaVu Sans', 'Liberation Sans', 'Segoe UI', Arial, sans-serif"

interface OgThemePalette {
  bg: string
  frameStroke: string
  ink: string
  muted: string
  ctaBg: string
  ctaInk: string
  dark: boolean
}

const OG_PALETTES: Record<PresetId, OgThemePalette> = {
  'brandbook-olive': {
    bg: '#FAF8F4',
    frameStroke: '#E5DFD3',
    ink: '#1F1D1A',
    muted: '#6B6456',
    ctaBg: '#5A5037',
    ctaInk: '#FFFFFF',
    dark: false,
  },
  'warm-travertine': {
    bg: '#FAF7F2',
    frameStroke: '#E4DAC8',
    ink: '#322920',
    muted: '#5C5145',
    ctaBg: '#5E5438',
    ctaInk: '#FFFFFF',
    dark: false,
  },
  'mineral-fig': {
    bg: '#241F1A',
    frameStroke: '#3D352C',
    ink: '#F5EFE4',
    muted: '#CFC6B7',
    ctaBg: '#CFB87C',
    ctaInk: '#221D18',
    dark: true,
  },
  'botanical-sage': {
    bg: '#FAFAF7',
    frameStroke: '#DCE0D6',
    ink: '#1E241D',
    muted: '#4C554A',
    ctaBg: '#435240',
    ctaInk: '#FFFFFF',
    dark: false,
  },
  'warm-terracotta': {
    bg: '#FBF8F4',
    frameStroke: '#E6D8C9',
    ink: '#2E221D',
    muted: '#624E45',
    ctaBg: '#7A4735',
    ctaInk: '#FFFFFF',
    dark: false,
  },
}

function escapeXml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

function wrapLines(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.trim().replace(/\s+/g, ' ').split(' ').filter(Boolean)
  if (words.length === 0) return []
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (candidate.length <= maxChars) {
      current = candidate
    } else if (!current) {
      lines.push(word.slice(0, Math.max(1, maxChars - 1)) + '…')
      if (lines.length >= maxLines) return lines
    } else {
      lines.push(current)
      if (lines.length >= maxLines) {
        const last = lines[maxLines - 1]!
        lines[maxLines - 1] =
          last.length >= maxChars ? `${last.slice(0, maxChars - 1)}…` : `${last}…`
        return lines
      }
      current = word
    }
  }
  if (current) lines.push(current)
  return lines.slice(0, maxLines)
}

function computeOfferSummary(
  sectors: WheelSectorDisplay[],
  isGuaranteedPrize: boolean,
  subtitle: string
): string {
  if (subtitle.trim()) return subtitle.trim()
  let ceiling = 0
  for (const sector of sectors) {
    if (sector.isDepleted) continue
    const amount = /^(\d+(?:[ \u00a0\u202f]\d{3})*)\s*₽$/u.exec(sector.shortLabel.trim())?.[1]
    if (amount) ceiling = Math.max(ceiling, Number(amount.replace(/\D/g, '')))
  }
  const detail = ceiling ? `сертификаты до ${formatRuNumber(ceiling)} ₽` : ''
  if (isGuaranteedPrize) {
    return detail ? `Подарок каждому · ${detail}` : 'Гарантированный подарок каждому участнику'
  }
  return detail
    ? `${detail.charAt(0).toUpperCase()}${detail.slice(1)}`
    : 'Подарочные сертификаты Re’Me Clinic'
}

function renderOgWheelSvg(params: {
  sectors: WheelSectorDisplay[]
  rimStyle: WheelRimStyle
  textMode: WheelTextMode
}): string {
  const sectors = params.sectors
  const count = Math.max(1, sectors.length)
  const step = 360 / count
  const cx = 250
  const cy = 250
  const outerRadius = 215
  const hubRadius = 47
  const pointerPosition: 'top' | 'right' = params.rimStyle === 'sculpted' ? 'right' : 'top'
  const isMedallion = params.rimStyle === 'medallion'
  const isSculpted = params.rimStyle === 'sculpted'

  const dividerColor = isMedallion ? '#CFB87C' : isSculpted ? '#3B3127' : '#2B2823'
  const dividerOpacity = isMedallion ? 0.34 : isSculpted ? 0.24 : 0.28
  const depletedFill = isMedallion ? '#2E2822' : '#EFECE5'
  const depletedInk = isMedallion ? '#A69D8E' : '#59554C'

  const offsetDeg = pointerPosition === 'right' ? 90 - step / 2 : -step / 2
  // The same layout choice as the live wheel (WheelSvg).
  const textMode = resolveWheelTextMode({
    labels: sectors.map((sector) => sector.shortLabel),
    textMode: params.textMode,
    pointerPosition,
  })
  const slicesMarkup = sectors
    .map((sector, index) => {
      const startDeg = offsetDeg + index * step
      const endDeg = offsetDeg + (index + 1) * step
      const midDeg = startDeg + step / 2
      const d = buildSlicePath(cx, cy, outerRadius, startDeg, endDeg)
      const fill = sector.isDepleted ? depletedFill : sector.colorHex
      const ink = sector.isDepleted
        ? depletedInk
        : pickAccessibleInk(sector.colorHex, '#1F1D1A', '#FAF8F4')

      const layout = computeSliceLabelLayout({
        midDeg,
        sliceCount: count,
        label: sector.shortLabel,
        textMode,
        pointerPosition,
        cx,
        cy,
        outerRadius,
        hubRadius,
      })

      const totalH = (layout.lines.length - 1) * layout.lineHeight
      const startY = -totalH / 2
      const tspans = layout.lines
        .map(
          (line, li) =>
            `<tspan x="0" y="${(startY + li * layout.lineHeight).toFixed(1)}" dominant-baseline="central">${escapeXml(line)}</tspan>`
        )
        .join('')

      return `
        <path d="${d}" fill="${fill}" stroke="${dividerColor}" stroke-width="1.2" stroke-opacity="${dividerOpacity}" />
        <g transform="translate(${layout.x.toFixed(1)}, ${layout.y.toFixed(1)}) rotate(${layout.rotationDeg.toFixed(1)})">
          <text
            text-anchor="${layout.textAnchor}"
            fill="${ink}"
            font-size="${layout.fontSize.toFixed(1)}"
            font-weight="600"
            font-family="${OG_FONT}"
            ${sector.isDepleted ? 'text-decoration="line-through" opacity="0.72"' : ''}
          >${tspans}</text>
        </g>`
    })
    .join('')

  const pegsMarkup = Array.from({ length: count }, (_, idx) => {
    const p = polarToXY(cx, cy, 231.5, offsetDeg + idx * step)
    const pegFill = isMedallion ? '#CFB87C' : isSculpted ? '#D6CCA6' : '#8C8168'
    return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="2.8" fill="${pegFill}" />`
  }).join('')

  const rimMarkup = isMedallion
    ? `
      <circle cx="250" cy="250" r="244" fill="#322B23" />
      <circle cx="250" cy="250" r="241" fill="none" stroke="#CFB87C" stroke-width="1.5" stroke-opacity="0.7" />
      <circle cx="250" cy="250" r="222" fill="#211C17" />
      ${pegsMarkup}`
    : isSculpted
      ? `
      <circle cx="250" cy="250" r="244" fill="#463B2F" />
      <circle cx="250" cy="250" r="239" fill="none" stroke="#D6CCA6" stroke-width="1.4" stroke-opacity="0.65" />
      <circle cx="250" cy="250" r="222" fill="#2B241D" />
      ${pegsMarkup}`
      : `
      <circle cx="250" cy="250" r="244" fill="#F2ECE0" stroke="#D6CCA6" stroke-width="1.6" />
      <circle cx="250" cy="250" r="222" fill="#FFFFFF" stroke="#DDD3BA" stroke-width="1.2" />
      ${pegsMarkup}`

  const hubBg = isMedallion ? '#26211B' : isSculpted ? '#FAF7F2' : '#FAF8F4'
  const hubStroke = isMedallion ? '#CFB87C' : isSculpted ? '#D6CCA6' : '#DDD3BA'
  const hubMarkFill = isMedallion ? '#F5EFE4' : '#1F1D1A'

  const pointerMarkup = isSculpted
    ? `<g transform="translate(454 236)">
         <path d="M3 14 C13 11 22 4 31 4 C36.5 4 41 8.5 41 14 C41 19.5 36.5 24 31 24 C22 24 13 17 3 14 Z" fill="#362D24" stroke="#D6CCA6" stroke-width="1.5" />
         <circle cx="31" cy="14" r="2.7" fill="#D6CCA6" />
       </g>`
    : isMedallion
      ? `<g transform="translate(237 -2)">
           <polygon points="13,44 3,14 13,3" fill="#F5EFE4" />
           <polygon points="13,44 23,14 13,3" fill="#D5C398" />
           <circle cx="13" cy="13" r="3.4" fill="#241F1A" stroke="#CFB87C" stroke-width="1.4" />
         </g>`
      : `<g transform="translate(237 -2)">
           <polygon points="13,44 3,13 13,4" fill="#22201D" />
           <polygon points="13,44 23,13 13,4" fill="#423C34" />
           <circle cx="13" cy="12" r="3.4" fill="#7B6F4B" stroke="#FFFFFF" stroke-width="1.3" />
         </g>`

  return `
    <g transform="translate(646 70) scale(0.98)">
      ${rimMarkup}
      ${slicesMarkup}
      <circle cx="250" cy="250" r="50" fill="${hubBg}" stroke="${hubStroke}" stroke-width="2" />
      <g transform="translate(226 236) scale(1.02)">
        <path transform="translate(-21 -20.5)" d="${MONOGRAM_PATH}" fill="${hubMarkFill}" />
      </g>
      ${pointerMarkup}
    </g>`
}

export interface CampaignOgRenderInput {
  presetId: PresetId
  rimStyle: WheelRimStyle
  textMode: WheelTextMode
  headline: string
  subtitle: string
  ctaLabel: string
  isGuaranteedPrize: boolean
  ogImagePath?: string | null
  sectors: WheelSectorDisplay[]
}

export async function renderCampaignOgPng(input: CampaignOgRenderInput): Promise<Buffer> {
  // 1. Custom uploaded OG image override (sanitized safe path inside UPLOADS_DIR -> exact 1200x630 PNG)
  const match = input.ogImagePath ? MANAGED_UPLOAD_RE.exec(input.ogImagePath) : null
  if (match?.[1]) {
    const filePath = join(resolve(getAppEnv().UPLOADS_DIR), match[1])
    if (existsSync(filePath)) {
      return sharp(filePath)
        .resize(1200, 630, { fit: 'cover', position: 'centre' })
        .png({ compressionLevel: 8 })
        .toBuffer()
    }
  }

  // 2. Dynamic minimalist architectural Re'Me OG card (1200x630)
  const palette = OG_PALETTES[input.presetId] ?? OG_PALETTES['brandbook-olive']
  const headlineLines = wrapLines(input.headline || 'Подарки к вашему визиту', 21, 3)
  const headlineSize = headlineLines.length >= 3 ? 44 : 52
  const headlineLineH = headlineLines.length >= 3 ? 54 : 62
  const headlineStartY = headlineLines.length >= 3 ? 218 : 232

  const offerLine = computeOfferSummary(input.sectors, input.isGuaranteedPrize, input.subtitle)
  const summaryLines = wrapLines(offerLine, 40, 2)
  const summaryStartY = headlineStartY + headlineLines.length * headlineLineH + 22

  const ctaText = (input.ctaLabel || 'Участвовать в акции').trim().slice(0, 28)
  const ctaWidth = Math.min(400, Math.max(240, ctaText.length * 13 + 72))

  const darkGlow = palette.dark
    ? `<defs>
         <radialGradient id="og-glow" cx="76%" cy="50%" r="52%">
           <stop offset="0%" stop-color="#CFB87C" stop-opacity="0.16" />
           <stop offset="100%" stop-color="#241F1A" stop-opacity="0" />
         </radialGradient>
       </defs>
       <rect width="1200" height="630" fill="url(#og-glow)" />`
    : ''

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="${palette.bg}" />
  ${darkGlow}
  <clipPath id="card-clip">
    <rect x="28" y="28" width="1144" height="574" rx="24" />
  </clipPath>

  <g clip-path="url(#card-clip)">
    ${renderOgWheelSvg({
      sectors: input.sectors,
      rimStyle: input.rimStyle,
      textMode: input.textMode,
    })}
  </g>

  <rect x="28" y="28" width="1144" height="574" rx="24" fill="none" stroke="${palette.frameStroke}" stroke-width="1.5" />

  <!-- Official RE'ME wordmark -->
  <g transform="translate(84 82) scale(1.26)">
    <path transform="translate(-20.8 -20.2)" d="${WORDMARK_PATH}" fill="${palette.ink}" />
  </g>

  <!-- Campaign headline -->
  <text x="84" y="${headlineStartY}" fill="${palette.ink}" font-family="${OG_FONT}" font-size="${headlineSize}" font-weight="600" letter-spacing="-1">
    ${headlineLines
      .map(
        (line, i) => `<tspan x="84" dy="${i === 0 ? 0 : headlineLineH}">${escapeXml(line)}</tspan>`
      )
      .join('')}
  </text>

  <!-- Offer value line -->
  <text x="84" y="${summaryStartY}" fill="${palette.muted}" font-family="${OG_FONT}" font-size="23" font-weight="400">
    ${summaryLines
      .map((line, i) => `<tspan x="84" dy="${i === 0 ? 0 : 34}">${escapeXml(line)}</tspan>`)
      .join('')}
  </text>

  <!-- Quiet architectural CTA pill -->
  <rect x="84" y="486" width="${ctaWidth}" height="58" rx="14" fill="${palette.ctaBg}" />
  <text
    x="${84 + ctaWidth / 2}"
    y="516"
    text-anchor="middle"
    dominant-baseline="central"
    fill="${palette.ctaInk}"
    font-family="${OG_FONT}"
    font-size="20"
    font-weight="600"
  >${escapeXml(ctaText)}</text>
</svg>`

  return sharp(Buffer.from(svg)).png({ compressionLevel: 8 }).toBuffer()
}
