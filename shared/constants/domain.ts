export const STAFF_ROLES = ['admin_marketer', 'reception'] as const
export type StaffRole = (typeof STAFF_ROLES)[number]

export const CAMPAIGN_STATUSES = ['DRAFT', 'ACTIVE', 'PAUSED', 'ENDED'] as const
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number]

export const EXHAUSTED_SECTOR_MODES = ['MARK_DEPLETED', 'AUTO_HIDE'] as const
export type ExhaustedSectorMode = (typeof EXHAUSTED_SECTOR_MODES)[number]

export const COOLDOWN_MODES = ['INDEPENDENT', 'CLINIC_COOLDOWN_DAYS'] as const
export type CooldownMode = (typeof COOLDOWN_MODES)[number]

export const VALIDITY_MODES = ['FIXED_DATE', 'RELATIVE_DAYS'] as const
export type ValidityMode = (typeof VALIDITY_MODES)[number]

export const PRIZE_TYPES = ['FIXED_DISCOUNT', 'PERCENT_DISCOUNT', 'FREE_SERVICE_OR_GIFT'] as const
export type PrizeType = (typeof PRIZE_TYPES)[number]

export const CODE_MODES = ['AUTO_GENERATED', 'STATIC'] as const
export type CodeMode = (typeof CODE_MODES)[number]

export const ENTITLEMENT_STORED_STATUSES = ['ISSUED', 'REDEEMED', 'VOIDED'] as const
export type EntitlementStoredStatus = (typeof ENTITLEMENT_STORED_STATUSES)[number]

export type EntitlementEffectiveStatus = EntitlementStoredStatus | 'EXPIRED'

export const FOLLOW_UP_STATUSES = ['NEW', 'CONTACTED', 'BOOKED', 'WON', 'LOST'] as const
export type FollowUpStatus = (typeof FOLLOW_UP_STATUSES)[number]

export const TELEGRAM_DELIVERY_STATUSES = ['PENDING', 'SENT', 'FAILED', 'CANCELLED'] as const
export type TelegramDeliveryStatus = (typeof TELEGRAM_DELIVERY_STATUSES)[number]

export const CAMPAIGN_EVENT_TYPES = [
  'wheel_open',
  'wheel_lead_submit',
  'wheel_spin',
  'sqns_booking_click',
] as const
export type CampaignEventType = (typeof CAMPAIGN_EVENT_TYPES)[number]

// Keep the visible label, its link and the stored consent proof in sync. One quiet line on the
// form; the consent document behind the link names the operator and links the privacy policy.
export const PDN_CONSENT = {
  beforeLink: 'Даю согласие на ',
  consentLink: 'обработку данных',
} as const

// Asked on the certificate after a win, never on the form: the participant presses
// «Напомнить о подарке» and this caption sits right under the button. It names the
// channels the clinic actually uses (reminder calls from reception, messengers). The reminder queue
// only calls leads whose stored text equals the current one, so a change here needs fresh consent.
export const MARKETING_CONSENT = {
  beforeLink: 'Нажимая, вы даёте ',
  consentLink: 'согласие на рекламу',
  afterLink: ': позвоним или напишем в мессенджер о подарке и акциях Re’Me Clinic.',
} as const

export const AUDIT_CATEGORIES = ['CONFIG', 'ENTITLEMENT', 'ACCESS', 'AUTH'] as const
export type AuditCategory = (typeof AUDIT_CATEGORIES)[number]

/** 32-character unambiguous code alphabet (excludes 0, O, 1, I, l) per INV-3.2 / A11 */
export const UNAMBIGUOUS_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
export const MIN_AUTO_CODE_RANDOM_LENGTH = 8

export const RESERVED_SLUGS = new Set([
  'admin',
  'api',
  'auth',
  'c',
  'healthz',
  'uploads',
  'assets',
  '_nuxt',
])
