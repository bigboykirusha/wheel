import { z } from 'zod'
import {
  type EntitlementEffectiveStatus,
  type FollowUpStatus,
  CONTACT_NOTES,
  OPERATION_REASONS,
  REDEMPTION_NOTES,
  FOLLOW_UP_STATUSES,
  STAFF_ROLES,
} from '../constants/domain'

export const redeemEntitlementSchema = z.object({
  note: z
    .enum(['', ...REDEMPTION_NOTES])
    .optional()
    .default(''),
})

export const extendEntitlementSchema = z.object({
  newExpiresDate: z.string().trim().min(8, 'Укажите новую дату окончания').max(20),
  reason: z.enum(OPERATION_REASONS),
})

export const voidEntitlementSchema = z.object({
  reason: z.enum(OPERATION_REASONS),
})

export const unredeemEntitlementSchema = z.object({
  reason: z.enum(OPERATION_REASONS),
})

export const updateLeadFollowUpSchema = z.object({
  followUpStatus: z.enum(FOLLOW_UP_STATUSES).optional(),
  followUpNote: z.enum(['', ...CONTACT_NOTES]).optional(),
})

/** Reception's result of a reminder call from the expiring-certificates queue. */
const FOLLOW_UP_OUTCOMES = ['NO_ANSWER', 'CONTACTED', 'BOOKED', 'LOST'] as const
export type FollowUpOutcome = (typeof FOLLOW_UP_OUTCOMES)[number]

export const recordFollowUpOutcomeSchema = z.object({
  outcome: z.enum(FOLLOW_UP_OUTCOMES),
  note: z
    .enum(['', ...CONTACT_NOTES])
    .optional()
    .default(''),
})

export const updateClinicSettingsSchema = z.object({
  telegramEnabled: z.boolean().optional(),
  telegramChatIds: z
    .array(
      z
        .string()
        .trim()
        .regex(
          /^(-?\d{5,20}|@[A-Za-z][A-Za-z0-9_]{4,31})$/,
          'Chat ID — число (например, -1001234567890) или @имя_канала'
        )
    )
    .max(10)
    .optional(),
  yandexMetricaId: z
    .string()
    .trim()
    .regex(/^\d{0,12}$/, 'Номер счётчика Метрики — только цифры')
    .optional(),
  vkPixelId: z.string().trim().max(32).optional(),
  defaultSqnsBookingUrl: z.string().trim().max(500).optional(),
  clinicIpAllowlist: z.string().trim().max(1000).optional(),
  dataRetentionDays: z.number().int().min(30).max(3650).optional(),
})

export const createStaffSchema = z.object({
  name: z.string().trim().min(2, 'Укажите имя сотрудника').max(120),
  email: z.string().trim().email('Некорректный email').max(160),
  role: z.enum(STAFF_ROLES),
  password: z.string().min(12, 'Пароль должен содержать не менее 12 символов').max(128),
})

export const updateStaffSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  role: z.enum(STAFF_ROLES).optional(),
  isActive: z.boolean().optional(),
  newPassword: z.string().min(12).max(128).optional(),
})

export const dsarPhoneLookupSchema = z.object({
  phone: z.string().trim().min(6).max(32),
})

export const dsarEraseByPhoneSchema = z.object({
  phone: z.string().trim().min(6).max(32),
  confirmVoidActive: z.boolean().default(true),
})

export interface LeadListItemDTO {
  leadId: string
  opaqueId: string
  entitlementId: string
  campaignId: string
  campaignName: string
  campaignSlug: string
  customerName: string
  canonicalPhone: string
  phoneFormatted: string
  email: string
  messenger: string
  prizeNominal: string
  benefitKind: string
  valuationRub: number | null
  prizeTitle: string
  eligibleServices: string
  minCheckRub: number | null
  code: string
  codeMode: 'AUTO_GENERATED' | 'STATIC'
  status: EntitlementEffectiveStatus
  followUpStatus: FollowUpStatus
  staffNote: string
  issuedAtMsk: string
  expiresAtMsk: string
  redeemedAtMsk: string | null
  redeemedBy: string | null
  voidReason: string | null
  telegramStatus: 'SENT' | 'FAILED' | 'PENDING' | 'CANCELLED' | 'NONE'
  telegramError: string | null
  utmSource: string
  utmMedium: string
  utmCampaign: string
  deviceType: string
  marketingConsent: boolean
  isErased: boolean
}
