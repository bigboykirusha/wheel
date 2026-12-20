import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { executeAtomicSpin } from '../../server/utils/spin-engine'
import { eraseLeadsPiiAtomic } from '../../server/utils/entitlement-service'
import { recordRejection } from '../../server/utils/journeys'
import { once } from 'node:events'
import { Worker } from 'node:worker_threads'
import type { SpinEngineInput, SpinEngineResult } from '../../server/utils/spin-engine'
import type { holdPrize } from '../../server/utils/spin-holds'
import type { redeemEntitlementAtomic } from '../../server/utils/entitlement-service'
import { createTestDb, seedActiveCampaign } from './campaign-fixture'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  openProductionDatabase,
  createDatabaseHandle,
  runDatabaseMigrations,
} from '../../server/db/client'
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

it('opens only pre-provisioned production databases', () => {
  const path = join(tempDir, 'production.db')
  expect(() => openProductionDatabase(path)).toThrow()
  const empty = createDatabaseHandle(path)
  empty.sqlite.close()
  expect(() => openProductionDatabase(path)).toThrow()
  const migrated = createTestDb(path)
  migrated.sqlite.close()
  const running = openProductionDatabase(path)
  running.sqlite.exec('DROP TRIGGER trg_audit_logs_no_delete')
  running.sqlite.close()
  expect(() => openProductionDatabase(path)).toThrow(/not ready/)
})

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

  it('upgrades 0002 with free text and an old outbox atomically and preserves the append-only journal', () => {
    const meta = join(tempDir, 'meta')
    mkdirSync(meta)
    const journal = JSON.parse(readFileSync('drizzle/meta/_journal.json', 'utf8'))
    journal.entries = journal.entries.slice(0, 3)
    for (const entry of journal.entries)
      copyFileSync('drizzle/' + entry.tag + '.sql', join(tempDir, entry.tag + '.sql'))
    writeFileSync(join(meta, '_journal.json'), JSON.stringify(journal))
    const h = createTestDb(':memory:', tempDir)
    const db = h.sqlite
    try {
      seedActiveCampaign(h)
      db.exec(`INSERT OR IGNORE INTO clinic_settings(id,updated_at_ms) VALUES(1,1);
        UPDATE clinic_settings SET telegram_include_pii=0, telegram_include_utm=0, data_retention_days=90;
        UPDATE campaigns SET appearance_config_json='{"pageLayout":"wheel_first"}';
        INSERT INTO audit_logs(category,action,entity_type,entity_id,reason,diff_json,created_at_ms)
          VALUES('ENTITLEMENT','VOID','entitlement','e','legacy-private','{"data":{"note":"legacy-private"}}',101);
        INSERT INTO campaign_events(campaign_id,event_type,session_hash,utm_source,utm_campaign,created_at_ms)
          VALUES('cmp-1','wheel_open','legacy-private','legacy-private','legacy-private',101);
        INSERT INTO leads(id,opaque_id,campaign_id,canonical_phone,follow_up_note,consent_snapshot_json,marketing_consent,created_at_ms)
          VALUES('l','opaque','cmp-1','+79001111111','legacy-private','{}',1,101);
        INSERT INTO entitlements(id,lead_id,campaign_id,sector_id,idempotency_key_hash,idempotency_expires_at_ms,opaque_lookup_token,code,code_mode,status,expires_at_ms,terms_snapshot_json,redemption_note,void_reason,created_at_ms)
          VALUES('e','l','cmp-1','cmp-1-fall','key',102,'lookup','REME-00000001','AUTO_GENERATED','VOIDED',105,'{}','legacy-private','legacy-private',101);
        INSERT INTO telegram_deliveries(id,event_type,lead_id,campaign_id,chat_id,payload_text,next_attempt_at_ms,created_at_ms,updated_at_ms)
          VALUES('d','LEAD_WON','l','cmp-1','1','legacy-private',101,101,101);
        CREATE TRIGGER inject_migration_failure BEFORE UPDATE ON telegram_deliveries BEGIN SELECT RAISE(ABORT,'fail upgrade'); END;`)
      expect(() => runDatabaseMigrations(h)).toThrow()
      expect(db.prepare('SELECT reason FROM audit_logs').pluck().get()).toBe('legacy-private')
      expect(() => db.exec('UPDATE audit_logs SET reason=NULL')).toThrow(/append-only/)
      db.exec('DROP TRIGGER inject_migration_failure')
      runDatabaseMigrations(h)
      runDatabaseMigrations(h)
      for (const table of [
        'audit_logs',
        'campaign_events',
        'leads',
        'entitlements',
        'telegram_deliveries',
      ])
        expect(JSON.stringify(db.prepare('SELECT * FROM ' + table).all()), table).not.toContain(
          'legacy-private'
        )
      expect(db.prepare('SELECT action,created_at_ms FROM audit_logs WHERE id=1').get()).toEqual({
        action: 'VOID',
        created_at_ms: 101,
      })
      expect(
        db.prepare("SELECT count(*) FROM audit_logs WHERE action='PRIVACY_MIGRATION'").pluck().get()
      ).toBe(1)
      expect(db.prepare('SELECT status FROM telegram_deliveries').pluck().get()).toBe('CANCELLED')
      expect(db.prepare('SELECT marketing_consent FROM leads').pluck().get()).toBe(0)
      expect(db.prepare('SELECT data_retention_days FROM clinic_settings').pluck().get()).toBe(90)
      expect(
        db
          .prepare("SELECT json_extract(appearance_config_json,'$.pageLayout') FROM campaigns")
          .pluck()
          .get()
      ).toBe('spin_first')
      expect(() => db.exec('DELETE FROM audit_logs')).toThrow(/append-only/)
      expect(() => db.exec('UPDATE audit_logs SET reason=NULL')).toThrow(/append-only/)
      expect(db.pragma('integrity_check', { simple: true })).toBe('ok')
      expect(db.pragma('foreign_key_check')).toEqual([])
    } finally {
      db.close()
    }
  })

  it('reapplies newer erasures to an offline restore without touching the source', async () => {
    const live = join(tempDir, 'source.db')
    const stage = join(tempDir, 'private-backup.db')
    const oldest = join(tempDir, 'before-leads.db')
    const handle = createTestDb(live)
    const db = handle.sqlite
    const script = fileURLToPath(new URL('../../scripts/restore-erasures.mjs', import.meta.url))
    try {
      seedActiveCampaign(handle)
      db.prepare(
        'INSERT INTO session(id,token,user_id,created_at,updated_at,expires_at) VALUES (?,?,?,?,?,?)'
      ).run('staff', randomUUID(), 'u-admin', Date.now(), Date.now(), Date.now() + 3600000)
      await db.backup(oldest)
      for (const phone of ['+79160000001', '+79160000002', '+79160000003', '+79160000004']) {
        const issued = executeAtomicSpin(db, {
          campaignSlug: 'bellarti-test',
          canonicalPhone: phone,
          idempotencyKey: randomUUID(),
          pdnConsent: true,
          clientIp: '127.0.0.1',
          userAgent: 'Test',
        })
        expect(issued.ok).toBe(true)
      }
      await db.backup(stage)
      db.exec(`
        UPDATE entitlements SET status='REDEEMED', redeemed_at_ms=123, redeemed_by_user_id='u-admin'
        WHERE lead_id=(SELECT id FROM leads WHERE canonical_phone='+79160000003');
        UPDATE entitlements SET status='VOIDED', voided_at_ms=456
        WHERE lead_id=(SELECT id FROM leads WHERE canonical_phone='+79160000004');
      `)
      db.prepare('DELETE FROM session').run()
      const id = db
        .prepare('SELECT id FROM leads WHERE canonical_phone=?')
        .pluck()
        .get('+79160000001') as string
      eraseLeadsPiiAtomic(db, { leadIds: [id], actorRole: 'system', actorUserId: null })
      const auditCount = () => db.prepare('SELECT count(*) FROM audit_logs').pluck().get()
      const before = auditCount()
      const run = (dest: string, source = live) =>
        execFileSync(process.execPath, [script, dest, source], { stdio: 'pipe' })
      expect(() => run(live)).toThrow()
      // The wrong source has neither the certificates nor retained evidence.
      expect(() => run(stage, oldest)).toThrow(/Unverified certificates in archive/)
      // A first restore to a date before signup must not lose the erasure for the second restore.
      run(oldest)
      run(oldest)
      const emptyCopy = createDatabaseHandle(oldest).sqlite
      try {
        expect(emptyCopy.prepare('SELECT count(*) FROM leads').pluck().get()).toBe(0)
        expect(emptyCopy.prepare('SELECT count(*) FROM session').pluck().get()).toBe(0)
        const states = emptyCopy
          .prepare("SELECT diff_json FROM audit_logs WHERE action='RESTORE_RIGHT_RETAINED'")
          .pluck()
          .all() as string[]
        expect(states).toHaveLength(4)
        for (const state of states) {
          expect(state).not.toMatch(/code|phone|token|note|reason|791600000/i)
        }
        expect(
          emptyCopy
            .prepare("SELECT entity_id FROM audit_logs WHERE action='DSAR_ERASE_RETAINED'")
            .pluck()
            .all()
        ).toEqual([id])
      } finally {
        emptyCopy.close()
      }
      run(stage, oldest)
      run(stage, oldest)
      expect(auditCount()).toBe(before)
      const copy = createDatabaseHandle(stage).sqlite
      try {
        expect(copy.prepare('SELECT count(*) FROM session').pluck().get()).toBe(0)
        expect(
          copy.prepare('SELECT canonical_phone FROM leads WHERE id=?').pluck().get(id)
        ).toBeNull()
        expect(
          copy
            .prepare('SELECT status,recovery_token_hash FROM entitlements WHERE lead_id=?')
            .get(id)
        ).toEqual({ status: 'VOIDED', recovery_token_hash: null })
        expect(
          copy.prepare("SELECT count(*) FROM audit_logs WHERE action='DSAR_ERASE'").pluck().get()
        ).toBe(1)
        expect(
          copy
            .prepare(
              "SELECT count(*) FROM telegram_deliveries WHERE lead_id=? AND status='PENDING'"
            )
            .pluck()
            .get(id)
        ).toBe(0)
        expect(
          copy
            .prepare(
              `SELECT canonical_phone,status FROM leads l JOIN entitlements e ON l.id=e.lead_id
          WHERE l.id!=? ORDER BY canonical_phone`
            )
            .all(id)
        ).toEqual([
          { canonical_phone: '+79160000002', status: 'ISSUED' },
          { canonical_phone: '+79160000003', status: 'REDEEMED' },
          { canonical_phone: '+79160000004', status: 'VOIDED' },
        ])
        expect(copy.pragma('foreign_key_check')).toEqual([])
      } finally {
        copy.close()
      }
    } finally {
      db.close()
    }
  }, 30000)

  it('does not roll back staff access, calls, redemptions or the outbox when an archive is installed', async () => {
    const live = join(tempDir, 'current.db')
    const stage = join(tempDir, 'old.db')
    const handle = createTestDb(live)
    const db = handle.sqlite
    const script = fileURLToPath(new URL('../../scripts/restore-erasures.mjs', import.meta.url))
    try {
      seedActiveCampaign(handle)
      const issue = (phone: string) => {
        const result = executeAtomicSpin(db, {
          campaignSlug: 'bellarti-test',
          canonicalPhone: phone,
          idempotencyKey: randomUUID(),
          pdnConsent: true,
          clientIp: '127.0.0.1',
          userAgent: 'test',
        })
        if (!result.ok) throw Error(result.message)
        return result.entitlement.id
      }
      const beforeIssue = join(tempDir, 'before-issue.db')
      await db.backup(beforeIssue)
      const redeemed = issue('+79160000005')
      const voided = issue('+79160000006')
      const reversed = issue('+79160000007')
      const redeemedAt = Date.now()
      db.prepare(
        "UPDATE entitlements SET status='REDEEMED',redeemed_at_ms=?,redeemed_by_user_id='u-admin' WHERE id=?"
      ).run(redeemedAt, reversed)
      db.exec(`
        INSERT INTO account(id,account_id,user_id,provider_id,password,created_at,updated_at)
          VALUES('admin','u-admin','u-admin','credential','previous',1,1);
        UPDATE leads SET marketing_consent=1,consent_snapshot_json=json_set(consent_snapshot_json,'$.marketingAccepted',json('true'));
        INSERT INTO spin_holds(token_hash,campaign_id,revision,sector_id,landing,expires_ms)
          VALUES('synthetic','cmp-1',1,'cmp-1-fall',0.5,4102444800000);
        INSERT INTO gift_links(hold_hash,start_hash,channel,account_hash,context_json,recovery_hash,created_ms)
          VALUES('synthetic','start','telegram','account','{}','recovery',1);
        INSERT INTO gift_deliveries(lead_id,account_hash,channel,recipient,next_ms)
          SELECT id,'account','telegram','7654321',0 FROM leads WHERE canonical_phone='+79160000007';
      `)
      await db.backup(stage)
      const second = join(tempDir, 'second.db')
      await db.backup(second)
      const extended = redeemedAt + 60 * 86400000
      db.prepare(
        "UPDATE entitlements SET status='ISSUED',redeemed_at_ms=NULL,redeemed_by_user_id=NULL,expires_at_ms=? WHERE id=?"
      ).run(extended, reversed)
      db.prepare(
        "INSERT INTO audit_logs(category,action,entity_type,entity_id,diff_json,created_at_ms) VALUES('ENTITLEMENT','UNREDEEMED','entitlement',?,?,?)"
      ).run(reversed, JSON.stringify({ prevRedeemedAtMs: redeemedAt }), redeemedAt + 1)
      db.exec(`
        UPDATE account SET password='current' WHERE id='admin';
        UPDATE user SET is_active=0 WHERE id='u-rec';
        UPDATE clinic_settings SET data_retention_days=90,telegram_enabled=0,telegram_chat_ids_json='[]',
          clinic_ip_allowlist='127.0.0.1';
        UPDATE leads SET marketing_consent=0 WHERE canonical_phone='+79160000007';
        UPDATE leads SET contact_attempts=3 WHERE canonical_phone='+79160000005';
        UPDATE telegram_deliveries SET status='SENT';
      `)
      db.prepare(
        "UPDATE entitlements SET status='REDEEMED', redeemed_at_ms=?, redeemed_by_user_id='u-admin' WHERE id=?"
      ).run(Date.now(), redeemed)
      db.prepare("UPDATE entitlements SET status='VOIDED', voided_at_ms=? WHERE id=?").run(
        Date.now(),
        voided
      )
      issue('+79160000008')
      execFileSync(process.execPath, [script, stage, live], { stdio: 'pipe' })
      const restored = createDatabaseHandle(stage).sqlite
      try {
        expect(
          restored
            .prepare(
              'SELECT status,expires_at_ms,redeemed_at_ms,redeemed_by_user_id FROM entitlements WHERE id=?'
            )
            .get(reversed)
        ).toEqual({
          status: 'ISSUED',
          expires_at_ms: extended,
          redeemed_at_ms: null,
          redeemed_by_user_id: null,
        })
        // A snapshot with no leads must still preserve evidence of a legitimate undo.
        execFileSync(process.execPath, [script, beforeIssue, stage], { stdio: 'pipe' })
        execFileSync(process.execPath, [script, second, beforeIssue], { stdio: 'pipe' })
        const again = createDatabaseHandle(second).sqlite
        try {
          expect(
            again.prepare('SELECT count(*) FROM leads WHERE marketing_consent=1').pluck().get()
          ).toBe(0)
          expect(
            again.prepare('SELECT status FROM entitlements WHERE id=?').pluck().get(redeemed)
          ).toBe('REDEEMED')
          expect(
            again.prepare('SELECT status FROM entitlements WHERE id=?').pluck().get(voided)
          ).toBe('VOIDED')
          expect(
            again.prepare('SELECT status,expires_at_ms FROM entitlements WHERE id=?').get(reversed)
          ).toEqual({ status: 'ISSUED', expires_at_ms: extended })
          expect(
            again
              .prepare(
                "SELECT COUNT(*) FROM audit_logs WHERE action='RESTORE_UNREDEEMED' AND entity_id=?"
              )
              .pluck()
              .get(reversed)
          ).toBe(1)
        } finally {
          again.close()
        }
        expect(restored.prepare('SELECT password FROM account').pluck().get()).toBe('current')
        expect(restored.prepare("SELECT is_active FROM user WHERE id='u-rec'").pluck().get()).toBe(
          0
        )
        expect(restored.prepare('SELECT * FROM clinic_settings').get()).toMatchObject({
          data_retention_days: 90,
          telegram_enabled: 0,
          clinic_ip_allowlist: '127.0.0.1',
        })
        expect(
          restored
            .prepare("SELECT 1 FROM telegram_deliveries WHERE status IN ('PENDING','FAILED')")
            .get()
        ).toBeUndefined()
        expect(
          restored
            .prepare(
              'SELECT 1 FROM entitlements WHERE recovery_token_hash IS NOT NULL OR idempotency_expires_at_ms>0'
            )
            .get()
        ).toBeUndefined()
        expect(restored.prepare('SELECT 1 FROM spin_holds').get()).toBeUndefined()
        // A snapshot never resends a queued messenger gift or revives a chat link.
        expect(restored.prepare('SELECT 1 FROM gift_links').get()).toBeUndefined()
        expect(
          restored.prepare('SELECT 1 FROM gift_deliveries WHERE recipient IS NOT NULL').get()
        ).toBeUndefined()
        expect(
          restored
            .prepare(
              "SELECT 1 FROM leads WHERE marketing_consent=1 AND canonical_phone IN ('+79160000005','+79160000007')"
            )
            .get()
        ).toBeUndefined()
        expect(
          restored.prepare('SELECT status FROM entitlements WHERE id=?').pluck().get(redeemed)
        ).toBe('REDEEMED')
        expect(
          restored.prepare('SELECT status FROM entitlements WHERE id=?').pluck().get(voided)
        ).toBe('VOIDED')
        expect(restored.prepare('SELECT status FROM campaigns').pluck().get()).toBe('PAUSED')
        expect(restored.prepare('SELECT COUNT(*) FROM leads').pluck().get()).toBe(3)
        expect(db.prepare('SELECT COUNT(*) FROM leads').pluck().get()).toBe(4)
        expect(db.prepare('SELECT status FROM campaigns').pluck().get()).toBe('ACTIVE')
        expect(restored.pragma('foreign_key_check')).toEqual([])
      } finally {
        restored.close()
      }
    } finally {
      db.close()
    }
  }, 20000)

  it('serializes draws, last reservations and AT-14 redemption from separate connections', async () => {
    const path = join(tempDir, 'race.db')
    const h = createTestDb(path)
    const workers: Worker[] = []
    try {
      seedActiveCampaign(h, {
        isGuaranteed: false,
        sectors: [{ id: 'only', weight: 1, stockCap: 1, shortLabel: 'Подарок' }],
      })
      for (const slug of ['first', 'second'])
        seedActiveCampaign(h, {
          slug,
          id: slug,
          cooldownMode: 'CLINIC_COOLDOWN_DAYS',
          cooldownDays: 14,
        })
      await Promise.all(
        [0, 1].map(async () => {
          const worker = new Worker(new URL('./spin-worker.mjs', import.meta.url), {
            workerData: path,
          })
          workers.push(worker)
          expect(await once(worker, 'message')).toEqual(['ready'])
        })
      )
      const input = (campaignSlug: string, canonicalPhone: string): SpinEngineInput => ({
        campaignSlug,
        canonicalPhone,
        idempotencyKey: randomUUID(),
        pdnConsent: true,
        clientIp: '127.0.0.1',
        userAgent: 'Integration',
      })
      type Operation =
        | SpinEngineInput
        | { hold: Parameters<typeof holdPrize>[1] }
        | { redeem: Parameters<typeof redeemEntitlementAtomic>[1] }
      const runPair = (a: Operation, b: Operation) =>
        Promise.all(
          workers.map(async (w, i) => {
            const result = once(w, 'message')
            w.postMessage(i ? b : a)
            return (await result)[0] as unknown
          })
        )
      const race = (a: SpinEngineInput, b: SpinEngineInput) =>
        runPair(a, b) as Promise<SpinEngineResult[]>
      const last = await race(
        input('bellarti-test', '+79160000001'),
        input('bellarti-test', '+79160000002')
      )
      expect(last.filter((r) => r.ok)).toHaveLength(1)
      expect(last.find((r) => !r.ok)).toMatchObject({ code: 'CAMPAIGN_EXHAUSTED' })
      expect(
        h.sqlite.prepare("SELECT issued_count FROM campaign_sectors WHERE id='only'").pluck().get()
      ).toBe(1)
      const first = input('first', '+79160000003')
      const twice = await race(first, first)
      expect(twice.filter((r) => r.ok && r.replayed)).toHaveLength(1)
      expect(twice.filter((r) => r.ok && !r.replayed)).toHaveLength(1)
      expect(new Set(twice.map((r) => r.ok && r.entitlement.code)).size).toBe(1)
      const cross = await race(input('first', '+79160000004'), input('second', '+79160000004'))
      expect(cross.filter((r) => r.ok)).toHaveLength(1)
      expect(cross.find((r) => !r.ok)).toMatchObject({ code: 'ALREADY_PARTICIPATED' })
      expect(h.sqlite.prepare('SELECT COUNT(*) FROM entitlements').pluck().get()).toBe(3)

      const issued = last.find((r) => r.ok)
      if (!issued) throw Error('Missing certificate for concurrent redemption')
      const entitlementId = issued.entitlement.id
      const redeemed = await runPair(
        { redeem: { entitlementId, actorUserId: 'u-rec', actorRole: 'reception' } },
        { redeem: { entitlementId, actorUserId: 'u-admin', actorRole: 'admin_marketer' } }
      )
      expect(redeemed).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ ok: true }),
          expect.objectContaining({ ok: false, code: 'ALREADY_REDEEMED' }),
        ])
      )
      expect(
        h.sqlite
          .prepare("SELECT count(*) FROM audit_logs WHERE entity_id=? AND action='REDEEMED'")
          .pluck()
          .get(entitlementId)
      ).toBe(1)
      expect(
        h.sqlite.prepare('SELECT status FROM entitlements WHERE id=?').pluck().get(entitlementId)
      ).toBe('REDEEMED')

      seedActiveCampaign(h, {
        id: 'hold',
        slug: 'last-hold',
        isGuaranteed: false,
        sectors: [{ id: 'reserved', weight: 1, stockCap: 1, shortLabel: 'Подарок' }],
      })
      h.sqlite
        .prepare("UPDATE campaigns SET appearance_config_json=? WHERE id='hold'")
        .run(JSON.stringify({ pageLayout: 'spin_first' }))
      const reserve = () => ({
        hold: { slug: 'last-hold', action: 'draw' as const, revision: 1, journey: randomUUID() },
      })
      const held = await runPair(reserve(), reserve())
      expect(held).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ ok: true }),
          expect.objectContaining({ ok: false, code: 'BUSY' }),
        ])
      )
      expect(
        h.sqlite.prepare("SELECT count(*) FROM spin_holds WHERE sector_id='reserved'").pluck().get()
      ).toBe(1)
      expect(
        h.sqlite
          .prepare("SELECT issued_count FROM campaign_sectors WHERE id='reserved'")
          .pluck()
          .get()
      ).toBe(0)
      expect(h.sqlite.pragma('foreign_key_check')).toEqual([])
      expect(h.sqlite.pragma('integrity_check', { simple: true })).toBe('ok')
      await Promise.all(
        workers.map(async (worker) => {
          const exit = once(worker, 'exit')
          worker.postMessage(null)
          await exit
        })
      )
    } finally {
      await Promise.all(workers.map((worker) => worker.terminate()))
      h.sqlite.close()
    }
  }, 30000)

  it('AT-04: 25 concurrent connections take the last 6 000 ₽ once and all others get the fallback', async () => {
    const path = join(tempDir, 'at04.db')
    const h = createTestDb(path)
    const workers: Worker[] = []
    try {
      // The default fixture: a 6 000 ₽ hero with stock 1 and weight 900, an unlimited fallback.
      seedActiveCampaign(h)
      await Promise.all(
        Array.from({ length: 25 }, async () => {
          const worker = new Worker(new URL('./spin-worker.mjs', import.meta.url), {
            workerData: path,
          })
          workers.push(worker)
          expect(await once(worker, 'message')).toEqual(['ready'])
        })
      )
      const results = await Promise.all(
        workers.map(async (worker, i) => {
          const reply = once(worker, 'message')
          worker.postMessage({
            campaignSlug: 'bellarti-test',
            canonicalPhone: `+791600001${String(i).padStart(2, '0')}`,
            idempotencyKey: randomUUID(),
            pdnConsent: true,
            clientIp: '127.0.0.1',
            userAgent: 'Integration',
          } satisfies SpinEngineInput)
          return (await reply)[0] as SpinEngineResult
        })
      )
      expect(results.filter((r) => !r.ok)).toEqual([])
      const sectors = results.map((r) => r.ok && r.winningSectorId)
      expect(sectors.filter((s) => s === 'cmp-1-hero')).toHaveLength(1)
      expect(sectors.filter((s) => s === 'cmp-1-fall')).toHaveLength(24)
      expect(new Set(results.map((r) => r.ok && r.entitlement.code)).size).toBe(25)
      expect(
        h.sqlite.prepare('SELECT id, issued_count FROM campaign_sectors ORDER BY id').all()
      ).toEqual([
        { id: 'cmp-1-fall', issued_count: 24 },
        { id: 'cmp-1-hero', issued_count: 1 },
      ])
      expect(h.sqlite.pragma('integrity_check', { simple: true })).toBe('ok')
    } finally {
      await Promise.all(workers.map((worker) => worker.terminate()))
      h.sqlite.close()
    }
  }, 60000)

  it('answers a calm 503 when another writer holds the lock past busy_timeout, and writes nothing', () => {
    const path = join(tempDir, 'busy.db')
    const h = createTestDb(path)
    const blocker = createDatabaseHandle(path).sqlite
    try {
      seedActiveCampaign(h)
      h.sqlite.pragma('busy_timeout = 50')
      blocker.exec('BEGIN IMMEDIATE')
      const result = executeAtomicSpin(h.sqlite, {
        campaignSlug: 'bellarti-test',
        canonicalPhone: '+79160000201',
        idempotencyKey: randomUUID(),
        pdnConsent: true,
        clientIp: '127.0.0.1',
        userAgent: 'Integration',
      })
      expect(result).toMatchObject({ ok: false, statusCode: 503, code: 'SERVICE_BUSY' })
      // Funnel bookkeeping for any refusal never turns a busy database into a 500.
      expect(() =>
        recordRejection(h.sqlite, 'bellarti-test', randomUUID(), 'CAMPAIGN_PAUSED')
      ).not.toThrow()
      blocker.exec('ROLLBACK')
      expect(h.sqlite.prepare('SELECT COUNT(*) FROM leads').pluck().get()).toBe(0)
      expect(h.sqlite.prepare('SELECT COUNT(*) FROM entitlements').pluck().get()).toBe(0)
    } finally {
      blocker.close()
      h.sqlite.close()
    }
  })
})
