import { formatPhoneInputLive, normalizePhoneToE164 } from '~~/shared/domain/phone'

/** Paste-safe RU & international E.164 phone formatter (shared single source of truth) */
export function formatRuPhoneInput(raw: string): string {
  return formatPhoneInputLive(raw)
}

export function isValidRuPhone(formatted: string): boolean {
  return normalizePhoneToE164(formatted) !== null
}

/** Copy with synchronous textarea fallback for Telegram/VK/MAX in-app WebViews */
export async function copyTextSafely(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // Fallback below for restricted WebViews
    }
  }
  if (typeof document === 'undefined') return false
  const previousFocus = document.activeElement
  const ta = document.createElement('textarea')
  ta.value = text
  ta.setAttribute('readonly', '')
  ta.style.position = 'fixed'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  try {
    ta.select()
    ta.setSelectionRange(0, ta.value.length)
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    ta.remove()
    if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
      previousFocus.focus({ preventScroll: true })
    }
  }
}

function wrapCanvasText(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word
    if (line && ctx.measureText(next).width > width) {
      lines.push(line)
      line = word
    } else {
      line = next
    }
  }
  if (line) lines.push(line)
  return lines
}

/**
 * Generates a crisp, self-contained PNG gift certificate card on the client
 * using native HTML5 Canvas 2D (zero paid or third-party dependencies).
 */
export function downloadCertificatePng(params: {
  nominal: string
  serviceLine: string
  code: string
  expiresDisplay: string
  conditionsLine: string
  dark?: boolean
}): boolean {
  if (typeof document === 'undefined') return false
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 1080
    const ctx = canvas.getContext('2d')
    if (!ctx) return false

    const padding = 72
    const textWidth = canvas.width - padding * 2
    const displayFont = '600 76px "Geologica Variable", "Golos Text Variable", sans-serif'
    const serviceFont = '500 28px "Golos Text Variable", sans-serif'
    const conditionsFont = '400 19px "Golos Text Variable", sans-serif'
    ctx.font = displayFont
    const nominal = wrapCanvasText(ctx, params.nominal, textWidth)
    ctx.font = serviceFont
    const service = wrapCanvasText(ctx, params.serviceLine, textWidth)
    ctx.font = conditionsFont
    const conditions = wrapCanvasText(ctx, params.conditionsLine, textWidth)

    const nominalBottom = 248 + Math.max(0, nominal.length - 1) * 84
    const serviceBottom = nominalBottom + 46 + Math.max(0, service.length - 1) * 38
    const codeTop = serviceBottom + 42
    const conditionsTop = codeTop + 168
    const addressTop = conditionsTop + Math.max(1, conditions.length) * 28 + 12
    canvas.height = addressTop + 66

    const isDark = Boolean(params.dark)
    ctx.fillStyle = isDark ? '#1D1914' : '#FAF7F2'
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    // Subtle inset hairline frame
    ctx.strokeStyle = isDark ? '#CFB87C' : '#CFC7B8'
    ctx.lineWidth = 2
    ctx.strokeRect(32, 32, canvas.width - 64, canvas.height - 64)

    // Brand mark & label
    ctx.fillStyle = isDark ? '#E8DFCF' : '#1F1D1A'
    ctx.font = '600 28px "Geologica Variable", "Golos Text Variable", sans-serif'
    ctx.fillText("RE'ME CLINIC", 72, 102)

    ctx.fillStyle = isDark ? '#CFB87C' : '#5A5037'
    ctx.font = '500 18px "Golos Text Variable", sans-serif'
    ctx.fillText('Подарочный сертификат', padding, 142)

    // Giant prize nominal
    ctx.fillStyle = isDark ? '#F5EFE4' : '#1F1D1A'
    ctx.font = displayFont
    nominal.forEach((line, index) => ctx.fillText(line, padding, 248 + index * 84, textWidth))

    // Service line
    ctx.fillStyle = isDark ? '#E8DFCF' : '#2B2823'
    ctx.font = serviceFont
    service.forEach((line, index) =>
      ctx.fillText(line, padding, nominalBottom + 46 + index * 38, textWidth)
    )

    // Promo code box
    ctx.fillStyle = isDark ? '#FAF8F4' : '#FFFFFF'
    const codeWidth = Math.max(460, Math.min(textWidth, params.code.length * 19 + 48))
    ctx.fillRect(padding, codeTop, codeWidth, 88)
    ctx.strokeStyle = isDark ? '#CFB87C' : '#D4CEC2'
    ctx.lineWidth = 1.5
    ctx.strokeRect(padding, codeTop, codeWidth, 88)

    ctx.fillStyle = '#59554C'
    ctx.font = '500 15px "Golos Text Variable", sans-serif'
    ctx.fillText('Промокод', 96, codeTop + 28)

    ctx.fillStyle = '#1F1D1A'
    ctx.font = '600 30px "IBM Plex Mono", monospace'
    ctx.fillText(params.code, 96, codeTop + 68, codeWidth - 48)

    // Validity & clinic details
    ctx.fillStyle = isDark ? '#CFC6B7' : '#59554C'
    ctx.font = '500 20px "Golos Text Variable", sans-serif'
    ctx.fillText(`Действует ${params.expiresDisplay}`, padding, codeTop + 134, textWidth)
    ctx.font = conditionsFont
    conditions.forEach((line, index) =>
      ctx.fillText(line, padding, conditionsTop + index * 28, textWidth)
    )
    ctx.fillText(
      'Москва, пр-д Берёзовой Рощи, д. 10 (м. ЦСКА) · +7 499 372 27 97',
      padding,
      addressTop,
      textWidth
    )

    const link = document.createElement('a')
    link.download = `reme-certificate-${params.code.toLowerCase()}.png`
    link.href = canvas.toDataURL('image/png')
    link.click()
    return true
  } catch {
    return false
  }
}
