import { createHmac } from 'node:crypto'
import { cleanAttribution } from '../../shared/domain/attribution'
import { enabledBots } from '../../shared/domain/gift-delivery'
import { giftLinkSchema, type GiftLinkRequest } from '../../shared/schemas/public'
import type { SqliteClient } from '../db/client'
import {
  issuanceWindow,
  parseCampaignConfigs,
  safeJsonParse,
  type DbCampaignRow,
} from './campaign-mapper'
import { generateOpaqueToken, sha256Hex } from './crypto'
import { getAppEnv } from './env'
import type { GiftBot } from './gift-bot-config'
import type { GiftEvent, GiftMessage } from './gift-messages'
import { journeyHash } from './journeys'
import { heldRecoveryCredential } from './recovery'
import { executeAtomicSpin } from './spin-engine'
import { readHold } from './spin-holds'

export function createGiftLink(
  db: SqliteClient,
  slug: string,
  token: string,
  body: GiftLinkRequest,
  bot: GiftBot
) {
  return db
    .transaction(() => {
      const now = Date.now()
      const campaign = db.prepare('SELECT * FROM campaigns WHERE slug=?').get(slug) as
        DbCampaignRow | undefined
      if (
        !campaign ||
        campaign.status !== 'ACTIVE' ||
        campaign.offer_revision !== body.revision ||
        issuanceWindow(campaign, now) === 'ended'
      )
        return null
      const { valid, appearance } = parseCampaignConfigs(campaign)
      if (
        !valid ||
        body.channel !== bot.channel ||
        !enabledBots(appearance.giftMethod).includes(bot.channel)
      )
        return null
      const hold = readHold(db, campaign, token, now)
      if (
        !hold ||
        hold.contact_tag ||
        hold.sector_id !== body.selection.sectorId ||
        !!hold.respun !== body.selection.respun
      )
        return null
      const ref = generateOpaqueToken()
      const context = {
        ...body,
        altchaPayload: undefined,
        attribution: {
          ...cleanAttribution(body.attribution),
          deviceType: body.attribution?.deviceType,
        },
      }
      // Switching channels revokes any previous link and pending contact prompt for this hold.
      db.prepare(
        `INSERT OR REPLACE INTO gift_links(hold_hash,start_hash,channel,context_json,recovery_hash,created_ms)
      VALUES(?,?,?,?,?,?)`
      ).run(
        hold.token_hash,
        sha256Hex(ref),
        bot.channel,
        JSON.stringify(context),
        sha256Hex(heldRecoveryCredential(slug, token)),
        now
      )
      // Links expire with the hold; the journey keeps that a chat was opened, for analytics.
      if (body.journey && !body.untracked)
        db.prepare(
          `UPDATE journeys SET bot_link_ms=coalesce(bot_link_ms,?),bot_channel=?
            WHERE id=? AND campaign_id=? AND issued_ms IS NULL`
        ).run(now, bot.channel, journeyHash(campaign, body.journey), campaign.id)
      return bot.link + '?start=' + ref
    })
    .immediate()
}

