import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDatabaseHandle, runDatabaseMigrations } from '../../server/db/client'
import {
  MIN_AUTO_CODE_RANDOM_LENGTH,
  UNAMBIGUOUS_CODE_ALPHABET,
} from '../../shared/constants/domain'

let tempDir = ''

beforeEach(() => {
  tempDir = mkdtempSync(join(tmpdir(), 'reme-wheel-sqlite-'))
})

afterEach(() => {
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true })
    tempDir = ''
  }
})

function generateCode(prefix: string): string {
  let out = ''
  for (let i = 0; i < MIN_AUTO_CODE_RANDOM_LENGTH; i++) {
    out += UNAMBIGUOUS_CODE_ALPHABET[randomInt(0, UNAMBIGUOUS_CODE_ALPHABET.length)]
  }
  return `${prefix}${out}`
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

describe('SQLite WAL concurrency, migrations & invariants (A1, A2, A15, AT-04)', () => {
  it('applies WAL pragmas, Drizzle migrations, and append-only audit_logs triggers', () => {
    const dbPath = join(tempDir, 'pragmas.db')
    const handle = createDatabaseHandle(dbPath)
    try {
      runDatabaseMigrations(handle)

      const journalMode = handle.sqlite.pragma('journal_mode', { simple: true })
      const foreignKeys = handle.sqlite.pragma('foreign_keys', { simple: true })
      const busyTimeout = handle.sqlite.pragma('busy_timeout', { simple: true })

      expect(String(journalMode).toLowerCase()).toBe('wal')
      expect(foreignKeys).toBe(1)
      expect(busyTimeout).toBe(5000)

      const now = Date.now()
      handle.sqlite
        .prepare(
          `INSERT INTO audit_logs (category, action, entity_type, entity_id, created_at_ms)
           VALUES ('AUTH', 'TEST_EVENT', 'system', 'sys-1', ?)`
        )
        .run(now)

      expect(() =>
        handle.sqlite.prepare(`UPDATE audit_logs SET action = 'TAMPERED' WHERE id = 1`).run()
      ).toThrow(/audit_logs is append-only/)

      expect(() => handle.sqlite.prepare(`DELETE FROM audit_logs WHERE id = 1`).run()).toThrow(
        /audit_logs is append-only/
      )
    } finally {
      handle.sqlite.close()
    }
  })

  it('serializes stock_cap=1 bursts (AT-04), cross-campaign cooldown (A1), and idempotent double-tap (A2) via BEGIN IMMEDIATE', () => {
    const dbPath = join(tempDir, 'concurrency.db')
    const handle = createDatabaseHandle(dbPath)
    try {
      runDatabaseMigrations(handle)
      const now = Date.now()

      const insertCampaign = handle.sqlite.prepare(`
        INSERT INTO campaigns (id, slug, name, status, is_guaranteed_prize, cooldown_mode, cooldown_days, created_at_ms, updated_at_ms)
        VALUES (?, ?, ?, 'ACTIVE', 1, ?, ?, ?, ?)
      `)
      insertCampaign.run('cmp-a', 'campaign-a', 'Campaign A', 'CLINIC_COOLDOWN_DAYS', 30, now, now)
      insertCampaign.run('cmp-b', 'campaign-b', 'Campaign B', 'CLINIC_COOLDOWN_DAYS', 30, now, now)

      const insertSector = handle.sqlite.prepare(`
        INSERT INTO campaign_sectors (id, campaign_id, display_order, status, short_label, full_title, color_hex, prize_type, weight, stock_cap, issued_count, code_mode, code_prefix, created_at_ms, updated_at_ms)
        VALUES (?, ?, ?, 'ACTIVE', ?, ?, '#7B6F4B', 'FIXED_DISCOUNT', ?, ?, 0, 'AUTO_GENERATED', 'REME-', ?, ?)
      `)
      // Campaign A: 1 hero prize (stock=1, high weight) + 1 unlimited fallback
      insertSector.run('sec-hero', 'cmp-a', 0, '6 000 ₽', 'Скидка 6 000 ₽', 900, 1, now, now)
      insertSector.run('sec-fall', 'cmp-a', 1, '1 000 ₽', 'Скидка 1 000 ₽', 100, null, now, now)
      // Campaign B: 1 unlimited fallback
      insertSector.run('sec-b1', 'cmp-b', 0, '1 500 ₽', 'Скидка 1 500 ₽', 100, null, now, now)

      type SpinResult =
        | { ok: true; replayed: boolean; sectorId: string; code: string }
        | { ok: false; code: 'ALREADY_PARTICIPATED' }

      const runAtomicSpin = handle.sqlite.transaction(
        (campaignId: string, phone: string, idempotencyKey: string): SpinResult => {
          const idempHash = sha256(idempotencyKey)

          // A2: re-read idempotency key FIRST inside BEGIN IMMEDIATE
          const existing = handle.sqlite
            .prepare(
              `SELECT sector_id, code FROM entitlements WHERE campaign_id = ? AND idempotency_key_hash = ?`
            )
            .get(campaignId, idempHash) as { sector_id: string; code: string } | undefined
          if (existing) {
            return { ok: true, replayed: true, sectorId: existing.sector_id, code: existing.code }
          }

          // A1: atomic cross-campaign cooldown check
          const campaign = handle.sqlite
            .prepare(`SELECT cooldown_mode, cooldown_days FROM campaigns WHERE id = ?`)
            .get(campaignId) as { cooldown_mode: string; cooldown_days: number | null }

          const sameCampaignLead = handle.sqlite
            .prepare(`SELECT id FROM leads WHERE campaign_id = ? AND canonical_phone = ?`)
            .get(campaignId, phone)
          if (sameCampaignLead) {
            return { ok: false, code: 'ALREADY_PARTICIPATED' }
          }

          if (campaign.cooldown_mode === 'CLINIC_COOLDOWN_DAYS' && campaign.cooldown_days) {
            const cutoff = now - campaign.cooldown_days * 24 * 60 * 60 * 1000
            const recentClinicLead = handle.sqlite
              .prepare(`SELECT id FROM leads WHERE canonical_phone = ? AND created_at_ms >= ?`)
              .get(phone, cutoff)
            if (recentClinicLead) {
              return { ok: false, code: 'ALREADY_PARTICIPATED' }
            }
          }

          const eligible = handle.sqlite
            .prepare(
              `SELECT id, weight, code_prefix FROM campaign_sectors
               WHERE campaign_id = ? AND status = 'ACTIVE' AND (stock_cap IS NULL OR issued_count < stock_cap)
               ORDER BY display_order ASC`
            )
            .all(campaignId) as Array<{ id: string; weight: number; code_prefix: string }>

          const totalWeight = eligible.reduce((sum, s) => sum + s.weight, 0)
          let draw = randomInt(0, totalWeight)
          let chosen = eligible[eligible.length - 1]!
          for (const sec of eligible) {
            draw -= sec.weight
            if (draw < 0) {
              chosen = sec
              break
            }
          }

          handle.sqlite
            .prepare(`UPDATE campaign_sectors SET issued_count = issued_count + 1 WHERE id = ?`)
            .run(chosen.id)

          const leadId = randomUUID()
          handle.sqlite
            .prepare(
              `INSERT INTO leads (id, opaque_id, campaign_id, canonical_phone, consent_snapshot_json, marketing_consent, created_at_ms)
               VALUES (?, ?, ?, ?, '{}', 0, ?)`
            )
            .run(leadId, randomBytes(16).toString('base64url'), campaignId, phone, now)

          const code = generateCode(chosen.code_prefix)
          handle.sqlite
            .prepare(
              `INSERT INTO entitlements (id, lead_id, campaign_id, sector_id, idempotency_key_hash, idempotency_expires_at_ms, opaque_lookup_token, code, code_mode, status, expires_at_ms, terms_snapshot_json, created_at_ms)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'AUTO_GENERATED', 'ISSUED', ?, '{}', ?)`
            )
            .run(
              randomUUID(),
              leadId,
              campaignId,
              chosen.id,
              idempHash,
              now + 15 * 60 * 1000,
              randomBytes(16).toString('base64url'),
              code,
              now + 7 * 24 * 60 * 60 * 1000,
              now
            )

          return { ok: true, replayed: false, sectorId: chosen.id, code }
        }
      )

      // 1. AT-04: 25 distinct phones contend for stock_cap=1 hero prize
      const results = Array.from({ length: 25 }, (_, i) =>
        runAtomicSpin.immediate('cmp-a', `+790000000${String(i).padStart(2, '0')}`, randomUUID())
      )
      const wins = results.filter((r) => r.ok)
      const heroWins = wins.filter((r) => r.ok && r.sectorId === 'sec-hero')
      const fallbackWins = wins.filter((r) => r.ok && r.sectorId === 'sec-fall')
      expect(wins.length).toBe(25)
      expect(heroWins.length).toBe(1)
      expect(fallbackWins.length).toBe(24)

      const heroRow = handle.sqlite
        .prepare(`SELECT issued_count, stock_cap FROM campaign_sectors WHERE id = 'sec-hero'`)
        .get() as { issued_count: number; stock_cap: number }
      expect(heroRow.issued_count).toBe(1)

      // 2. A2: Double-tap with same idempotencyKey replays exact committed result
      const doubleTapKey = randomUUID()
      const firstTap = runAtomicSpin.immediate('cmp-a', '+79111111111', doubleTapKey)
      const secondTap = runAtomicSpin.immediate('cmp-a', '+79111111111', doubleTapKey)
      expect(firstTap.ok).toBe(true)
      expect(secondTap.ok).toBe(true)
      if (firstTap.ok && secondTap.ok) {
        expect(firstTap.replayed).toBe(false)
        expect(secondTap.replayed).toBe(true)
        expect(secondTap.code).toBe(firstTap.code)
      }

      // 3. A1: Same phone attempting Campaign B under 30-day clinic cooldown is blocked
      const crossCampaignAttempt = runAtomicSpin.immediate('cmp-b', '+79111111111', randomUUID())
      expect(crossCampaignAttempt).toEqual({ ok: false, code: 'ALREADY_PARTICIPATED' })
    } finally {
      handle.sqlite.close()
    }
  })
})
