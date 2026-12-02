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
  const ta = document.createElement('textarea')
  ta.value = text
  ta.setAttribute('readonly', '')
  ta.style.position = 'fixed'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  ta.select()
  let ok: boolean
  try {
    ok = document.execCommand('copy')
  } catch {
    ok = false
  }
  document.body.removeChild(ta)
  return ok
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
    canvas.height = 640
    const ctx = canvas.getContext('2d')
    if (!ctx) return false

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
    ctx.fillText('ПОДАРОЧНЫЙ СЕРТИФИКАТ', 72, 142)

    // Giant prize nominal
    ctx.fillStyle = isDark ? '#F5EFE4' : '#1F1D1A'
    ctx.font = '600 84px "Geologica Variable", "Golos Text Variable", sans-serif'
    ctx.fillText(params.nominal, 72, 258)

    // Service line
    ctx.fillStyle = isDark ? '#E8DFCF' : '#2B2823'
    ctx.font = '500 28px "Golos Text Variable", sans-serif'
    ctx.fillText(params.serviceLine.slice(0, 56), 72, 316)

    // Promo code box
    ctx.fillStyle = isDark ? '#FAF8F4' : '#FFFFFF'
    ctx.fillRect(72, 366, 460, 88)
    ctx.strokeStyle = isDark ? '#CFB87C' : '#D4CEC2'
    ctx.lineWidth = 1.5
    ctx.strokeRect(72, 366, 460, 88)

    ctx.fillStyle = '#59554C'
    ctx.font = '500 15px "Golos Text Variable", sans-serif'
    ctx.fillText('ПРОМОКОД', 96, 394)

    ctx.fillStyle = '#1F1D1A'
    ctx.font = '600 30px "IBM Plex Mono", monospace'
    ctx.fillText(params.code, 96, 434)

    // Validity & clinic details
    ctx.fillStyle = isDark ? '#CFC6B7' : '#59554C'
    ctx.font = '500 20px "Golos Text Variable", sans-serif'
    ctx.fillText(`Действует ${params.expiresDisplay}`, 72, 504)
    ctx.font = '400 17px "Golos Text Variable", sans-serif'
    ctx.fillText(params.conditionsLine.slice(0, 84), 72, 538)
    ctx.fillText('Москва, пр-д Берёзовой Рощи, д. 10 (м. ЦСКА) · +7 499 372 27 97', 72, 574)

    const link = document.createElement('a')
    link.download = `reme-certificate-${params.code.toLowerCase()}.png`
    link.href = canvas.toDataURL('image/png')
    link.click()
    return true
  } catch {
    return false
  }
}