interface PendingLink {
  hold_hash: string
  start_hash: string
  account_hash: string | null
  recovery_hash: string
  context_json: string
  created_ms: number
  slug: string
}
const expired = {
  text: 'Ссылка больше не действует. Вернитесь на страницу акции, чтобы проверить подарок.',
}
const alreadySent = {
  text: 'Подарок уже отправлен в этот чат. Промокод — в сообщении выше.',
}
const claimedElsewhere = {
  text: 'Подарок по этой ссылке уже получен в другом аккаунте.',
}
const askPhone = {
  text: 'Для получения подарка поделитесь своим номером с помощью кнопки ниже.',
  askPhone: true,
}
const unlinked = {
  text: 'Чтобы получить подарок, откройте этот чат кнопкой на странице акции после розыгрыша.',
}
export function claimFromBot(db: SqliteClient, bot: GiftBot, event: GiftEvent): GiftMessage | null {
  const env = getAppEnv()
  const account = createHmac('sha256', env.BETTER_AUTH_SECRET)
    .update('gift:' + bot.channel + ':' + event.recipient)
    .digest('hex')
  return db
    .transaction(() => {
      const now = Date.now()
      const starting = 'start' in event
      if (starting && !event.start) {
        // /start from the menu while a number is awaited must keep the contact button.
        const awaiting = db
          .prepare(
            `SELECT c.* FROM gift_links g JOIN spin_holds h ON g.hold_hash=h.token_hash
          JOIN campaigns c ON c.id=h.campaign_id
          WHERE g.channel=? AND g.account_hash=? AND h.expires_ms>? AND h.revision=c.offer_revision`
          )
          .get(bot.channel, account, now) as DbCampaignRow | undefined
        const config = awaiting && parseCampaignConfigs(awaiting)
        return config &&
          config.valid &&
          awaiting.status === 'ACTIVE' &&
          enabledBots(config.appearance.giftMethod).includes(bot.channel) &&
          config.appearance.botPhoneRequired
          ? askPhone
          : unlinked
      }
      const link = db
        .prepare(
          `SELECT g.*,c.slug FROM gift_links g JOIN spin_holds h ON g.hold_hash=h.token_hash
      JOIN campaigns c ON c.id=h.campaign_id WHERE g.channel=? AND h.expires_ms>? AND h.revision=c.offer_revision
      AND ${starting ? 'g.start_hash' : 'g.account_hash'}=?`
        )
        .get(bot.channel, now, starting ? sha256Hex(event.start) : account) as
        PendingLink | undefined
      if (!link && starting) {
        // A retried start after a successful issue must not send an expiry notice.
        const issued = db
          .prepare(
            `SELECT d.account_hash,d.sent_ms,e.status,e.expires_at_ms FROM entitlements e JOIN gift_deliveries d ON d.lead_id=e.lead_id
          WHERE e.idempotency_key_hash=?`
          )
          .get(sha256Hex('bot:' + sha256Hex(event.start))) as
          | { account_hash: string; sent_ms: number | null; status: string; expires_at_ms: number }
          | undefined
        if (issued) {
          if (issued.account_hash !== account) return claimedElsewhere
          if (issued.status !== 'ISSUED' || issued.expires_at_ms < now) return expired
          return issued.sent_ms !== null
            ? alreadySent
            : {
                text: 'Подарок закреплён. Чтобы увидеть код, вернитесь на страницу акции в том же браузере.',
              }
        }
      }
      if (!link || (link.account_hash && link.account_hash !== account)) {
        if (starting) return expired
        // A contact shared after the reservation ended still gets an answer,
        // except for a provider retry of the contact that has just issued the gift.
        const issued = db
          .prepare(
            `SELECT 1 FROM gift_deliveries d JOIN leads l ON l.id=d.lead_id
          WHERE d.account_hash=? AND l.created_at_ms>?`
          )
          .get(account, now - 3600000)
        return issued ? null : expired
      }
      // A delayed provider retry must not attach a previous contact to a new reservation.
      if (!starting && event.sentMs !== undefined && event.sentMs + 999 < link.created_ms)
        return null
      // A link stored by an older release may no longer match the schema: treat it as expired.
      const parsedBody = giftLinkSchema.safeParse(safeJsonParse(link.context_json, null))
      if (!parsedBody.success) return expired
      const body = parsedBody.data
      const campaign = db
        .prepare('SELECT * FROM campaigns WHERE slug=?')
        .get(link.slug) as DbCampaignRow
      const { valid, appearance } = parseCampaignConfigs(campaign)
      if (
        !valid ||
        campaign.status !== 'ACTIVE' ||
        !enabledBots(appearance.giftMethod).includes(bot.channel)
      )
        return expired
      if (starting) {
        // Only the most recent private request from this account can consume the next contact.
        db.prepare('DELETE FROM gift_links WHERE account_hash=? AND hold_hash<>?').run(
          account,
          link.hold_hash
        )
        db.prepare('UPDATE gift_links SET account_hash=? WHERE hold_hash=?').run(
          account,
          link.hold_hash
        )
      }
      if (appearance.botPhoneRequired && (starting || !event.phone))
        return {
          text: starting
            ? askPhone.text
            : 'Не удалось подтвердить номер. Нажмите «Поделиться номером» в этом чате.',
          askPhone: true,
        }
      if (!appearance.botPhoneRequired && !starting) return null
      const result = executeAtomicSpin(
        db,
        {
          campaignSlug: link.slug,
          revision: body.revision,
          selection: body.selection,
          attribution: body.attribution,
          journey: body.journey,
          untracked: body.untracked,
          idempotencyKey: 'bot:' + link.start_hash,
          canonicalPhone: starting ? null : event.phone,
          pdnConsent: true,
          clientIp: '',
          userAgent: bot.channel,
          bot: {
            channel: bot.channel,
            recipient: event.recipient,
            accountHash: account,
            holdHash: link.hold_hash,
            recoveryHash: link.recovery_hash,
            consentMs: link.created_ms,
          },
        },
        { appOrigin: env.ADMIN_APP_ORIGIN }
      )
      if (!result.ok) return { text: result.message }
      // The outbox was committed with the single entitlement. Do not send inside the transaction.
      return null
    })
    .immediate()
}
