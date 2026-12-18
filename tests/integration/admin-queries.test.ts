import { expect, it, vi } from 'vitest'
import { listAdminCampaigns } from '../../server/utils/campaign-list'
import { readAnalyticsOverview } from '../../server/utils/analytics-overview'
import {
  checkRedeemLookupRateLimit,
  REDEEM_LOOKUPS_PER_10_MIN_PER_STAFF,
  resetRateLimitersForTest,
} from '../../server/utils/rate-limit'
import { lookupCertificates, recordLookupAccess } from '../../server/utils/redeem-lookup'
import { createTestDb, seedActiveCampaign } from './campaign-fixture'

it('keeps active gifts ahead of long histories and requires a phone for an exact shared code', () => {
  const h = createTestDb(':memory:')
  try {
    seedActiveCampaign(h, { id: 'desk', slug: 'desk' })
    h.sqlite.exec(`
      WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<32)
      INSERT INTO leads(id,opaque_id,campaign_id,canonical_phone,display_name,custom_fields_json,follow_up_status,attribution_json,consent_snapshot_json,marketing_consent,created_at_ms)
      SELECT 'l'||n,'opaque-'||n,'desk',printf('+7900%03d4567',n),'','{}','NEW','{}','{}',0,1700000000000 FROM seq;
      INSERT INTO entitlements(id,lead_id,campaign_id,sector_id,idempotency_key_hash,idempotency_expires_at_ms,opaque_lookup_token,code,code_mode,status,expires_at_ms,terms_snapshot_json,created_at_ms)
      SELECT 'e'||id,id,'desk','desk-fall',id,1700000000010,'lookup'||id,'REMEGIFT | 2','STATIC','ISSUED',
        1700000000000 + CAST(substr(id,2) AS INTEGER),'{}',created_at_ms FROM leads;
    `)
    const lookup = (q: string, phone?: string) =>
      lookupCertificates(h.sqlite, { q, phone }, 1700000000031)
    expect(lookup('REMEGIFT')).toMatchObject({ requirePhoneForStaticCode: false, matches: [] })
    const code = 'remegift | 2'
    expect(lookup(code)).toMatchObject({ requirePhoneForStaticCode: true, matches: [] })
    expect(lookup(code, '00324567').matches).toMatchObject([{ entitlementId: 'el32' }])
    for (const answer of [lookup('4567'), lookup(code, '4567')]) {
      expect(answer.matches).toEqual([])
      expect('candidates' in answer && answer.candidates.slice(0, 3)).toMatchObject([
        { entitlementId: 'el31', status: 'ISSUED' },
        { entitlementId: 'el32', status: 'ISSUED' },
        { entitlementId: 'el30', status: 'EXPIRED' },
      ])
    }

    // A full card names the guest; each one opened is logged by id, a list of candidates is not.
    const actor = { id: 'u-rec', role: 'reception', ip: '10.0.0.5' }
    recordLookupAccess(h.sqlite, lookup('4567').matches, actor)
    recordLookupAccess(h.sqlite, lookup(code, '00324567').matches, actor)
    expect(
      h.sqlite
        .prepare(
          "SELECT category, action, actor_user_id, entity_id, diff_json FROM audit_logs WHERE action = 'REDEEM_LOOKUP_OPEN'"
        )
        .all()
    ).toEqual([
      {
        category: 'ACCESS',
        action: 'REDEEM_LOOKUP_OPEN',
        actor_user_id: 'u-rec',
        entity_id: 'el32',
        diff_json: null,
      },
    ])
  } finally {
    h.sqlite.close()
  }
})

it('stops one staff account paging through phone suffixes, not the rest of the desk', () => {
  resetRateLimitersForTest()
  const start = 1_700_000_000_000
  for (let i = 0; i < REDEEM_LOOKUPS_PER_10_MIN_PER_STAFF; i++) {
    expect(checkRedeemLookupRateLimit('desk-a', start + i).allowed).toBe(true)
  }
  expect(checkRedeemLookupRateLimit('desk-a', start + 200)).toMatchObject({ allowed: false })
  expect(checkRedeemLookupRateLimit('desk-b', start + 200).allowed).toBe(true)
  expect(checkRedeemLookupRateLimit('desk-a', start + 10 * 60 * 1000 + 1).allowed).toBe(true)
  resetRateLimitersForTest()
})

