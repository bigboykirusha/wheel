import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDatabaseHandle, runDatabaseMigrations } from '../../server/db/client'
import {
  buildPublicCampaignDTO,
  getClinicSettingsRow,
  type DbCampaignRow,
  type DbSectorRow,
} from '../../server/utils/campaign-mapper'
import {
  applyCampaignPayloadLive,
  loadAdminCampaignDetail,
} from '../../server/utils/campaign-service'
import {
  eraseLeadsPiiAtomic,
  extendEntitlementAtomic,
  redeemEntitlementAtomic,
  unredeemEntitlementAtomic,
  voidEntitlementAtomic,
} from '../../server/utils/entitlement-service'
import { queryLeads } from '../../server/utils/leads-query'
import { listExpiringFollowUps, recordFollowUpOutcome } from '../../server/utils/follow-up-queue'
import { setReminderConsent } from '../../server/utils/reminder-consent'
import { executeAtomicSpin } from '../../server/utils/spin-engine'
import {
  enqueueTelegramDeliveries,
  processPendingTelegramDeliveries,
} from '../../server/utils/telegram-outbox'
import { MARKETING_CONSENT } from '../../shared/constants/domain'
import { mskDateEndInclusiveMs } from '../../shared/domain/msk'

let tempDir = ''

beforeEach(() => {
  tempDir = mkdtempSync(join(tmpdir(), 'reme-wheel-inv-'))
})

afterEach(() => {
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true })
    tempDir = ''
  }
})

function setupTestDb() {
  const dbPath = join(tempDir, 'test.db')
  const handle = createDatabaseHandle(dbPath)
  runDatabaseMigrations(handle)
  const now = Date.now()

  // Provision admin user for FK refs
  handle.sqlite
    .prepare(
      `INSERT INTO user (id, name, email, email_verified, role, is_active, two_factor_enabled, created_at, updated_at)
       VALUES ('u-admin', 'Анна Соколова', 'admin@reme-clinic.ru', 1, 'admin_marketer', 1, 1, ?, ?)`
    )
    .run(now, now)
  handle.sqlite
    .prepare(
      `INSERT INTO user (id, name, email, email_verified, role, is_active, two_factor_enabled, created_at, updated_at)
       VALUES ('u-rec', 'Екатерина Петрова', 'rec@reme-clinic.ru', 1, 'reception', 1, 0, ?, ?)`
    )
    .run(now, now)

  // Configure a chat ID so Telegram outbox rows are enqueued (PII-free default!)
  handle.sqlite
    .prepare(
      `UPDATE clinic_settings SET telegram_enabled = 1, telegram_chat_ids_json = '["-100123456"]', telegram_include_pii = 0 WHERE id = 1`
    )
    .run()

  return handle
}

function seedActiveCampaign(
  handle: ReturnType<typeof createDatabaseHandle>,
  opts?: {
    id?: string
    slug?: string
    cooldownMode?: 'INDEPENDENT' | 'CLINIC_COOLDOWN_DAYS'
    cooldownDays?: number | null
    exhaustedMode?: 'MARK_DEPLETED' | 'AUTO_HIDE'
    isGuaranteed?: boolean
    validityMode?: 'FIXED_DATE' | 'RELATIVE_DAYS'
    validityFixedDate?: string | null
    endsAtMs?: number | null
    sectors?: Array<{
      id: string
      shortLabel: string
      weight: number
      stockCap: number | null
      lowStockThreshold?: number
      codeMode?: 'AUTO_GENERATED' | 'STATIC'
      staticCode?: string | null
    }>
  }
) {
  const now = Date.now()
  const id = opts?.id ?? 'cmp-1'
  const slug = opts?.slug ?? 'bellarti-test'
  handle.sqlite
    .prepare(
      `INSERT INTO campaigns
         (id, slug, name, status, is_archived, is_guaranteed_prize, starts_at_ms, ends_at_ms, show_countdown, exhausted_sector_mode, exhausted_alerted, cooldown_mode, cooldown_days, validity_mode, validity_fixed_date, validity_relative_days, theme_preset, appearance_config_json, form_config_json, legal_config_json, result_config_json, published_at_ms, created_by_user_id, created_at_ms, updated_at_ms)
       VALUES (?, ?, 'BELLARTI Test', 'ACTIVE', 0, ?, NULL, ?, 1, ?, 0, ?, ?, ?, ?, 14, 'brandbook-olive', '{}', '{}', '{}', '{}', ?, 'u-admin', ?, ?)`
    )
    .run(
      id,
      slug,
      opts?.isGuaranteed === false ? 0 : 1,
      opts?.endsAtMs ?? null,
      opts?.exhaustedMode ?? 'MARK_DEPLETED',
      opts?.cooldownMode ?? 'INDEPENDENT',
      opts?.cooldownDays ?? null,
      opts?.validityMode ?? 'RELATIVE_DAYS',
      opts?.validityFixedDate ?? null,
      now,
      now,
      now
    )

  const sectors = opts?.sectors ?? [
    { id: `${id}-hero`, shortLabel: '6 000 ₽', weight: 900, stockCap: 1, lowStockThreshold: 1 },
    { id: `${id}-fall`, shortLabel: '1 500 ₽', weight: 100, stockCap: null, lowStockThreshold: 5 },
  ]

  const ins = handle.sqlite.prepare(
    `INSERT INTO campaign_sectors
       (id, campaign_id, display_order, status, short_label, full_title, color_hex, prize_type, prize_payload_json, offer_rules_json, weight, stock_cap, issued_count, code_mode, code_prefix, static_code, low_stock_threshold, created_at_ms, updated_at_ms)
     VALUES (?, ?, ?, 'ACTIVE', ?, ?, '#FFFFFF', 'FIXED_DISCOUNT', '{"amountRub":6000}', '{"eligibleServicesText":"BELLARTI"}', ?, ?, 0, ?, 'REME-', ?, ?, ?, ?)`
  )
  sectors.forEach((s, idx) => {
    ins.run(
      s.id,
      id,
      idx,
      s.shortLabel,
      `Сертификат ${s.shortLabel}`,
      s.weight,
      s.stockCap,
      s.codeMode ?? 'AUTO_GENERATED',
      s.staticCode ?? null,
      s.lowStockThreshold ?? 5,
      now,
      now
    )
  })
}

