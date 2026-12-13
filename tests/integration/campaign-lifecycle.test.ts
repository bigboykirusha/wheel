import { expect, it } from 'vitest'
import { changeCampaignState } from '../../server/utils/campaign-lifecycle'
import {
  applyCampaignPayloadLive,
  loadAdminCampaignDetail,
} from '../../server/utils/campaign-service'
import { listAdminCampaigns } from '../../server/utils/campaign-list'
import { createTestDb, seedActiveCampaign } from './campaign-fixture'

const staff = { user: { id: 'u-admin', role: 'admin_marketer' }, clientIp: '127.0.0.1' }

it('round-trips a long offer and keeps an unfinished discount blank until publication', () => {
  const h = createTestDb(':memory:')
  const { sqlite } = h
  try {
    seedActiveCampaign(h)
    sqlite.exec("UPDATE campaigns SET status='DRAFT',published_at_ms=NULL")
    const read = () => loadAdminCampaignDetail(sqlite, 'cmp-1')!.editor
    const payload = read()
    const save = (publish = false) =>
      applyCampaignPayloadLive(sqlite, {
        campaignId: 'cmp-1',
        payload,
        actorUserId: staff.user.id,
        actorRole: staff.user.role,
        clientIp: staff.clientIp,
        auditAction: publish ? 'CAMPAIGN_PUBLISH' : 'CAMPAIGN_SAVE_DRAFT',
        nextStatus: publish ? 'ACTIVE' : 'DRAFT',
      })
    const prize = payload.sectors[0]!
    const description = 'Уход с консультацией '.repeat(10).slice(0, 200).trim()
    Object.assign(prize, {
      fullTitle: description,
      serviceLine: '',
      featured: true,
      prizeType: 'PERCENT_DISCOUNT',
      prizeValue: '',
      maxDiscountRub: 5_000_000,
    })
    expect(save()).toEqual({ ok: true })
    expect(read().sectors[0]).toMatchObject({
      fullTitle: description,
      serviceLine: '',
      featured: true,
      prizeValue: '',
      maxDiscountRub: 5_000_000,
    })
    expect(save(true)).toMatchObject({ ok: false })
    prize.prizeValue = '10.5'
    expect(save()).toMatchObject({ ok: false })
    expect(save(true)).toMatchObject({ ok: false })
    prize.prizeType = 'FIXED_DISCOUNT'
    prize.prizeValue = '1000001'
    expect(save(true)).toMatchObject({ ok: false })
    prize.prizeType = 'PERCENT_DISCOUNT'
    prize.prizeValue = '12'
    expect(save(true)).toEqual({ ok: true })
    expect(read().sectors[0]).toMatchObject({
      fullTitle: description,
      serviceLine: '',
      featured: true,
      prizeValue: '12',
      maxDiscountRub: 5_000_000,
    })
  } finally {
    sqlite.close()
  }
})

it('keeps paused campaigns in the archive until explicitly resumed, even across retries', () => {
  const h = createTestDb(':memory:')
  const { sqlite } = h
  try {
    seedActiveCampaign(h)
    const act = (command: Parameters<typeof changeCampaignState>[2]) =>
      changeCampaignState(sqlite, 'cmp-1', command, staff)
    expect(act('archive')).toMatchObject({ error: { code: 'CANNOT_ARCHIVE_ACTIVE' } })
    expect(act('pause')).toMatchObject({ campaign: { status: 'PAUSED' } })
    const archived = act('archive')
    expect(archived).toMatchObject({ campaign: { status: 'PAUSED', isArchived: true } })
    expect(act('archive')).toEqual(archived)
    expect(listAdminCampaigns(sqlite).total).toBe(0)
    expect(act('resume')).toMatchObject({ campaign: { status: 'ACTIVE', isArchived: false } })
    expect(listAdminCampaigns(sqlite, { status: 'ACTIVE' }).total).toBe(1)
    expect(act('resume')).toMatchObject({ error: { statusCode: 409 } })
    expect(
      sqlite
        .prepare("SELECT count(*) FROM audit_logs WHERE action='CAMPAIGN_ARCHIVE'")
        .pluck()
        .get()
    ).toBe(1)

    // A failed audit write must leave the published offer and its revision intact.
    const before = loadAdminCampaignDetail(sqlite, 'cmp-1')
    sqlite.exec(
      "CREATE TEMP TRIGGER stop_end BEFORE INSERT ON audit_logs BEGIN SELECT RAISE(ABORT,'audit offline'); END"
    )
    expect(() => act('end')).toThrow('audit offline')
    expect(loadAdminCampaignDetail(sqlite, 'cmp-1')).toEqual(before)
  } finally {
    sqlite.close()
  }
})

it('brings an archived draft back into the active list when publishing it', () => {
  const h = createTestDb(':memory:')
  const { sqlite } = h
  try {
    seedActiveCampaign(h)
    sqlite.exec("UPDATE campaigns SET status='DRAFT',published_at_ms=NULL,is_archived=1")
    const draft = loadAdminCampaignDetail(sqlite, 'cmp-1')!.editor
    const result = applyCampaignPayloadLive(sqlite, {
      campaignId: 'cmp-1',
      payload: draft,
      actorUserId: staff.user.id,
      actorRole: staff.user.role,
      clientIp: staff.clientIp,
      auditAction: 'CAMPAIGN_PUBLISH',
      nextStatus: 'ACTIVE',
    })
    expect(result).toEqual({ ok: true })
    expect(listAdminCampaigns(sqlite, { status: 'ACTIVE' }).campaigns).toHaveLength(1)
  } finally {
    sqlite.close()
  }
})
