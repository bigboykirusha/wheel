import { paperColors, mechanicCopy } from '../../shared/domain/mechanic'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import sharp from 'sharp'
import type { LinkCover } from '../../shared/schemas/campaign'
import { formatRuNumber, type PresetId, type WheelRimStyle } from '../../shared/constants/presets'
import { pickAccessibleInk } from '../../shared/domain/wcag'
import {
  buildSlicePath,
  computeSliceLabelLayout,
  FEATURED_SECTOR,
  polarToXY,
  resolveWheelTextMode,
  type WheelTextMode,
  wheelRimTones,
  wheelPointerPosition,
} from '../../shared/domain/wheel'
import { getAppEnv } from './env'
import { MONOGRAM_PATH, WORDMARK_PATH } from '../../shared/constants/reme-wordmark'
import {
  findBackdrop,
  HOLIDAY_LOGO,
  MANAGED_UPLOAD_PATH,
} from '../../shared/constants/campaign-art'
import { typo } from '../../shared/domain/typography'

const OG_FONT = "'DejaVu Sans', 'Liberation Sans', 'Segoe UI', Arial, sans-serif"

interface OgThemePalette {
  bg: string
  frameStroke: string
  ink: string
  muted: string
  ctaBg: string
  ctaInk: string
}

const OG_PALETTES: Record<PresetId, OgThemePalette> = {
  'brandbook-olive': {
    bg: '#F7F5F1',
    frameStroke: '#E5DFD3',
    ink: '#1F1D1A',
    muted: '#6B6456',
    ctaBg: '#5A5037',
    ctaInk: '#FFFFFF',
  },
  'warm-travertine': {
    bg: '#F3EEE5',
    frameStroke: '#E4DAC8',
    ink: '#322920',
    muted: '#5C5145',
    ctaBg: '#5E5438',
    ctaInk: '#FFFFFF',
  },
  'mineral-fig': {
    bg: '#221D18',
    frameStroke: '#3D352C',
    ink: '#F5EFE4',
    muted: '#CFC6B7',
    ctaBg: '#CFB87C',
    ctaInk: '#221D18',
  },
  'botanical-sage': {
    bg: '#F4F5F0',
    frameStroke: '#DCE0D6',
    ink: '#1E241D',
    muted: '#4C554A',
    ctaBg: '#435240',
    ctaInk: '#FFFFFF',
  },
  'new-year-fir': {
    bg: '#12352C',
    frameStroke: '#52735F',
    ink: '#F5EFE4',
    muted: '#DADBC9',
    ctaBg: '#E3CA91',
    ctaInk: '#132D25',
  },
  'warm-terracotta': {
    bg: '#F8F3EE',
    frameStroke: '#E6D8C9',
    ink: '#2E221D',
    muted: '#624E45',
    ctaBg: '#7A4735',
    ctaInk: '#FFFFFF',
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

/** Never fetch a URL from campaign data. Both roots are local to the release. */
const publicAssets = resolve(import.meta.dev ? 'public' : '.output/public')
function artworkFile(path: string | null | undefined, backdrop = false) {
  if (!path) return
  const file = MANAGED_UPLOAD_PATH.test(path)
    ? join(resolve(getAppEnv().UPLOADS_DIR), path.slice('/uploads/'.length))
    : backdrop && findBackdrop(path)
      ? join(publicAssets, path.slice(1))
      : undefined
  return file && existsSync(file) ? file : undefined
}

// Width, spacing and line breaks must be based on actual glyphs, including ₽.
// Fit a long unbroken word in the left column. Keep the CTA on one line.
const textStyles = {
  title: { limit: 60, font: 'Segoe UI Semibold,DejaVu Sans 56', height: 173 },
  subtitle: { limit: 90, font: 'Segoe UI,DejaVu Sans 28', height: 85 },
  cta: { limit: 32, font: 'Segoe UI Semibold,DejaVu Sans 25', height: 34 },
}

async function coverText(value: string, ink: string, role: keyof typeof textStyles) {
  const { limit, font, height } = textStyles[role]
  const chars = Array.from(value.replace(/\s+/g, ' ').trim())
  let label = chars.join('')
  if (chars.length > limit) {
    const prefix = chars
      .slice(0, limit - 1)
      .join('')
      .trimEnd()
    const space = prefix.lastIndexOf(' ')
    label = (space > limit * 0.65 ? prefix.slice(0, space) : prefix) + '…'
  }
  const text = escapeXml(typo(label))
  const width = role === 'cta' ? 1600 : role === 'title' && label.length <= 26 ? 450 : 510
  return sharp({
    text: {
      text: '<span foreground="' + ink + '">' + text + '</span>',
      font,
      rgba: true,
      width,
      spacing: role === 'title' ? 0 : 3,
      wrap: 'word-char',
    },
  })
    .resize({ width: role === 'cta' ? 436 : 510, height, fit: 'inside', withoutEnlargement: true })
    .png()
    .toBuffer({ resolveWithObject: true })
}

function computeOfferSummary(
  sectors: LinkCover['sectors'],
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
  sectors: LinkCover['sectors']
  presetId: PresetId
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
  const pointerPosition = wheelPointerPosition()
  const tone = wheelRimTones(params.rimStyle, params.presetId)
  const dividerColor = tone.divider
  const dividerOpacity = 0.6
  const depletedFill = tone.depleted
  const depletedInk = tone.depletedInk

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
      const accent = sector.featured && !sector.isDepleted
      const fill = sector.isDepleted ? depletedFill : accent ? 'url(#bronze)' : sector.colorHex
      const ink = sector.isDepleted
        ? depletedInk
        : accent
          ? FEATURED_SECTOR.ink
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
        <path d="${d}" fill="${fill}" stroke="${accent ? FEATURED_SECTOR.stroke : dividerColor}" stroke-width="1.2" stroke-opacity="${dividerOpacity}" />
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

  // One rim drawing for every style (see WheelSvg): a flat band between two hairlines, a peg per divider.
  const pegsMarkup = Array.from({ length: count }, (_, idx) => {
    const a = polarToXY(cx, cy, 233, offsetDeg + idx * step)
    return `<circle cx="${a.x.toFixed(1)}" cy="${a.y.toFixed(1)}" r="3.4" fill="${tone.bandLine}" />`
  }).join('')

  const rimMarkup = `
      <circle cx="250" cy="250" r="245" fill="${tone.band}" stroke="${tone.bandLine}" stroke-width="1.2" />
      <circle cx="250" cy="250" r="221.5" fill="none" stroke="${tone.bandLine}" stroke-width="1" />
      ${pegsMarkup}
      <circle cx="250" cy="250" r="218" fill="${tone.disc}" />`

  const pointerMarkup = `<g transform="translate(237 -2)">
         <polygon points="13,44 3,13 13,4" fill="${tone.pointerA}" />
         <polygon points="13,44 23,13 13,4" fill="${tone.pointerB}" />
         <circle cx="13" cy="12" r="3.4" fill="${tone.pointerDot}" stroke="${tone.hubBg}" stroke-width="1.3" />
       </g>`

  return `
    <g transform="translate(646 70) scale(0.98)">
      ${rimMarkup}
      ${slicesMarkup}
      <circle cx="250" cy="250" r="50" fill="${tone.hubBg}" stroke="${tone.hubLine}" stroke-width="1.2" />
      <g transform="translate(226 236) scale(1.02)">
        <path transform="translate(-21 -20.5)" d="${MONOGRAM_PATH}" fill="${tone.hubInk}" />
      </g>
      ${pointerMarkup}
    </g>`
}

/** Link previews and the editor share the same 1200 × 630 artwork. */
export async function renderCampaignCover(input: LinkCover, format: 'jpeg' | 'png' = 'jpeg') {
  const image = await composeCover(input)
  if (format === 'png') return image.png().toBuffer()

  // Compose once even for detailed photos which need stronger compression.
  const { data, info } = await image.removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const pixels = sharp(data, { raw: info })
  for (const quality of [90, 76, 55, 35]) {
    const jpeg = await pixels.jpeg({ quality, mozjpeg: true }).toBuffer()
    if (jpeg.length < 250_000) return jpeg
  }
  return pixels.jpeg({ quality: 22, mozjpeg: true }).toBuffer()
}

function stationery(preset: PresetId, envelope: boolean) {
  return `<g transform="translate(634 170) rotate(-6 250 155)">
    <rect x="0" y="15" width="500" height="314" rx="12" fill="#1c140b" opacity=".18"/>
    <rect width="500" height="314" rx="10" fill="${paperColors[preset]}"/>
    ${
      envelope
        ? `<path d="M0 314L250 130L500 314" fill="#000" opacity=".15"/>
      <path d="M0 0L250 190L500 0" fill="#fff" fill-opacity=".1" stroke="#dec288"/>
      <circle cx="250" cy="174" r="53" fill="url(#bronze)"/>
      <circle cx="250" cy="174" r="44" fill="#eed197" stroke="#876439"/>
      <path transform="translate(195 132) scale(1.23)" d="${MONOGRAM_PATH}" fill="#5d4121"/>`
        : `<rect x="12" y="12" width="476" height="290" rx="8" stroke="#e9cb8e" fill="none"/>
      <path transform="translate(150 19) scale(1.5)" d="${WORDMARK_PATH}" fill="#efd59d"/>
      <rect x="51" y="108" width="398" height="122" rx="12" fill="url(#bronze)"/>
      <path d="M184 265H316" stroke="#e9cb8e"/>`
    }
  </g>`
}

async function composeCover({ presetId, appearance, sectors, isGuaranteedPrize }: LinkCover) {
  const custom = artworkFile(appearance.ogImagePath)
  if (custom)
    return sharp(custom).resize(1200, 630, { fit: 'cover' }).flatten({ background: '#FAF8F4' })

  const palette = OG_PALETTES[presetId] ?? OG_PALETTES['brandbook-olive']
  const photo = artworkFile(appearance.backgroundImagePath, true)
  const offer = computeOfferSummary(sectors, isGuaranteedPrize, appearance.subtitle)
  const selectedLogo = artworkFile(appearance.logoImagePath)
  const festive = !selectedLogo && presetId === 'new-year-fir'
  const logoFile = selectedLogo ?? (festive ? join(publicAssets, HOLIDAY_LOGO.slice(1)) : undefined)
  const [title, subtitle, cta, logo] = await Promise.all([
    coverText(appearance.headline || 'Подарки к вашему визиту', palette.ink, 'title'),
    coverText(offer, palette.muted, 'subtitle'),
    coverText(
      appearance.ctaLabel || mechanicCopy[appearance.mechanic].ctaLabel,
      palette.ctaInk,
      'cta'
    ),
    appearance.showLogo && logoFile && existsSync(logoFile)
      ? sharp(logoFile)
          .resize(184, 72, { fit: 'inside' })
          .png()
          .toBuffer({ resolveWithObject: true })
      : null,
  ])
  const titleTop = Math.round(
    (appearance.showLogo ? 302 : 263) - (title.info.height + subtitle.info.height + 30) / 2
  )
  const ctaWidth = Math.max(258, cta.info.width + 72)
  const wordmark =
    !appearance.showLogo || logo
      ? ''
      : `<path transform="translate(84 78) scale(1.66) translate(-21 -20.5)" d="${WORDMARK_PATH}" fill="${palette.ink}" />`
  const logoTab =
    logo && festive
      ? '<path fill="#E3CA91" d="M64,28 h224 v102 q0,14 -14,14 h-196 q-14,0 -14,-14 Z" />'
      : ''

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="paper">
      <stop stop-color="${palette.bg}" stop-opacity="1" />
      <stop offset=".37" stop-color="${palette.bg}" stop-opacity=".96" />
      <stop offset=".73" stop-color="${palette.bg}" stop-opacity=".12" />
      <stop offset="1" stop-color="${palette.bg}" stop-opacity=".10" />
    </linearGradient>
    <linearGradient id="bronze" x1="0" y1="0" x2=".9" y2="1">
      ${FEATURED_SECTOR.stops.map(([offset, color]) => '<stop offset="' + offset + '" stop-color="' + color + '" />').join('')}
    </linearGradient>
    <radialGradient id="shade">
      <stop offset=".78" stop-color="#211909" stop-opacity=".18" />
      <stop offset="1" stop-color="#211909" stop-opacity="0" />
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#paper)" />
  <circle cx="891" cy="333" r="288" fill="url(#shade)" />
  <clipPath id="card-clip">
    <rect x="28" y="28" width="1144" height="574" rx="24" />
  </clipPath>

  <g clip-path="url(#card-clip)">
    ${
      appearance.mechanic !== 'wheel'
        ? stationery(presetId, appearance.mechanic === 'envelope')
        : renderOgWheelSvg({
            sectors,
            presetId,
            rimStyle: appearance.rimStyle,
            textMode: appearance.textMode,
          })
    }
  </g>

  <rect x="28" y="28" width="1144" height="574" rx="24" fill="none" stroke="${palette.frameStroke}" stroke-width="1.5" />

  ${wordmark}
  ${logoTab}
  <rect x="84" y="482" width="${ctaWidth}" height="66" rx="14" fill="${palette.ctaBg}" />
</svg>`

  const background = photo
    ? sharp(photo).resize(1200, 630, { fit: 'cover' })
    : sharp({ create: { width: 1200, height: 630, channels: 3, background: palette.bg } })
  return background.composite([
    { input: Buffer.from(svg) },
    ...(logo
      ? [
          {
            input: logo.data,
            left: 84,
            top: Math.round((festive ? 86 : 99) - logo.info.height / 2),
          },
        ]
      : []),
    {
      input: cta.data,
      left: Math.round(84 + (ctaWidth - cta.info.width) / 2),
      top: Math.round(515 - cta.info.height / 2),
    },
    { input: title.data, left: 84, top: titleTop },
    { input: subtitle.data, left: 84, top: titleTop + title.info.height + 30 },
  ])
}
