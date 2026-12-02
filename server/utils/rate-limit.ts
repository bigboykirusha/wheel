/**
 * Zero-cost in-memory rate limiters aligned with A7 (CGNAT-safe spin limit)
 * and A13 (per-(account + IP) progressive auth backoff — never global admin DoS lock).
 */

interface SlidingEntry {
  timestamps: number[]
}

const spinBuckets = new Map<string, SlidingEntry>()
const SPIN_WINDOW_MS = 60 * 60 * 1000 // 1 hour

export function checkSpinIpRateLimit(
  ip: string,
  maxPerHour: number,
  nowMs: number = Date.now()
): { allowed: boolean; retryAfterSec: number; remaining: number } {
  const cutoff = nowMs - SPIN_WINDOW_MS
  let entry = spinBuckets.get(ip)
  if (!entry) {
    entry = { timestamps: [] }
    spinBuckets.set(ip, entry)
  }

  entry.timestamps = entry.timestamps.filter((ts) => ts > cutoff)

  if (entry.timestamps.length >= maxPerHour) {
    const oldest = entry.timestamps[0] ?? nowMs
    const retryAfterSec = Math.max(1, Math.ceil((oldest + SPIN_WINDOW_MS - nowMs) / 1000))
    return { allowed: false, retryAfterSec, remaining: 0 }
  }

  entry.timestamps.push(nowMs)

  // Opportunistic memory cleanup for stale keys
  if (spinBuckets.size > 5000) {
    for (const [key, val] of spinBuckets.entries()) {
      if (
        val.timestamps.length === 0 ||
        (val.timestamps[val.timestamps.length - 1] ?? 0) <= cutoff
      ) {
        spinBuckets.delete(key)
      }
    }
  }

  return {
    allowed: true,
    retryAfterSec: 0,
    remaining: Math.max(0, maxPerHour - entry.timestamps.length),
  }
}

interface AuthBackoffEntry {
  failures: number
  lockedUntilMs: number
  lastAttemptMs: number
}

const authBackoffMap = new Map<string, AuthBackoffEntry>()
const AUTH_BACKOFF_SCHEDULE_SEC = [0, 0, 0, 0, 15, 30, 60, 120, 300, 900] as const

function authKey(accountIdOrEmail: string, ip: string): string {
  return `${accountIdOrEmail.trim().toLowerCase()}|${ip.trim()}`
}

/**
 * Checks per-(account + IP) progressive backoff (A13).
 * Never locks out an account from another legitimate IP.
 */
export function checkAuthBackoff(
  accountKey: string,
  ip: string,
  nowMs: number = Date.now()
): { allowed: boolean; retryAfterSec: number } {
  const entry = authBackoffMap.get(authKey(accountKey, ip))
  if (!entry) return { allowed: true, retryAfterSec: 0 }
  if (nowMs - entry.lastAttemptMs > 60 * 60 * 1000) {
    authBackoffMap.delete(authKey(accountKey, ip))
    return { allowed: true, retryAfterSec: 0 }
  }
  if (entry.lockedUntilMs > nowMs) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.lockedUntilMs - nowMs) / 1000)),
    }
  }
  return { allowed: true, retryAfterSec: 0 }
}

export function recordAuthFailure(
  accountKey: string,
  ip: string,
  nowMs: number = Date.now()
): void {
  const k = authKey(accountKey, ip)
  const existing = authBackoffMap.get(k)
  const failures = (existing?.failures ?? 0) + 1
  const idx = Math.min(failures - 1, AUTH_BACKOFF_SCHEDULE_SEC.length - 1)
  const delaySec = AUTH_BACKOFF_SCHEDULE_SEC[idx] ?? 900
  authBackoffMap.set(k, {
    failures,
    lockedUntilMs: delaySec > 0 ? nowMs + delaySec * 1000 : 0,
    lastAttemptMs: nowMs,
  })
}

export function clearAuthBackoff(accountKey: string, ip: string): void {
  authBackoffMap.delete(authKey(accountKey, ip))
}

export function resetRateLimitersForTest(): void {
  spinBuckets.clear()
  authBackoffMap.clear()
}
