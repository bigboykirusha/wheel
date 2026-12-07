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
