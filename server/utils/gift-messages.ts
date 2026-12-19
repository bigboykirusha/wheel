import { createHmac } from 'node:crypto'
import { z } from 'zod'
import { normalizePhoneToE164 } from '../../shared/domain/phone'
import { getAppEnv } from './env'
import { matchesSecret, type GiftBot } from './gift-bot-config'

const id = z.number().int().positive()
const telegramUpdate = z.object({
  message: z.object({
    date: z.number().int().optional(),
    from: z.object({ id, is_bot: z.literal(false) }),
    chat: z.object({ id, type: z.literal('private') }),
    text: z.string().optional(),
    contact: z.object({ phone_number: z.string().max(32), user_id: id.optional() }).optional(),
  }),
})
const maxUser = z.object({ user_id: id, is_bot: z.literal(false).optional() })
const maxUpdate = z.discriminatedUnion('update_type', [
  z.object({
    update_type: z.literal('bot_started'),
    user: maxUser,
    payload: z.string().max(128).nullish(),
  }),
  z.object({
    update_type: z.literal('message_created'),
    timestamp: z.number().int().optional(),
    message: z.object({
      sender: maxUser,
      recipient: z.object({ chat_type: z.literal('dialog') }),
      body: z.object({
        attachments: z
          .array(z.object({ type: z.string(), payload: z.unknown() }))
          .max(20)
          .nullish(),
      }),
    }),
  }),
])
const signedContact = z.object({
  vcf_info: z.string().max(4096),
  hash: z.string().max(128),
  max_info: z.object({ user_id: id.optional() }).nullish(),
})

function maxPhone(bot: GiftBot, userId: number, payload: unknown) {
  const parsed = signedContact.safeParse(payload)
  if (!parsed.success) return null
  const { vcf_info, hash, max_info } = parsed.data
  if (max_info?.user_id && max_info.user_id !== userId) return null
  const card = vcf_info.replaceAll('\\r\\n', '\r\n')
  const signature = createHmac('sha256', bot.token).update(card).digest()
  if (
    !matchesSecret(signature.toString('hex'), hash) &&
    !matchesSecret(signature.toString('base64'), hash)
  )
    return null
  const numbers = [...card.matchAll(/^TEL(?:;[^:\r\n]*)?:(\+?\d{10,15})\r?$/gim)]
  return numbers.length === 1 ? normalizePhoneToE164(numbers[0]?.[1]) : null
}

export type GiftEvent =
  | { recipient: string; start: string }
  | { recipient: string; phone: string | null; sentMs?: number }
export function parseGiftEvent(bot: GiftBot, body: unknown): GiftEvent | null {
  if (bot.channel === 'telegram') {
    const parsed = telegramUpdate.safeParse(body)
    if (!parsed.success) return null
    const { chat, from, text, contact } = parsed.data.message
    if (chat.id !== from.id) return null
    const recipient = String(from.id)
    // Any /start from the menu or a mangled link gets the same guidance as a bare one.
    const start = text?.match(/^\/start(?:@\w+)?(?:\s+(\S+))?$/)
    if (start)
      return {
        recipient,
        start: start[1] && /^[a-zA-Z0-9_-]{32}$/.test(start[1]) ? start[1] : '',
      }
    if (contact)
      return {
        recipient,
        sentMs: parsed.data.message.date ? parsed.data.message.date * 1000 : undefined,
        phone: contact.user_id === from.id ? normalizePhoneToE164(contact.phone_number) : null,
      }
    return null
  }
  const parsed = maxUpdate.safeParse(body)
  if (!parsed.success) return null
  const update = parsed.data
  if (update.update_type === 'bot_started')
    return {
      recipient: String(update.user.user_id),
      start: update.payload && /^[a-zA-Z0-9_-]{32}$/.test(update.payload) ? update.payload : '',
    }
  const sender = update.message.sender.user_id
  const contact = update.message.body.attachments?.find((a) => a.type === 'contact')
  return contact
    ? {
        recipient: String(sender),
        sentMs: update.timestamp,
        phone: maxPhone(bot, sender, contact.payload),
      }
    : null
}

export interface GiftMessage {
  text: string
  askPhone?: boolean
  bookingUrl?: string
  bookingLabel?: string
}
export async function sendGiftMessage(bot: GiftBot, recipient: string, message: GiftMessage) {
  const telegram = bot.channel === 'telegram'
  const { text, askPhone, bookingUrl, bookingLabel = 'Записаться' } = message
  const contact = 'Поделиться номером'
  const buttons = askPhone
    ? [[{ type: 'request_contact', text: contact }]]
    : bookingUrl
      ? [[{ type: 'link', text: bookingLabel, url: bookingUrl }]]
      : null
  const markup = askPhone
    ? {
        keyboard: [[{ text: contact, request_contact: true }]],
        resize_keyboard: true,
        one_time_keyboard: true,
      }
    : bookingUrl
      ? { inline_keyboard: [[{ text: bookingLabel, url: bookingUrl }]] }
      : { remove_keyboard: true }
  const url = telegram
    ? getAppEnv().TELEGRAM_API_BASE_URL.replace(/\/$/, '') + '/bot' + bot.token + '/sendMessage'
    : 'https://platform-api2.max.ru/messages?user_id=' + recipient
  try {
    const response = await fetch(url, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
      headers: {
        'Content-Type': 'application/json',
        ...(!telegram ? { Authorization: bot.token } : {}),
      },
      body: JSON.stringify(
        telegram
          ? {
              chat_id: recipient,
              text,
              reply_markup: markup,
              link_preview_options: { is_disabled: true },
            }
          : {
              text,
              attachments: buttons
                ? [{ type: 'inline_keyboard', payload: { buttons } }]
                : undefined,
            }
      ),
    })
    if (!response.ok) return false
    const result = (await response.json()) as { ok?: boolean; message?: unknown }
    return telegram ? result.ok === true : !!result.message
  } catch {
    // Native network errors can contain the full Telegram URL, including its token.
    return false
  }
}
