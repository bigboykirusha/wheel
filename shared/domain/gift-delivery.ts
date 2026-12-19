export const giftMethods = ['phone', 'telegram', 'max', 'choice'] as const
export type GiftMethod = (typeof giftMethods)[number]
export const botChannels = ['telegram', 'max'] as const
export type BotChannel = (typeof botChannels)[number]
/** How a certificate was claimed: on the site by phone or in a bot. */
export type GiftChannel = 'phone' | BotChannel
export const giftLabels: Record<GiftMethod, string> = {
  phone: 'По телефону',
  telegram: 'Telegram',
  max: 'MAX',
  choice: 'На выбор гостя',
}
export function enabledBots(method: GiftMethod) {
  return botChannels.filter((channel) => method === 'choice' || method === channel)
}
export function allowsWebClaim(method: GiftMethod) {
  return method === 'phone' || method === 'choice'
}
/** Bots a guest can pick on the page: the server's connected list, else the configured method. */
export function guestBotChannels(campaign: {
  giftMethod?: GiftMethod
  availableBots?: BotChannel[]
}): BotChannel[] {
  return campaign.availableBots ?? enabledBots(campaign.giftMethod ?? 'phone')
}
