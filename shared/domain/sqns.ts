export const DEFAULT_SQNS_BOOKING_URL = 'https://app3.sqns.ru/booking/booking?orgid=15452'

/**
 * Safely appends utm_source=wheel_<slug> to an SQNS booking URL (preserving post-hash routes
 * such as #/combo/123?utm_source=wheel_bellarti) and restricts the destination to SQNS.
 */
export function buildSqnsBookingUrl(
  rawUrl: string | null | undefined,
  campaignSlug: string
): string {
  const candidate = (rawUrl || '').trim() || DEFAULT_SQNS_BOOKING_URL
  let parsed: URL
  try {
    parsed = new URL(candidate)
  } catch {
    return DEFAULT_SQNS_BOOKING_URL
  }

  if (!isSqnsUrl(candidate)) {
    return DEFAULT_SQNS_BOOKING_URL
  }

  const safeSlug = campaignSlug.replace(/[^a-z0-9_-]/gi, '').slice(0, 64)
  if (!safeSlug) return parsed.toString()

  return setBookingParam(parsed, 'utm_source', `wheel_${safeSlug}`, false)
}

/**
 * Sets one query parameter on an SQNS booking URL. SQNS routes live after the hash
 * (#/combo/123?utm_source=...), so a hash route takes the parameter inside it.
 */
function setBookingParam(parsed: URL, key: string, value: string, overwrite: boolean): string {
  if (parsed.hash && parsed.hash.startsWith('#/')) {
    const hashBody = parsed.hash.slice(1)
    const qIdx = hashBody.indexOf('?')
    const hashPath = qIdx >= 0 ? hashBody.slice(0, qIdx) : hashBody
    const hashParams = new URLSearchParams(qIdx >= 0 ? hashBody.slice(qIdx + 1) : '')
    if (overwrite || !hashParams.has(key)) hashParams.set(key, value)
    const qs = hashParams.toString()
    parsed.hash = `#${hashPath}${qs ? `?${qs}` : ''}`
    return parsed.toString()
  }
  if (overwrite || !parsed.searchParams.has(key)) parsed.searchParams.set(key, value)
  return parsed.toString()
}

export function isSqnsUrl(raw: string): boolean {
  try {
    const url = new URL(raw)
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.port &&
      /(^|\.)sqns\.ru$/.test(url.hostname)
    )
  } catch {
    return false
  }
}

export function isSafeHttpUrl(url: string | null | undefined): boolean {
  if (!url) return false
  try {
    const parsed = new URL(url.trim())
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}
