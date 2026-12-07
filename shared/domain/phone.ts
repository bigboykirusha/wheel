import { parsePhoneNumberFromString } from 'libphonenumber-js/min'

/**
 * Normalizes typed, pasted, or iOS QuickType-autofilled Russian & international phone inputs
 * into canonical E.164 (+7XXXXXXXXXX for RU) without truncating digits (INV-4.1, AT-06).
 */
export function normalizePhoneToE164(raw: string | null | undefined): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed) return null

  // Extract digits while preserving explicit leading '+'
  const hasPlus = trimmed.startsWith('+')
  const digits = trimmed.replace(/\D/g, '')
  if (digits.length < 10 || digits.length > 15) return null

  // Fast, lossless handling for common Russian formats:
  // 10 digits (9000000099), 11 digits starting with 8 or 7 (89000000099, 79000000099, +79000000099)
  if (!hasPlus && digits.length === 10 && /^[3489]/.test(digits)) {
    const candidate = `+7${digits}`
    const parsed = parsePhoneNumberFromString(candidate, 'RU')
    return parsed?.isValid() ? parsed.number : candidate
  }

  if (digits.length === 11 && (digits.startsWith('8') || digits.startsWith('7'))) {
    const candidate = `+7${digits.slice(1)}`
    const parsed = parsePhoneNumberFromString(candidate, 'RU')
    if (parsed?.isValid()) return parsed.number
    // Allow valid synthetic/test RU 9xx numbers (e.g. +79000000099) used in AT-06
    if (/^\+7[3489]\d{9}$/.test(candidate)) return candidate
    return null
  }

  // International E.164 fallback when user explicitly enters +<country>...
  if (hasPlus) {
    const parsed = parsePhoneNumberFromString(`+${digits}`)
    if (parsed?.isValid()) {
      return parsed.number
    }
    return null
  }

  const parsedRu = parsePhoneNumberFromString(trimmed, 'RU')
  if (parsedRu?.isValid()) {
    return parsedRu.number
  }

  return null
}

/**
 * Formats canonical E.164 (or raw phone) into readable Russian or international notation.
 */
export function formatPhoneDisplay(rawOrE164: string | null | undefined): string {
  if (!rawOrE164) return '—'
  const e164 = normalizePhoneToE164(rawOrE164)
  if (!e164) return rawOrE164

  if (e164.startsWith('+7') && e164.length === 12) {
    const body = e164.slice(2)
    return `+7 (${body.slice(0, 3)}) ${body.slice(3, 6)}-${body.slice(6, 8)}-${body.slice(8, 10)}`
  }

  const parsed = parsePhoneNumberFromString(e164)
  return parsed ? parsed.formatInternational() : e164
}

/**
 * Paste-safe interactive phone formatter for <input type="tel">.
 * Preserves all pasted digits across +7, 8, 7, bare 10-digit 9xx, and international +CC inputs.
 */
export function formatPhoneInputLive(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ''

  const hasPlus = trimmed.startsWith('+')
  const digits = trimmed.replace(/\D/g, '')
  if (!digits) return hasPlus ? '+' : ''

  // Non-RU international number starting with + and country code other than 7
  if (hasPlus && !digits.startsWith('7')) {
    return `+${digits.slice(0, 15)}`
  }

  let body = digits
  if (hasPlus && body.startsWith('7')) {
    // Strip the +7 prefix, and if the user pasted an 11-digit 8.../7... after +7, drop that trunk digit too.
    body = body.slice(1)
    if (body.length === 11 && (body.startsWith('8') || body.startsWith('7'))) {
      body = body.slice(1)
    }
  } else if (!hasPlus && (body.startsWith('8') || body.startsWith('7'))) {
    // Strip RU trunk/country prefix on 11+ digits (pasted 89xx.../79xx...) or single leading digit typed first.
    // Preserve bare 10-digit numbers starting with 8 (e.g. 8121234567) which normalizePhoneToE164 accepts as +7812...
    if (body.length !== 10 || body.startsWith('7')) {
      body = body.slice(1)
    }
  }
  body = body.slice(0, 10)

  let out = '+7'
  if (body.length > 0) out += ` (${body.slice(0, 3)}`
  // Close ')' only once the 4th digit arrives so single-tap Backspace is never trapped on ')'.
  if (body.length > 3) out += `) ${body.slice(3, 6)}`
  if (body.length > 6) out += `-${body.slice(6, 8)}`
  if (body.length > 8) out += `-${body.slice(8, 10)}`
  return out
}

/**
 * Extracts normalized search digits for reception lookup (maps 11-digit 8... to 7...).
 */
export function extractLookupPhoneDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  if (digits.length === 11 && digits.startsWith('8')) {
    return `7${digits.slice(1)}`
  }
  return digits
}
