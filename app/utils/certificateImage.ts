import { display, sans, paintWordmark, wrapText, toPng } from './printArtwork'
import { prizeLimits, prizeSubtitle } from '~~/shared/domain/public-terms'
import { CLINIC_PHONE } from '~~/shared/constants/clinic'
import { paintSeal } from './certificateSeal'
import { getPresetById, type PresetId } from '~~/shared/constants/presets'
import type { EntitlementViewDTO } from '~~/shared/schemas/public'

type Voucher = Pick<
  EntitlementViewDTO,
  | 'shortLabel'
  | 'serviceLine'
  | 'fullTitle'
  | 'expiresAtMskLabel'
  | 'code'
  | 'codeMode'
  | 'minCheckRub'
  | 'maxDiscountRub'
  | 'benefitLabel'
>

const mono = '"IBM Plex Mono", monospace'
const width = 1080
const inset = 94
const available = width - inset * 2

/** A local keepsake. No URL, customer details, tracking data or recovery token. */
export async function certificateImage(
  voucher: Voucher,
  presetId: PresetId,
  sample = false
): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = width
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  const { shortLabel, code, expiresAtMskLabel } = voucher
  const service = prizeSubtitle(voucher)
  await Promise.allSettled([
    document.fonts.load('400 100px ' + display, shortLabel),
    document.fonts.load('400 44px ' + sans, service),
    document.fonts.load('600 76px ' + mono, code),
  ])
  ctx.font = '400 44px ' + sans
  const lines = wrapText(ctx, service, available)
  const facts = ['Действует ' + expiresAtMskLabel, ...prizeLimits(voucher)]
  ctx.font = '400 34px ' + sans
  const terms = facts.flatMap((text) => wrapText(ctx, text, available))
  const divider = Math.max(635, 500 + lines.length * 56)
  const stubY = Math.max(892, divider + terms.length * 48 + 100)
  canvas.height = stubY + 458

  const paper = ctx.createLinearGradient(0, 0, width, stubY)
  paper.addColorStop(0, '#F0E8DC')
  paper.addColorStop(0.56, '#FFFEFA')
  paper.addColorStop(1, '#E9DDC6')
  ctx.fillStyle = paper
  ctx.fillRect(0, 0, width, canvas.height)
  const gold = ctx.createLinearGradient(740, 72, 963, 260)
  gold.addColorStop(0, '#846037')
  gold.addColorStop(0.55, '#C4A569')
  gold.addColorStop(1, '#85653C')
  paintSeal(ctx, 876, 182, 230, gold)
  const preset = getPresetById(presetId)
  ctx.fillStyle = preset.tone === 'dark' ? preset.swatches[0] : preset.accentColor
  ctx.fillRect(0, stubY, width, canvas.height - stubY)
  ctx.strokeStyle = '#BDA47B'
  ctx.lineWidth = 2
  ctx.strokeRect(32, 32, width - 64, canvas.height - 64)
  paintWordmark(ctx, inset, 96, 250, '#25251E')
  ctx.fillStyle = '#484338'
  ctx.font = '400 32px ' + sans
  ctx.fillText(sample ? 'Образец сертификата' : 'Подарочный сертификат', inset, 280)
  ctx.fillStyle = '#20211A'
  // Shrink both axes together so long gift names and codes retain their proportions.
  const fitLine = (value: string, weight: number, size: number, family: string, y: number) => {
    ctx.font = weight + ' ' + size + 'px ' + family
    const width = ctx.measureText(value).width
    if (width > available)
      ctx.font = weight + ' ' + Math.floor((size * available) / width) + 'px ' + family
    ctx.fillText(value, inset, y)
  }
  fitLine(shortLabel, 400, 114, display, 418)
  ctx.font = '400 44px ' + sans
  lines.forEach((line, i) => ctx.fillText(line, inset, 498 + 56 * i))
  ctx.beginPath()
  ctx.moveTo(inset, divider)
  ctx.lineTo(width - inset, divider)
  ctx.stroke()
  ctx.font = '400 34px ' + sans
  terms.forEach((line, i) => ctx.fillText(line, inset, divider + 70 + i * 48))
  for (const edge of [0, width]) {
    ctx.fillStyle = '#FBF8F1'
    ctx.beginPath()
    ctx.arc(edge, stubY, 48, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.fillStyle = '#E6D6B9'
  ctx.font = '400 34px ' + sans
  ctx.fillText(
    voucher.codeMode === 'STATIC' ? 'Промокод акции' : 'Персональный промокод',
    inset,
    stubY + 92
  )
  ctx.fillStyle = '#FFFDF8'
  fitLine(code, 600, 78, mono, stubY + 199)
  ctx.font = '400 34px ' + sans
  if (sample) ctx.fillText('Образец · не действует в клинике', inset, stubY + 281, available)
  else {
    ctx.strokeStyle = '#E6D6B9'
    ctx.beginPath()
    ctx.moveTo(inset, stubY + 276)
    ctx.lineTo(width - inset, stubY + 276)
    ctx.stroke()
  }
  ctx.fillStyle = '#E6D6B9'
  ctx.fillText('Re’Me Clinic     ' + CLINIC_PHONE.display, inset, stubY + 373)
  return toPng(canvas)
}
