import { createHmac, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestDb, seedActiveCampaign } from './campaign-fixture'
import { giftBot, matchesSecret, type GiftBot } from '../../server/utils/gift-bot-config'
import { createGiftLink, claimFromBot } from '../../server/utils/gift-claims'
import { parseGiftEvent, sendGiftMessage } from '../../server/utils/gift-messages'
import { deliverGifts } from '../../server/utils/gift-outbox'
import * as environment from '../../server/utils/env'
import { holdPrize } from '../../server/utils/spin-holds'
import { executeAtomicSpin } from '../../server/utils/spin-engine'
import { lookupCertificates } from '../../server/utils/redeem-lookup'
import { eraseLeadsPiiAtomic } from '../../server/utils/entitlement-service'
import { heldRecoveryCredential } from '../../server/utils/recovery'
import { sha256Hex } from '../../server/utils/crypto'
import { validateCampaignConfig } from '../../shared/domain/campaign-validation'
import { loadAdminCampaignDetail } from '../../server/utils/campaign-service'
import { giftLinkSchema } from '../../shared/schemas/public'
import { markJourney } from '../../server/utils/journeys'
import { readAnalyticsOverview } from '../../server/utils/analytics-overview'
import type { DbCampaignRow } from '../../server/utils/campaign-mapper'

const slug = 'bellarti-test'
const phone = '+79161234567'
const recipient = '7654321'
const env = environment.getAppEnv({
  NODE_ENV: 'test',
  GIFT_TELEGRAM_NAME: 'clinic_bot',
  GIFT_TELEGRAM_TOKEN: 'tg-test',
  GIFT_TELEGRAM_SECRET: 't'.repeat(40),
  GIFT_MAX_NAME: 'clinic_max',
  GIFT_MAX_TOKEN: 'max-test',
  GIFT_MAX_SECRET: 'm'.repeat(40),
})
const tg = giftBot('telegram', env)!
const max = giftBot('max', env)!
let db: ReturnType<typeof createTestDb>['sqlite']
beforeEach(() => {
  vi.spyOn(environment, 'getAppEnv').mockReturnValue(env)
  const h = createTestDb(':memory:')
  db = h.sqlite
  seedActiveCampaign(h)
})
afterEach(() => {
  db.close()
  vi.restoreAllMocks()
})

function configure(giftMethod: string, botPhoneRequired: boolean) {
  db.prepare('UPDATE campaigns SET appearance_config_json=?').run(
    JSON.stringify({ giftMethod, botPhoneRequired, pageLayout: 'spin_first', allowRespin: true })
  )
}
function reserve(bot: GiftBot) {
  const draw = holdPrize(db, { slug, revision: 1, action: 'draw' })
  if (!draw.ok) throw Error(draw.message)
  const body = giftLinkSchema.parse({
    revision: 1,
    channel: bot.channel,
    pdnConsent: true,
    selection: { sectorId: draw.prize.winningSectorId, respun: false },
    attribution: {
      utmSource: 'test',
      utmTerm: phone,
      entryUrl: 'https://example.org/',
      referrer: 'https://example.org/',
    },
  })
  const url = createGiftLink(db, slug, draw.token, body, bot)!
  const start = new URL(url).searchParams.get('start')!
  expect(url).not.toContain(draw.token)
  expect(start).toHaveLength(32)
  return { start, body, token: draw.token }
}