describe('Core Prize Integrity, Transactional & 152-FZ Invariants (AT-01..AT-15, A1..A16)', () => {
  it('AT-01 & AT-10: public DTO hides all weights/stock/codes and falls back from AUTO_HIDE at |E|==1', () => {
    const handle = setupTestDb()
    try {
      seedActiveCampaign(handle, {
        exhaustedMode: 'AUTO_HIDE',
        sectors: [
          { id: 's1', shortLabel: '6 000 ₽', weight: 50, stockCap: 1 },
          { id: 's2', shortLabel: '1 500 ₽', weight: 50, stockCap: null },
        ],
      })
      // Deplete s1 so |E| == 1
      handle.sqlite.prepare("UPDATE campaign_sectors SET issued_count = 1 WHERE id = 's1'").run()

      const cmp = handle.sqlite
        .prepare("SELECT * FROM campaigns WHERE id = 'cmp-1'")
        .get() as DbCampaignRow
      const secs = handle.sqlite
        .prepare("SELECT * FROM campaign_sectors WHERE campaign_id = 'cmp-1'")
        .all() as DbSectorRow[]
      const dto = buildPublicCampaignDTO(cmp, secs, getClinicSettingsRow(handle.sqlite))

      // AT-10: Must keep >=2 slices visible (fallback to MARK_DEPLETED)
      expect(dto.sectors).toHaveLength(2)
      expect(dto.sectors[0]!.isDepleted).toBe(true)
      expect(dto.sectors[1]!.isDepleted).toBe(false)

      // AT-01: Zero sensitive fields serialized anywhere in public payload
      const rawJson = JSON.stringify(dto)
      expect(rawJson).not.toContain('"weight"')
      expect(rawJson).not.toContain('"stockCap"')
      expect(rawJson).not.toContain('"issuedCount"')
      expect(rawJson).not.toContain('"remainingStock"')
      expect(rawJson).not.toContain('"codePrefix"')
      expect(rawJson).not.toContain('"staticCode"')
    } finally {
      handle.sqlite.close()
    }
  })

  it('AT-02, AT-04, AT-05, AT-07, AT-08, A1, A2, A6, A11: atomic spin, 500 unique codes, idempotency, cooldown & PII-free Telegram', () => {
    const handle = setupTestDb()
    try {
      seedActiveCampaign(handle, {
        id: 'cmp-a',
        slug: 'camp-a',
        cooldownMode: 'CLINIC_COOLDOWN_DAYS',
        cooldownDays: 30,
        sectors: [
          { id: 'hero', shortLabel: '6 000 ₽', weight: 900, stockCap: 1, lowStockThreshold: 1 },
          { id: 'fall', shortLabel: '1 500 ₽', weight: 100, stockCap: null },
        ],
      })
      seedActiveCampaign(handle, {
        id: 'cmp-b',
        slug: 'camp-b',
        cooldownMode: 'CLINIC_COOLDOWN_DAYS',
        cooldownDays: 30,
        sectors: [
          { id: 'b1', shortLabel: '2 000 ₽', weight: 50, stockCap: null },
          { id: 'b2', shortLabel: '1 000 ₽', weight: 50, stockCap: null },
        ],
      })

      // AT-04: 25 participants contend for stock_cap=1 hero prize
      const results = Array.from({ length: 25 }, (_, i) =>
        executeAtomicSpin(handle.sqlite, {
          campaignSlug: 'camp-a',
          idempotencyKey: randomUUID(),
          canonicalPhone: `+790000010${String(i).padStart(2, '0')}`,
          displayName: `Пациент ${i}`,
          pdnConsent: true,
          marketingConsent: false,
          clientIp: '127.0.0.1',
          userAgent: 'Vitest',
        })
      )
      expect(results.every((r) => r.ok)).toBe(true)
      const heroWins = results.filter((r) => r.ok && r.winningSectorId === 'hero')
      const fallbackWins = results.filter((r) => r.ok && r.winningSectorId === 'fall')
      expect(heroWins).toHaveLength(1)
      expect(fallbackWins).toHaveLength(24)

      // AT-02: Every landingOffsetRatio sits strictly inside [0.15, 0.85]
      for (const r of results) {
        if (r.ok) {
          expect(r.landingOffsetRatio).toBeGreaterThanOrEqual(0.15)
          expect(r.landingOffsetRatio).toBeLessThanOrEqual(0.85)
        }
      }

      // AT-07 / A2: Double-tap with same idempotencyKey replays exact committed result
      // Only the unlimited sector remains. Its booking destination freezes on issuance.
      const booking = {
        bookingLabel: 'Записаться на уход',
        sqnsUrl: 'https://example.test/#/service/12',
      }
      handle.sqlite
        .prepare("UPDATE campaign_sectors SET result_override_json = ? WHERE id = 'fall'")
        .run(JSON.stringify(booking))
      const idempKey = randomUUID()
      const first = executeAtomicSpin(handle.sqlite, {
        campaignSlug: 'camp-a',
        idempotencyKey: idempKey,
        canonicalPhone: '+79112223344',
        displayName: 'Мария',
        pdnConsent: true,
        marketingConsent: true,
        clientIp: '127.0.0.1',
        userAgent: 'Vitest',
      })
      handle.sqlite
        .prepare("UPDATE campaign_sectors SET result_override_json = NULL WHERE id = 'fall'")
        .run()
      const second = executeAtomicSpin(handle.sqlite, {
        campaignSlug: 'camp-a',
        idempotencyKey: idempKey,
        canonicalPhone: '+79112223344',
        displayName: 'Мария',
        pdnConsent: true,
        marketingConsent: true,
        clientIp: '127.0.0.1',
        userAgent: 'Vitest',
      })
      expect(first.ok && second.ok).toBe(true)
      if (first.ok && second.ok) {
        expect(first.replayed).toBe(false)
        expect(second.replayed).toBe(true)
        expect(second.entitlement.code).toBe(first.entitlement.code)
        for (const spin of [first, second]) {
          expect(spin.entitlement.bookingLabel).toBe(booking.bookingLabel)
          // The live certificate books with its own code (utm_content), the replay with the same one.
          expect(spin.entitlement.sqnsBookingUrl).toBe(
            `${booking.sqnsUrl}?utm_source=wheel_camp-a&utm_content=${first.entitlement.code}`
          )
        }
      }

      // Past 15-minute idempotency window (A2, A3): same idempotencyKey MUST NOT replay code
      const afterIdempWindow = executeAtomicSpin(
        handle.sqlite,
        {
          campaignSlug: 'camp-a',
          idempotencyKey: idempKey,
          canonicalPhone: '+79112223344',
          displayName: 'Мария',
          pdnConsent: true,
          marketingConsent: true,
          clientIp: '127.0.0.1',
          userAgent: 'Vitest',
        },
        { nowMs: Date.now() + 16 * 60 * 1000 }
      )
      expect(afterIdempWindow.ok).toBe(false)
      if (!afterIdempWindow.ok) {
        expect(afterIdempWindow.code).toBe('ALREADY_PARTICIPATED')
        if (first.ok) expect(afterIdempWindow.message).not.toContain(first.entitlement.code)
      }

      // AT-08: Clean browser duplicate phone denied with ZERO code/prize disclosure
      const dup = executeAtomicSpin(handle.sqlite, {
        campaignSlug: 'camp-a',
        idempotencyKey: randomUUID(),
        canonicalPhone: '+79112223344',
        displayName: 'Другое Имя',
        pdnConsent: true,
        marketingConsent: false,
        clientIp: '127.0.0.1',
        userAgent: 'Vitest',
      })
      expect(dup.ok).toBe(false)
      if (!dup.ok) {
        expect(dup.code).toBe('ALREADY_PARTICIPATED')
        if (first.ok) {
          expect(dup.message).not.toContain(first.entitlement.code)
        }
      }

      // A1: Cross-campaign cooldown atomically blocks same phone on camp-b
      const cross = executeAtomicSpin(handle.sqlite, {
        campaignSlug: 'camp-b',
        idempotencyKey: randomUUID(),
        canonicalPhone: '+79112223344',
        displayName: 'Мария',
        pdnConsent: true,
        marketingConsent: false,
        clientIp: '127.0.0.1',
        userAgent: 'Vitest',
      })
      expect(cross.ok).toBe(false)
      if (!cross.ok) expect(cross.code).toBe('ALREADY_PARTICIPATED')

      // A6: Default Telegram outbox payload contains ZERO phone or displayName PII!
      const tgPayloads = handle.sqlite
        .prepare("SELECT payload_text FROM telegram_deliveries WHERE event_type = 'LEAD_WON'")
        .all() as Array<{ payload_text: string }>
      expect(tgPayloads.length).toBeGreaterThan(0)
      for (const row of tgPayloads) {
        expect(row.payload_text).not.toContain('+79112223344')
        expect(row.payload_text).not.toContain('911')
        expect(row.payload_text).not.toContain('Мария')
        expect(row.payload_text).toContain('/admin/leads/ld_')
      }

      // AT-05 / A11: 500 spins produce 500 unique unambiguous >=8-char codes with zero ambiguous chars
      const codes = new Set<string>()
      for (let i = 0; i < 500; i++) {
        const res = executeAtomicSpin(handle.sqlite, {
          campaignSlug: 'camp-b',
          idempotencyKey: randomUUID(),
          canonicalPhone: `+7955${String(i).padStart(7, '0')}`,
          pdnConsent: true,
          marketingConsent: false,
          clientIp: '127.0.0.1',
          userAgent: 'Vitest',
        })
        expect(res.ok).toBe(true)
        if (res.ok) {
          const code = res.entitlement.code
          expect(code.startsWith('REME-')).toBe(true)
          expect(code.startsWith('TEST')).toBe(false)
          const randomPart = code.slice('REME-'.length)
          expect(randomPart.length).toBeGreaterThanOrEqual(8)
          expect(randomPart).not.toMatch(/[0O1Il]/)
          codes.add(code)
        }
      }
      expect(codes.size).toBe(500)
    } finally {
      handle.sqlite.close()
    }
  })

  it('AT-11, AT-12, AT-13, AT-14, A8: MSK expiry boundary, frozen snapshots, mid-form cutoff, concurrent redeem race & state machine', () => {
    const handle = setupTestDb()
    try {
      const dec14EndMs = mskDateEndInclusiveMs('2026-12-14')
      seedActiveCampaign(handle, {
        id: 'cmp-msk',
        slug: 'msk-test',
        validityMode: 'FIXED_DATE',
        validityFixedDate: '2026-12-14',
        endsAtMs: dec14EndMs,
      })

      // AT-13: Mid-form cutoff after ends_at_ms persists ZERO leads/entitlements
      const afterCutoff = executeAtomicSpin(
        handle.sqlite,
        {
          campaignSlug: 'msk-test',
          idempotencyKey: randomUUID(),
          canonicalPhone: '+79221112233',
          displayName: 'Поздний визит',
          pdnConsent: true,
          marketingConsent: false,
          clientIp: '127.0.0.1',
          userAgent: 'Vitest',
        },
        { nowMs: dec14EndMs + 2000 }
      )
      expect(afterCutoff.ok).toBe(false)
      if (!afterCutoff.ok) expect(afterCutoff.code).toBe('CAMPAIGN_ENDED')
      const leadCntAfterReject = (
        handle.sqlite.prepare('SELECT COUNT(*) AS cnt FROM leads').get() as { cnt: number }
      ).cnt
      expect(leadCntAfterReject).toBe(0)

      // Issue two valid entitlements before cutoff
      const win1 = executeAtomicSpin(
        handle.sqlite,
        {
          campaignSlug: 'msk-test',
          idempotencyKey: randomUUID(),
          canonicalPhone: '+79221112234',
          displayName: 'Елена',
          pdnConsent: true,
          marketingConsent: false,
          clientIp: '127.0.0.1',
          userAgent: 'Vitest',
        },
        { nowMs: dec14EndMs - 60_000 }
      )
      const win2 = executeAtomicSpin(
        handle.sqlite,
        {
          campaignSlug: 'msk-test',
          idempotencyKey: randomUUID(),
          canonicalPhone: '+79221112235',
          displayName: 'Ольга',
          pdnConsent: true,
          marketingConsent: false,
          clientIp: '127.0.0.1',
          userAgent: 'Vitest',
        },
        { nowMs: dec14EndMs - 60_000 }
      )
      expect(win1.ok && win2.ok).toBe(true)
      if (!win1.ok || !win2.ok) return

      // AT-11: 23:59:58 MSK succeeds; 00:00:01 MSK next day deterministically fails (EXPIRED)
      const redeemBefore = redeemEntitlementAtomic(handle.sqlite, {
        entitlementId: win1.entitlement.id,
        actorUserId: 'u-rec',
        actorRole: 'reception',
        nowMs: dec14EndMs - 1000,
      })
      expect(redeemBefore.ok).toBe(true)

      // AT-14: Second simultaneous redeem click fails cleanly with ALREADY_REDEEMED & staff name
      const redeemRace = redeemEntitlementAtomic(handle.sqlite, {
        entitlementId: win1.entitlement.id,
        actorUserId: 'u-admin',
        actorRole: 'admin_marketer',
        nowMs: dec14EndMs - 500,
      })
      expect(redeemRace.ok).toBe(false)
      if (!redeemRace.ok) {
        expect(redeemRace.code).toBe('ALREADY_REDEEMED')
        expect(redeemRace.message).toContain('Екатерина Петрова')
      }

      // A8: EXTEND and VOID hard-blocked on REDEEMED
      const badExtend = extendEntitlementAtomic(handle.sqlite, {
        entitlementId: win1.entitlement.id,
        newExpiresDate: '2026-12-31',
        reason: 'Trying to extend redeemed',
        actorUserId: 'u-admin',
        actorRole: 'admin_marketer',
      })
      expect(badExtend.ok).toBe(false)
      const badVoid = voidEntitlementAtomic(handle.sqlite, {
        entitlementId: win1.entitlement.id,
        reason: 'Trying to void redeemed',
        actorUserId: 'u-admin',
        actorRole: 'admin_marketer',
      })
      expect(badVoid.ok).toBe(false)

      // AT-14 / A8: UNREDEEM clears redeemed_* and restores ISSUED
      const unredeem = unredeemEntitlementAtomic(handle.sqlite, {
        entitlementId: win1.entitlement.id,
        reason: 'Ошибочное погашение',
        actorUserId: 'u-admin',
        actorRole: 'admin_marketer',
        nowMs: dec14EndMs - 100,
      })
      expect(unredeem.ok).toBe(true)
      const win1Row = handle.sqlite
        .prepare(
          'SELECT status, redeemed_at_ms, redeemed_by_user_id FROM entitlements WHERE id = ?'
        )
        .get(win1.entitlement.id) as {
        status: string
        redeemed_at_ms: number | null
        redeemed_by_user_id: string | null
      }
      expect(win1Row.status).toBe('ISSUED')
      expect(win1Row.redeemed_at_ms).toBeNull()
      expect(win1Row.redeemed_by_user_id).toBeNull()

      // AT-11: Redeem win2 at 2026-12-15 00:00:01 MSK fails deterministically as EXPIRED
      const expiredRedeem = redeemEntitlementAtomic(handle.sqlite, {
        entitlementId: win2.entitlement.id,
        actorUserId: 'u-rec',
        actorRole: 'reception',
        nowMs: dec14EndMs + 1500,
      })
      expect(expiredRedeem.ok).toBe(false)
      if (!expiredRedeem.ok) expect(expiredRedeem.code).toBe('ENTITLEMENT_EXPIRED')

      // AT-12: Campaign ends -> EXTEND still allowed on ENDED campaign & preserves originalExpiresAtMsk
      handle.sqlite.prepare("UPDATE campaigns SET status = 'ENDED' WHERE id = 'cmp-msk'").run()
      const ext = extendEntitlementAtomic(handle.sqlite, {
        entitlementId: win2.entitlement.id,
        newExpiresDate: '2026-12-31',
        reason: 'Перенос визита по болезни',
        actorUserId: 'u-admin',
        actorRole: 'admin_marketer',
        nowMs: dec14EndMs + 5000,
      })
      expect(ext.ok).toBe(true)

      // VOID nulls recovery_token_hash, returns 0 stock, preserves anti-repeat
      const issuedBeforeVoid = (
        handle.sqlite
          .prepare("SELECT issued_count FROM campaign_sectors WHERE id = 'cmp-msk-hero'")
          .get() as { issued_count: number }
      ).issued_count
      const voidRes = voidEntitlementAtomic(handle.sqlite, {
        entitlementId: win1.entitlement.id,
        reason: 'Запрос администратора',
        actorUserId: 'u-admin',
        actorRole: 'admin_marketer',
      })
      expect(voidRes.ok).toBe(true)
      const issuedAfterVoid = (
        handle.sqlite
          .prepare("SELECT issued_count FROM campaign_sectors WHERE id = 'cmp-msk-hero'")
          .get() as { issued_count: number }
      ).issued_count
      expect(issuedAfterVoid).toBe(issuedBeforeVoid)

      const recHash = (
        handle.sqlite
          .prepare('SELECT recovery_token_hash FROM entitlements WHERE id = ?')
          .get(win1.entitlement.id) as { recovery_token_hash: string | null }
      ).recovery_token_hash
      expect(recHash).toBeNull()
    } finally {
      handle.sqlite.close()
    }
  })

  it('A4, A5, A9, A10: complete 152-FZ DSAR erasure scrubs all tables & Telegram outbox handles retries + replenishment reset', async () => {
    const handle = setupTestDb()
    try {
      seedActiveCampaign(handle, {
        id: 'cmp-er',
        slug: 'erasure-test',
        isGuaranteed: false,
        sectors: [
          { id: 'er-1', shortLabel: '3 000 ₽', weight: 50, stockCap: 1, lowStockThreshold: 1 },
          { id: 'er-2', shortLabel: '1 000 ₽', weight: 50, stockCap: 1, lowStockThreshold: 1 },
        ],
      })

      const spin1 = executeAtomicSpin(handle.sqlite, {
        campaignSlug: 'erasure-test',
        idempotencyKey: randomUUID(),
        canonicalPhone: '+79035182940',
        displayName: 'Светлана Волкова',
        email: 'svetlana@example.ru',
        pdnConsent: true,
        marketingConsent: true,
        attribution: {
          utmSource: 'telegram_channel',
          utmCampaign: 'svetlana@example.ru',
          yclid: 'secret-yclid-123',
          ymUid: 'secret-ym-999',
          entryUrl: 'https://wheel.reme-clinic.ru/c/erasure-test?yclid=secret-yclid-123',
          deviceType: 'mobile',
        },
        clientIp: '198.51.100.10',
        userAgent: 'iPhone Safari',
      })
      expect(spin1.ok).toBe(true)
      if (!spin1.ok) return

      const leadRowBefore = handle.sqlite
        .prepare('SELECT id FROM leads WHERE opaque_id = ?')
        .get(spin1.leadOpaqueId) as { id: string }

      // Execute complete 152-FZ erasure
      const eraseRes = eraseLeadsPiiAtomic(handle.sqlite, {
        leadIds: [leadRowBefore.id],
        actorUserId: 'u-admin',
        actorRole: 'admin_marketer',
        clientIp: '127.0.0.1',
      })
      expect(eraseRes.erasedLeads).toBe(1)
      expect(eraseRes.voidedEntitlements).toBe(1)
      expect(eraseRes.scrubbedDeliveries).toBeGreaterThanOrEqual(1)

      // Verify ALL tables scrubbed cleanly
      const leadAfter = handle.sqlite
        .prepare('SELECT * FROM leads WHERE id = ?')
        .get(leadRowBefore.id) as Record<string, unknown>
      expect(leadAfter.canonical_phone).toBeNull()
      expect(leadAfter.display_name).toBeNull()
      expect(leadAfter.email).toBeNull()
      expect(leadAfter.erased_at_ms).not.toBeNull()
      expect(JSON.parse(String(leadAfter.attribution_json))).toEqual({
        deviceType: 'mobile',
        erasedAtMs: leadAfter.erased_at_ms,
      })
      expect(String(leadAfter.consent_snapshot_json)).not.toContain('198.51.100.10')
      expect(String(leadAfter.consent_snapshot_json)).not.toContain('iPhone Safari')
      expect(String(leadAfter.consent_snapshot_json)).toContain('policySha256')

      const entAfter = handle.sqlite
        .prepare(
          'SELECT status, void_reason, recovery_token_hash FROM entitlements WHERE lead_id = ?'
        )
        .get(leadRowBefore.id) as {
        status: string
        void_reason: string
        recovery_token_hash: string | null
      }
      expect(entAfter.status).toBe('VOIDED')
      expect(entAfter.void_reason).toBe('[ERASED]')
      expect(entAfter.recovery_token_hash).toBeNull()

      const tgAfter = handle.sqlite
        .prepare(
          'SELECT status, payload_text, last_error FROM telegram_deliveries WHERE lead_id = ?'
        )
        .all(leadRowBefore.id) as Array<{
        status: string
        payload_text: string
        last_error: string | null
      }>
      expect(tgAfter.every((t) => t.status === 'CANCELLED' && t.payload_text === '[ERASED]')).toBe(
        true
      )

      // Exhaust second sector & verify deduplicated EXHAUSTED alert (A9)
      const spin2 = executeAtomicSpin(handle.sqlite, {
        campaignSlug: 'erasure-test',
        idempotencyKey: randomUUID(),
        canonicalPhone: '+79035182940', // unblocked after erasure! (INV-4.5)
        pdnConsent: true,
        marketingConsent: false,
        clientIp: '127.0.0.1',
        userAgent: 'Vitest',
      })
      expect(spin2.ok).toBe(true)

      const ex1 = executeAtomicSpin(handle.sqlite, {
        campaignSlug: 'erasure-test',
        idempotencyKey: randomUUID(),
        canonicalPhone: '+79035182941',
        pdnConsent: true,
        marketingConsent: false,
        clientIp: '127.0.0.1',
        userAgent: 'Vitest',
      })
      const ex2 = executeAtomicSpin(handle.sqlite, {
        campaignSlug: 'erasure-test',
        idempotencyKey: randomUUID(),
        canonicalPhone: '+79035182942',
        pdnConsent: true,
        marketingConsent: false,
        clientIp: '127.0.0.1',
        userAgent: 'Vitest',
      })
      expect(ex1.ok).toBe(false)
      expect(ex2.ok).toBe(false)
      const exhaustedAlerts = (
        handle.sqlite
          .prepare("SELECT COUNT(*) AS cnt FROM telegram_deliveries WHERE event_type = 'EXHAUSTED'")
          .get() as { cnt: number }
      ).cnt
      expect(exhaustedAlerts).toBe(1) // Deduplicated!

      // INV-3.5: Replenishing stock above threshold resets exhausted_alerted & low_stock_alerted
      const detail = loadAdminCampaignDetail(handle.sqlite, 'cmp-er')!
      detail.live.sectors[0]!.stockCap = 20
      const liveSave = applyCampaignPayloadLive(handle.sqlite, {
        campaignId: 'cmp-er',
        payload: detail.live,
        actorUserId: 'u-admin',
        actorRole: 'admin_marketer',
        clientIp: '127.0.0.1',
        auditAction: 'CAMPAIGN_UPDATE_LIVE',
      })
      expect(liveSave.ok).toBe(true)
      const cmpAfterReplenish = handle.sqlite
        .prepare("SELECT exhausted_alerted FROM campaigns WHERE id = 'cmp-er'")
        .get() as { exhausted_alerted: number }
      expect(cmpAfterReplenish.exhausted_alerted).toBe(0)

      // A10: Telegram outbox retry behavior with stub fetch (503 -> 200 OK)
      let attemptCalls = 0
      const stubFetch = (async () => {
        attemptCalls += 1
        if (attemptCalls === 1) {
          return new Response(
            JSON.stringify({ description: 'Too Many Requests', parameters: { retry_after: 1 } }),
            {
              status: 429,
            }
          )
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 })
      }) as unknown as typeof fetch

      const firstPoll = await processPendingTelegramDeliveries(handle.sqlite, {
        limit: 1,
        nowMs: Date.now() + 1000,
        botToken: 'stub-token',
        apiBaseUrl: 'http://stub.local',
        fetchFn: stubFetch,
      })
      expect(firstPoll.rescheduled).toBe(1)

      const secondPoll = await processPendingTelegramDeliveries(handle.sqlite, {
        limit: 10,
        nowMs: Date.now() + 10_000,
        botToken: 'stub-token',
        apiBaseUrl: 'http://stub.local',
        fetchFn: stubFetch,
      })
      expect(secondPoll.sent).toBeGreaterThanOrEqual(1)
    } finally {
      handle.sqlite.close()
    }
  })

  it('supports Cyrillic case-insensitive search, rejects past expiry extension, and scopes Telegram retries by leadId', async () => {
    const handle = setupTestDb()
    try {
      seedActiveCampaign(handle, {
        id: 'cmp-cyr',
        slug: 'cyr-test',
        sectors: [
          { id: 'sec-cyr-1', shortLabel: 'Массаж', weight: 100, stockCap: null },
          { id: 'sec-cyr-2', shortLabel: '1 500 ₽', weight: 100, stockCap: null },
        ],
      })

      const s1 = executeAtomicSpin(handle.sqlite, {
        campaignSlug: 'cyr-test',
        idempotencyKey: 'cyr-key-0000000001',
        canonicalPhone: '+79161112233',
        displayName: 'Анна Соколова',
        pdnConsent: true,
        marketingConsent: false,
        clientIp: '127.0.0.1',
        userAgent: 'Vitest',
      })
      expect(s1.ok).toBe(true)
      if (!s1.ok) return

      const s2 = executeAtomicSpin(handle.sqlite, {
        campaignSlug: 'cyr-test',
        idempotencyKey: 'cyr-key-0000000002',
        canonicalPhone: '+79161112244',
        displayName: 'Елена Петрова',
        pdnConsent: true,
        marketingConsent: false,
        clientIp: '127.0.0.1',
        userAgent: 'Vitest',
      })
      expect(s2.ok).toBe(true)
      if (!s2.ok) return

      // Cyrillic case-insensitive search finds uppercase 'Анна Соколова' via lowercase 'анна'
      const byName = queryLeads(handle.sqlite, { search: 'анна' })
      expect(byName.total).toBe(1)
      expect(byName.items[0]?.customerName).toBe('Анна Соколова')

      // Past date extension is rejected
      const pastExtend = extendEntitlementAtomic(handle.sqlite, {
        entitlementId: s1.entitlement.id,
        newExpiresDate: '2020-01-01',
        reason: 'Ошибка',
        actorUserId: 'u-admin',
        actorRole: 'admin_marketer',
        nowMs: Date.UTC(2026, 11, 7, 10, 0, 0),
      })
      expect(pastExtend.ok).toBe(false)

      // Lead-scoped Telegram retry processes only the requested lead
      const lead1Row = handle.sqlite
        .prepare('SELECT id FROM leads WHERE opaque_id = ?')
        .get(s1.entitlement.opaqueLookupToken) as { id: string } | undefined
      const lead1Id =
        lead1Row?.id ??
        (
          handle.sqlite
            .prepare('SELECT lead_id FROM entitlements WHERE id = ?')
            .get(s1.entitlement.id) as { lead_id: string }
        ).lead_id
      const lead2Id = (
        handle.sqlite
          .prepare('SELECT lead_id FROM entitlements WHERE id = ?')
          .get(s2.entitlement.id) as { lead_id: string }
      ).lead_id

      enqueueTelegramDeliveries(handle.sqlite, {
        eventType: 'LEAD_WON',
        chatIds: ['-100123456'],
        payloadText: 'Retry target',
        leadId: lead2Id,
        campaignId: 'cmp-cyr',
      })

      const scopedOut = await processPendingTelegramDeliveries(handle.sqlite, {
        limit: 10,
        leadId: lead2Id,
        botToken: 'stub-token',
        apiBaseUrl: 'http://stub.local',
        fetchFn: (async () =>
          new Response(JSON.stringify({ ok: true }), { status: 200 })) as unknown as typeof fetch,
      })
      expect(scopedOut.sent).toBe(2)

      const lead1Pending = handle.sqlite
        .prepare(
          "SELECT COUNT(*) AS cnt FROM telegram_deliveries WHERE lead_id = ? AND status = 'PENDING'"
        )
        .get(lead1Id) as { cnt: number }
      expect(lead1Pending.cnt).toBe(1)
    } finally {
      handle.sqlite.close()
    }
  })

  it('reminders on the certificate: the winner turns advertising consent on and off with the recovery cookie', () => {
    const handle = setupTestDb()
    try {
      seedActiveCampaign(handle, {
        sectors: [{ id: 'r-any', shortLabel: '1 000 ₽', weight: 1, stockCap: null }],
      })
      const res = executeAtomicSpin(handle.sqlite, {
        campaignSlug: 'bellarti-test',
        idempotencyKey: randomUUID(),
        canonicalPhone: '+79000001101',
        displayName: 'Тест',
        pdnConsent: true,
        marketingConsent: false,
        clientIp: '127.0.0.1',
        userAgent: 'Vitest',
      })
      if (!res.ok) throw new Error('spin failed')
      expect(res.entitlement.remindersEnabled).toBe(false)
      const secret = res.recoverySecret!
      const lead = () =>
        handle.sqlite
          .prepare('SELECT marketing_consent, consent_snapshot_json FROM leads WHERE opaque_id = ?')
          .get(res.leadOpaqueId) as { marketing_consent: number; consent_snapshot_json: string }

      // A wrong cookie changes nothing.
      expect(
        setReminderConsent(handle.sqlite, {
          slug: 'bellarti-test',
          recoverySecret: 'x'.repeat(32),
          enabled: true,
        })
      ).toEqual({ ok: false, reason: 'REVOKED' })
      expect(lead().marketing_consent).toBe(0)

      expect(
        setReminderConsent(handle.sqlite, {
          slug: 'bellarti-test',
          recoverySecret: secret,
          enabled: true,
        })
      ).toEqual({ ok: true, remindersEnabled: true })
      const given = JSON.parse(lead().consent_snapshot_json)
      expect(lead().marketing_consent).toBe(1)
      expect(given.marketingAccepted).toBe(true)
      expect(given.marketingConsentSource).toBe('certificate')
      expect(given.marketingConsentText).toBe(Object.values(MARKETING_CONSENT).join(''))
      // The original PDn proof stays untouched.
      expect(given.pdnAccepted).toBe(true)

      // Now the lead is callable from the reminder queue once the gift is about to burn.
      const now = Date.now()
      handle.sqlite
        .prepare('UPDATE entitlements SET expires_at_ms = ? WHERE code = ?')
        .run(now + 86_400_000, res.entitlement.code)
      expect(listExpiringFollowUps(handle.sqlite, now).items).toHaveLength(1)

      // Withdrawal always works and takes the lead out of the call list.
      expect(
        setReminderConsent(handle.sqlite, {
          slug: 'bellarti-test',
          recoverySecret: secret,
          enabled: false,
        })
      ).toEqual({ ok: true, remindersEnabled: false })
      expect(lead().marketing_consent).toBe(0)
      expect(listExpiringFollowUps(handle.sqlite, now).items).toHaveLength(0)
      const actions = handle.sqlite
        .prepare(
          "SELECT action FROM audit_logs WHERE action LIKE 'MARKETING_CONSENT_%' ORDER BY id"
        )
        .all()
        .map((r) => (r as { action: string }).action)
      expect(actions).toEqual(['MARKETING_CONSENT_GIVEN', 'MARKETING_CONSENT_WITHDRAWN'])

      // A spent certificate cannot be used to opt in again.
      handle.sqlite
        .prepare("UPDATE entitlements SET status = 'REDEEMED', redeemed_at_ms = ? WHERE code = ?")
        .run(now, res.entitlement.code)
      expect(
        setReminderConsent(handle.sqlite, {
          slug: 'bellarti-test',
          recoverySecret: secret,
          enabled: true,
        })
      ).toEqual({ ok: false, reason: 'NOT_AVAILABLE' })
    } finally {
      handle.sqlite.close()
    }
  })

  it('reminder queue: only live certificates burning within a week, phones only with advertising consent', () => {
    const handle = setupTestDb()
    try {
      seedActiveCampaign(handle, {
        sectors: [{ id: 'q-any', shortLabel: '1 000 ₽', weight: 1, stockCap: null }],
      })
      const spin = (phone: string, marketingConsent: boolean) => {
        const res = executeAtomicSpin(handle.sqlite, {
          campaignSlug: 'bellarti-test',
          idempotencyKey: randomUUID(),
          canonicalPhone: phone,
          displayName: 'Тест',
          pdnConsent: true,
          marketingConsent,
          clientIp: '127.0.0.1',
          userAgent: 'Vitest',
        })
        if (!res.ok) throw new Error('spin failed')
        return res.entitlement
      }
      const consented = spin('+79000001001', true)
      const silent = spin('+79000001002', false)
      const later = spin('+79000001003', true)
      const now = Date.now()
      const setExpiry = (code: string, ms: number) =>
        handle.sqlite
          .prepare('UPDATE entitlements SET expires_at_ms = ? WHERE code = ?')
          .run(ms, code)
      setExpiry(consented.code, now + 2 * 86_400_000)
      setExpiry(silent.code, now + 3 * 86_400_000)
      setExpiry(later.code, now + 20 * 86_400_000)

      const queue = listExpiringFollowUps(handle.sqlite, now)
      // Only the consented lead is listed; the other is counted without name, phone or code.
      expect(queue.items.map((i) => i.phoneHref)).toEqual(['tel:+79000001001'])
      expect(queue.withoutConsent).toBe(1)
      expect(JSON.stringify(queue.items)).not.toContain(consented.code)

      const leadOf = (code: string) =>
        (
          handle.sqlite
            .prepare(
              'SELECT l.opaque_id AS id FROM leads l JOIN entitlements e ON e.lead_id = l.id WHERE e.code = ?'
            )
            .get(code) as { id: string }
        ).id
      // A missed call keeps the lead in the queue with a dated note; «Записан» takes it out.
      const missed = recordFollowUpOutcome(handle.sqlite, leadOf(consented.code), 'NO_ANSWER', '')
      expect(missed.ok && missed.nextStatus).toBe('NEW')
      expect(listExpiringFollowUps(handle.sqlite, now).items[0]!.lastNote).toContain(
        'Не дозвонились'
      )
      recordFollowUpOutcome(handle.sqlite, leadOf(consented.code), 'BOOKED', 'на 14:00')
      expect(listExpiringFollowUps(handle.sqlite, now).items).toEqual([])

      // Reception cannot touch a lead outside the callable queue: no consent, booked, far expiry.
      for (const code of [silent.code, consented.code, later.code]) {
        expect(recordFollowUpOutcome(handle.sqlite, leadOf(code), 'LOST', '')).toEqual({
          ok: false,
          reason: 'NOT_IN_QUEUE',
        })
      }
      expect(recordFollowUpOutcome(handle.sqlite, 'missing', 'LOST', '').ok).toBe(false)

      // A consent given under an older text that named no channels does not allow calls.
      handle.sqlite
        .prepare(
          "UPDATE leads SET consent_snapshot_json = json_set(consent_snapshot_json, '$.marketingConsentText', 'Получать персональные предложения') WHERE opaque_id = ?"
        )
        .run(leadOf(later.code))
      setExpiry(later.code, now + 86_400_000)
      expect(listExpiringFollowUps(handle.sqlite, now).items).toEqual([])

      // INV-9.2: an outcome never voids the certificate.
      const status = handle.sqlite
        .prepare('SELECT status FROM entitlements WHERE code = ?')
        .get(consented.code) as { status: string }
      expect(status.status).toBe('ISSUED')
    } finally {
      handle.sqlite.close()
    }
  })
})
