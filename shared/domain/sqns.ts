export const DEFAULT_SQNS_BOOKING_URL = 'https://app3.sqns.ru/booking/booking?orgid=15452'

/**
 * Safely appends utm_source=wheel_<slug> to an SQNS booking URL (preserving post-hash routes
 * such as #/combo/123?utm_source=wheel_bellarti) and rejects non-HTTP(S) schemes.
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

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return DEFAULT_SQNS_BOOKING_URL
  }

  const safeSlug = campaignSlug.replace(/[^a-z0-9_-]/gi, '').slice(0, 64)
  if (!safeSlug) return parsed.toString()

  const utmValue = `wheel_${safeSlug}`

  // SQNS uses hash-based routes (#/combo/...); preserve post-hash utm_source cleanly
  if (parsed.hash && parsed.hash.startsWith('#/')) {
    const hashBody = parsed.hash.slice(1)
    const qIdx = hashBody.indexOf('?')
    const hashPath = qIdx >= 0 ? hashBody.slice(0, qIdx) : hashBody
    const hashParams = new URLSearchParams(qIdx >= 0 ? hashBody.slice(qIdx + 1) : '')
    if (!hashParams.has('utm_source')) {
      hashParams.set('utm_source', utmValue)
    }
    const qs = hashParams.toString()
    parsed.hash = `#${hashPath}${qs ? `?${qs}` : ''}`
    return parsed.toString()
  }

  if (!parsed.searchParams.has('utm_source')) {
    parsed.searchParams.set('utm_source', utmValue)
  }
  return parsed.toString()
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
