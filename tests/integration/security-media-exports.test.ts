import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDatabaseHandle, runDatabaseMigrations } from '../../server/db/client'
import { writeAuditLog } from '../../server/utils/audit'
import { sanitizeAndStoreImage } from '../../server/utils/media-sanitizer'
import {
  checkAuthBackoff,
  checkSpinIpRateLimit,
  recordAuthFailure,
  resetRateLimitersForTest,
} from '../../server/utils/rate-limit'

let tempDir = ''

beforeEach(() => {
  tempDir = mkdtempSync(join(tmpdir(), 'reme-wheel-sec-'))
  resetRateLimitersForTest()
})

afterEach(() => {
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true })
    tempDir = ''
  }
})

describe('Media sanitizer, rate limiting & audit PII scrubbing (AC-WHL-03, A4, A7, A13)', () => {
  it('hard-rejects raw SVG and disguised SVG before sharp, while sanitizing valid PNG to EXIF-free WebP', async () => {
    const svgBuf = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
    )
    await expect(
      sanitizeAndStoreImage(svgBuf, { uploadsDir: tempDir, originalFilename: 'malicious.svg' })
    ).rejects.toThrow('SVG_FORBIDDEN')

    await expect(
      sanitizeAndStoreImage(svgBuf, { uploadsDir: tempDir, originalFilename: 'disguised.png' })
    ).rejects.toThrow('SVG_FORBIDDEN')

    const textBuf = Buffer.from('not an image payload')
    await expect(
      sanitizeAndStoreImage(textBuf, { uploadsDir: tempDir, originalFilename: 'fake.jpg' })
    ).rejects.toThrow('UNSUPPORTED_IMAGE_TYPE')

    // Valid PNG with embedded comment/EXIF gets cleanly re-encoded to WebP with metadata stripped
    const validPng = await sharp({
      create: { width: 64, height: 64, channels: 4, background: { r: 90, g: 80, b: 55, alpha: 1 } },
    })
      .withMetadata({ exif: { IFD0: { ImageDescription: 'SECRET_GPS_TAG' } } })
      .png()
      .toBuffer()

    const stored = await sanitizeAndStoreImage(validPng, {
      uploadsDir: tempDir,
      originalFilename: 'banner.png',
    })
    expect(stored.publicPath).toMatch(/^\/uploads\/[a-f0-9]{40}\.webp$/)
    expect(stored.width).toBe(64)

    const savedBytes = readFileSync(join(tempDir, stored.filename))
    expect(savedBytes.toString('utf8')).not.toContain('SECRET_GPS_TAG')
    const meta = await sharp(savedBytes).metadata()
    expect(meta.format).toBe('webp')
    expect(meta.exif).toBeUndefined()
  })

  it('enforces per-(account + IP) progressive backoff without global admin lockout DoS (A13)', () => {
    const now = Date.now()
    for (let i = 0; i < 5; i++) {
      recordAuthFailure('admin@reme-clinic.ru', '203.0.113.50', now)
    }
    // Attacker IP is backed off
    expect(checkAuthBackoff('admin@reme-clinic.ru', '203.0.113.50', now).allowed).toBe(false)
    // Legitimate clinic admin from another IP is NEVER locked out!
    expect(checkAuthBackoff('admin@reme-clinic.ru', '198.51.100.7', now).allowed).toBe(true)
  })

  it('enforces CGNAT-safe per-IP spin sliding window (A7)', () => {
    const now = Date.now()
    expect(checkSpinIpRateLimit('192.0.2.1', 2, now).allowed).toBe(true)
    expect(checkSpinIpRateLimit('192.0.2.1', 2, now + 1000).allowed).toBe(true)
    expect(checkSpinIpRateLimit('192.0.2.1', 2, now + 2000).allowed).toBe(false)
    // Different IP unaffected
    expect(checkSpinIpRateLimit('192.0.2.2', 2, now + 2000).allowed).toBe(true)
  })

  it('automatically scrubs prohibited PII keys in audit_logs diff payloads (A4)', () => {
    const handle = createDatabaseHandle(join(tempDir, 'audit.db'))
    try {
      runDatabaseMigrations(handle)
      writeAuditLog(handle.sqlite, {
        category: 'ACCESS',
        action: 'TEST_SCRUB',
        entityType: 'lead',
        entityId: 'lead-1',
        diff: {
          canonicalPhone: '+79991234567',
          displayName: 'Анна',
          email: 'anna@example.ru',
          safeMetric: 42,
        },
      })
      const row = handle.sqlite
        .prepare("SELECT diff_json FROM audit_logs WHERE action = 'TEST_SCRUB'")
        .get() as { diff_json: string }
      expect(row.diff_json).not.toContain('+79991234567')
      expect(row.diff_json).not.toContain('Анна')
      expect(row.diff_json).not.toContain('anna@example.ru')
      expect(row.diff_json).toContain('42')
      expect(row.diff_json).toContain('[REDACTED]')
    } finally {
      handle.sqlite.close()
    }
  })
})