describe('guest bot issuance', () => {
  it.each([tg, max])(
    'issues without a number exactly once in $channel and scrubs the queue',
    async (bot) => {
      configure(bot.channel, false)
      const { start, token, body } = reserve(bot)
      expect(
        executeAtomicSpin(db, {
          campaignSlug: slug,
          canonicalPhone: phone,
          token,
          selection: body.selection,
          clientIp: '',
          userAgent: '',
          pdnConsent: true,
          idempotencyKey: randomUUID(),
        })
      ).toMatchObject({ ok: false })
      const context = db.prepare('SELECT context_json FROM gift_links').pluck().get() as string
      expect(JSON.parse(context).attribution).toEqual({ utmSource: 'test' })
      expect(claimFromBot(db, bot, { recipient, start })).toBeNull()
      expect(claimFromBot(db, bot, { recipient, start })?.text).toMatch(/вернитесь на страницу/)
      const row = db
        .prepare(
          'SELECT l.id,l.canonical_phone,e.code,e.recovery_token_hash FROM entitlements e JOIN leads l ON e.lead_id=l.id'
        )
        .get() as { id: string; code: string }
      expect(row).toMatchObject({
        canonical_phone: null,
        recovery_token_hash: sha256Hex(heldRecoveryCredential(slug, token)),
      })
      expect(lookupCertificates(db, { q: row.code }).matches[0]).toMatchObject({
        canonicalPhone: '',
        transferability: 'CODE_BOUND',
      })
      expect(db.prepare('SELECT * FROM gift_links').all()).toHaveLength(0)
      expect(claimFromBot(db, bot, { recipient, start: reserve(bot).start })?.text).toMatch(
        /уже участвовал/
      )
      expect(db.prepare('SELECT SUM(issued_count) FROM campaign_sectors').pluck().get()).toBe(1)
      await deliverGifts(db, async () => false)
      expect(claimFromBot(db, bot, { recipient, start })?.text).toMatch(/вернитесь на страницу/)
      db.exec('UPDATE gift_deliveries SET next_ms=0')
      const send = vi.fn(async () => true)
      await deliverGifts(db, send)
      await deliverGifts(db, send)
      expect(claimFromBot(db, bot, { recipient, start })?.text).toMatch(/уже отправлен/)
      expect(send).toHaveBeenCalledExactlyOnceWith(
        bot,
        recipient,
        expect.objectContaining({
          text: expect.stringContaining(row.code),
          bookingUrl: expect.stringMatching(/^https:/),
        })
      )
      expect(db.prepare('SELECT recipient FROM gift_deliveries').pluck().get()).toBeNull()
      eraseLeadsPiiAtomic(db, {
        leadIds: [row.id],
        actorRole: 'admin_marketer',
        actorUserId: 'u-admin',
      })
      expect(db.prepare('SELECT * FROM gift_deliveries').all()).toHaveLength(0)
      expect(db.prepare('SELECT status FROM entitlements').pluck().get()).toBe('VOIDED')
    }
  )
  it('requires the contact of the same account, invalidates stale links and preserves stock', () => {
    configure('choice', true)
    const { start, token, body } = reserve(tg)
    const next = createGiftLink(db, slug, token, { ...body, channel: 'max' }, max)!
    expect(claimFromBot(db, tg, { recipient, start })?.text).toContain('не действует')
    const replacement = new URL(next).searchParams.get('start')!
    expect(claimFromBot(db, max, { recipient, start: replacement })).toMatchObject({
      askPhone: true,
    })
    claimFromBot(db, max, { recipient: '298', start: replacement })
    claimFromBot(db, max, { recipient: '298', phone })
    expect(claimFromBot(db, max, { recipient, phone: null })).toMatchObject({ askPhone: true })
    expect(db.prepare('SELECT * FROM leads').all()).toHaveLength(0)
    claimFromBot(db, max, { recipient, phone })
    expect(db.prepare('SELECT canonical_phone FROM leads').pluck().get()).toBe(phone)
    const later = reserve(tg)
    claimFromBot(db, tg, { recipient, start: later.start })
    expect(claimFromBot(db, tg, { recipient, phone })?.text).toMatch(/уже участвовал/)
    expect(db.prepare('SELECT * FROM leads').all()).toHaveLength(1)
  })
  it('rejects stale, expired and re-spun claims and missing consent', () => {
    configure('telegram', false)
    const { token, start, body } = reserve(tg)
    expect(giftLinkSchema.safeParse({ ...body, pdnConsent: false }).success).toBe(false)
    expect(createGiftLink(db, slug, token, { ...body, channel: 'max' }, max)).toBeNull()
    holdPrize(db, { slug, revision: 1, action: 'respin', token })
    expect(claimFromBot(db, tg, { recipient, start })?.text).toContain('не действует')
    const another = reserve(tg)
    db.exec('UPDATE spin_holds SET expires_ms=1')
    claimFromBot(db, tg, { recipient, start: another.start })
    expect(db.prepare('SELECT * FROM leads').all()).toHaveLength(0)
  })
  it('answers a bare start and a late contact, but not a retried contact after issue', () => {
    configure('telegram', true)
    const bare = parseGiftEvent(tg, {
      message: { chat: { id: 5, type: 'private' }, from: { id: 5, is_bot: false }, text: '/start' },
    })
    expect(bare).toEqual({ recipient: '5', start: '' })
    expect(claimFromBot(db, tg, bare!)?.text).toMatch(/кнопкой на странице акции/)
    expect(
      parseGiftEvent(max, { update_type: 'bot_started', user: { user_id: 5 }, payload: null })
    ).toEqual({ recipient: '5', start: '' })
    expect(
      parseGiftEvent(tg, {
        message: {
          chat: { id: 5, type: 'private' },
          from: { id: 5, is_bot: false },
          text: '/start broken',
        },
      })
    ).toEqual({ recipient: '5', start: '' })
    const late = reserve(tg)
    claimFromBot(db, tg, { recipient, start: late.start })
    // /start from the menu while the number is awaited keeps the contact button.
    expect(claimFromBot(db, tg, { recipient, start: '' })).toMatchObject({ askPhone: true })
    db.exec('UPDATE spin_holds SET expires_ms=1')
    expect(claimFromBot(db, tg, { recipient, phone })?.text).toContain('не действует')
    const { start } = reserve(tg)
    claimFromBot(db, tg, { recipient, start })
    expect(claimFromBot(db, tg, { recipient, phone })).toBeNull()
    expect(db.prepare('SELECT count(*) FROM leads').pluck().get()).toBe(1)
    expect(claimFromBot(db, tg, { recipient, phone })).toBeNull()
  })
  it('tells the owner of a forwarded link that another account has taken the gift', async () => {
    configure('telegram', false)
    const { start } = reserve(tg)
    expect(claimFromBot(db, tg, { recipient: '999', start })).toBeNull()
    await deliverGifts(db, async () => true)
    expect(claimFromBot(db, tg, { recipient: '999', start })?.text).toMatch(/уже отправлен/)
    expect(claimFromBot(db, tg, { recipient, start })?.text).toMatch(/другом аккаунте/)
    // A failed start keeps its link, but a campaign without a number never asks for one.
    expect(claimFromBot(db, tg, { recipient: '999', start: reserve(tg).start })?.text).toMatch(
      /уже участвовал/
    )
    expect(claimFromBot(db, tg, { recipient: '999', start: '' })).not.toHaveProperty('askPhone')
  })
  it('moves a delivery for a disconnected bot out of the head of the queue', async () => {
    configure('max', false)
    claimFromBot(db, max, { recipient, start: reserve(max).start })
    vi.mocked(environment.getAppEnv).mockReturnValue({ ...env, GIFT_MAX_TOKEN: '' })
    const send = vi.fn(async () => true)
    const before = Date.now()
    await deliverGifts(db, send)
    expect(send).not.toHaveBeenCalled()
    expect(db.prepare('SELECT next_ms FROM gift_deliveries').pluck().get()).toBeGreaterThan(
      before + 60000
    )
  })
  it('blocks a shared code or an unconfigured delivery channel before publication', () => {
    configure('choice', false)
    const draft = loadAdminCampaignDetail(db, 'cmp-1')!.editor
    draft.sectors[0]!.codeMode = 'STATIC'
    const { issues } = validateCampaignConfig(draft, { availableBots: ['telegram'] })
    expect(issues.map((i) => i.code)).toEqual(
      expect.arrayContaining(['BOT_STATIC', 'GIFT_BOT_UNAVAILABLE'])
    )
  })
  it('accepts only self contacts from private Telegram chats and authenticated MAX cards', () => {
    const message = {
      chat: { id: 123, type: 'private' },
      from: { id: 123, is_bot: false },
      contact: { phone_number: phone, user_id: 123 },
    }
    expect(parseGiftEvent(tg, { message })).toEqual({ recipient: '123', phone })
    message.contact.user_id = 456
    expect(parseGiftEvent(tg, { message })).toMatchObject({ phone: null })
    message.chat.type = 'group'
    expect(parseGiftEvent(tg, { message })).toBeNull()
    const vcf_info = 'BEGIN:VCARD\r\nTEL;TYPE=cell:79161234567\r\nEND:VCARD\r\n'
    const payload = {
      vcf_info,
      hash: createHmac('sha256', max.token).update(vcf_info).digest('hex'),
    }
    const update = {
      update_type: 'message_created',
      message: {
        recipient: { chat_type: 'dialog' },
        sender: { user_id: 123 },
        body: { attachments: [{ type: 'contact', payload }] },
      },
    }
    expect(parseGiftEvent(max, update)).toMatchObject({ phone })
    payload.hash = 'wrong'
    expect(parseGiftEvent(max, update)).toMatchObject({ phone: null })
    expect(matchesSecret(max.secret, tg.secret)).toBe(false)
    expect(giftBot('telegram', { ...env, GIFT_MAX_TOKEN: env.GIFT_TELEGRAM_TOKEN })).toBeNull()
  })
  it.each([tg, max])(
    'sends a native contact request via $channel without contacting providers',
    async (bot) => {
      const request = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue(Response.json({ ok: true, message: {} }))
      expect(await sendGiftMessage(bot, recipient, { text: 'Подарок', askPhone: true })).toBe(true)
      expect(request.mock.calls[0]?.[1]?.body).toContain('request_contact')
    }
  )
  it('counts a chat link without a gift as abandoned and an issued one under its channel', () => {
    configure('choice', false)
    const campaign = db.prepare('SELECT * FROM campaigns WHERE slug=?').get(slug) as DbCampaignRow
    const journey = randomUUID()
    const now = Date.now()
    markJourney(db, campaign, journey, now - 1000, 'open')
    const draw = holdPrize(db, { slug, revision: 1, action: 'draw' })
    if (!draw.ok) throw Error(draw.message)
    const body = giftLinkSchema.parse({
      revision: 1,
      channel: 'max',
      pdnConsent: true,
      journey,
      selection: { sectorId: draw.prize.winningSectorId, respun: false },
    })
    createGiftLink(db, slug, draw.token, body, max)
    const url = createGiftLink(db, slug, draw.token, { ...body, channel: 'telegram' }, tg)!
    // Read after the 5-minute reservation: until then the guest may still press Start.
    const window = { fromMs: now - 86_400_000, toMs: null, nowMs: now + 6 * 60_000 }
    const report = () => readAnalyticsOverview(db, { ...window, campaignId: null })
    // Switching to Telegram keeps the first opening and records the latest channel.
    expect(report().giftChannels).toEqual([
      { channel: 'phone', issued: 0, redeemed: 0, abandoned: null },
      { channel: 'telegram', issued: 0, redeemed: 0, abandoned: 1 },
      { channel: 'max', issued: 0, redeemed: 0, abandoned: 0 },
    ])
    const start = new URL(url).searchParams.get('start')!
    expect(claimFromBot(db, tg, { recipient, start })).toBeNull()
    const after = report()
    expect(after.giftChannels[1]).toEqual({
      channel: 'telegram',
      issued: 1,
      redeemed: 0,
      abandoned: 0,
    })
    db.prepare("UPDATE entitlements SET status='REDEEMED',redeemed_at_ms=?").run(now + 86400000)
    const nextDay = readAnalyticsOverview(db, {
      campaignId: null,
      fromMs: now + 86400000,
      toMs: null,
      nowMs: now + 86400001,
    })
    expect(nextDay.hasData).toBe(true)
    expect(nextDay.timeline.redeemedTotal).toBe(1)
    expect(nextDay.kpis.redeemed).toBe(0)
    expect(after.timeline.unit).toBe('day')
    // Yesterday and today; one more only if the test crosses Moscow midnight.
    expect(after.timeline.buckets.length).toBeGreaterThanOrEqual(2)
    expect(after.timeline.buckets.reduce((n, b) => n + b.issued, 0)).toBe(1)
    // A long range is shown by Monday-based weeks.
    const long = readAnalyticsOverview(db, {
      ...window,
      fromMs: now - 100 * 86_400_000,
      campaignId: null,
    })
    expect(long.timeline.unit).toBe('week')
    expect(
      long.timeline.buckets.every((b) => new Date(b.fromYmd + 'T00:00:00Z').getUTCDay() === 1)
    ).toBe(true)
    expect(long.timeline.buckets.reduce((n, b) => n + b.issued, 0)).toBe(1)
  })
})