it('paginates 100 campaigns and 10,000 leads in three reads, using indexed aggregates', () => {
  const h = createTestDb(':memory:')
  try {
    for (let i = 1; i <= 100; i++) seedActiveCampaign(h, { id: 'c' + i, slug: 'test-' + i })
    h.sqlite.exec(`WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<10000)
        INSERT INTO leads(id,opaque_id,campaign_id,canonical_phone,display_name,custom_fields_json,follow_up_status,attribution_json,consent_snapshot_json,marketing_consent,created_at_ms)
        SELECT 'lead-'||n,'opaque-'||n,'c'||(1+(n-1)%100),printf('+790000%05d',n),'','{}','NEW',
          json_object('utmSource', CASE WHEN n<=1000 THEN 'Telegram' ELSE 'PRIVATE-'||n END,'deviceType','mobile'),
          '{}',0,1700000000000 FROM seq;
        INSERT INTO entitlements(id,lead_id,campaign_id,sector_id,idempotency_key_hash,idempotency_expires_at_ms,opaque_lookup_token,code,code_mode,status,expires_at_ms,terms_snapshot_json,created_at_ms)
        SELECT 'e'||id,id,campaign_id,campaign_id||'-fall',id,1700000000010,'lookup'||id,'REME-'||id,'AUTO_GENERATED','ISSUED',1900000000000,'{}',created_at_ms FROM leads;
        INSERT INTO journeys(id,campaign_id,mode,started_ms,issued_ms,lead_id)
        SELECT 'j'||id,campaign_id,'form_first',created_at_ms,created_at_ms,id FROM leads;
        ANALYZE;`)
    const spy = vi.spyOn(h.sqlite, 'prepare')
    const { campaigns: list, total, totalPages } = listAdminCampaigns(h.sqlite, { page: 2 })
    expect(spy).toHaveBeenCalledTimes(3)
    const pageSql = spy.mock.calls[1]![0]
    expect(list.every((c) => c.spinsCount === 100)).toBe(true)
    expect(total).toBe(100)
    expect(totalPages).toBe(5)
    expect(list).toHaveLength(20)
    expect(list[0]).not.toHaveProperty('editor')
    expect(list.every((c) => c.live.sectors.length === 2)).toBe(true)
    expect(
      listAdminCampaigns(h.sqlite, { page: 1 }).campaigns.some((c) =>
        list.some((other) => c.id === other.id)
      )
    ).toBe(false)
    h.sqlite.prepare("UPDATE campaigns SET name='Весенняя акция' WHERE id='c98'").run()
    expect(listAdminCampaigns(h.sqlite, { q: 'ВЕСЕННЯЯ' }).campaigns.map((c) => c.id)).toEqual([
      'c98',
    ])
    expect(listAdminCampaigns(h.sqlite, { status: 'ARCHIVED' }).campaigns).toHaveLength(0)
    expect(listAdminCampaigns(h.sqlite, { q: 'test-99', page: 3 })).toMatchObject({
      total: 1,
      page: 1,
      counts: { ALL: 1, ACTIVE: 1 },
    })
    spy.mockClear()
    const window = { fromMs: 1699999999999, toMs: 1700000000001, nowMs: 1700000000001 }
    const stats = readAnalyticsOverview(h.sqlite, { ...window, campaignId: 'c1' })
    const queryFor = (table: string) =>
      spy.mock.calls.map(([sql]) => sql).find((sql) => sql.includes('FROM ' + table))!
    const cohortSql = queryFor('journeys j')
    const issuedSql = queryFor('entitlements e')
    expect(stats.kpis).toMatchObject({ views: 100, issued: 100, cohortIssued: 100 })
    expect(stats.utmBreakdown).toHaveLength(2)
    expect(JSON.stringify(stats)).not.toContain('PRIVATE-')
    const all = readAnalyticsOverview(h.sqlite, { ...window, campaignId: null })
    expect(all.kpis).toMatchObject({ views: 10000, issued: 10000, cohortIssued: 10000 })
    expect(all.utmBreakdown).toHaveLength(2)
    spy.mockRestore()

    function plan(sql: string, ...params: unknown[]) {
      const rows = h.sqlite.prepare('EXPLAIN QUERY PLAN ' + sql).all(...params) as {
        detail: string
      }[]
      return rows.map((r) => r.detail).join('\n')
    }
    const listing = plan(pageSql, { status: 'ALL', q: '', pageSize: 20, offset: 20 })
    expect(listing).toContain('entitlements_campaign_period')
    expect(listing).toContain('outbox_failed_campaign')
    expect(plan(issuedSql, window.nowMs, 'c1', window.fromMs, window.toMs)).toContain(
      'entitlements_campaign_period'
    )
    expect(
      plan(cohortSql, {
        campaign: 'c1',
        from: window.fromMs,
        to: window.toMs,
        mature: 0,
        window: 1,
      })
    ).toContain('journeys_campaign_period')
  } finally {
    h.sqlite.close()
  }
})
