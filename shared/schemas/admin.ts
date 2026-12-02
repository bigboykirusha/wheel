import { z } from 'zod'
import { FOLLOW_UP_STATUSES, STAFF_ROLES } from '../constants/domain'

export const redeemEntitlementSchema = z.object({
  note: z.string().trim().max(400).optional().default(''),
})

export const extendEntitlementSchema = z.object({
  newExpiresDate: z.string().trim().min(8, 'Укажите новую дату окончания').max(20),
  reason: z.string().trim().min(3, 'Укажите причину продления (минимум 3 символа)').max(400),
})

export const voidEntitlementSchema = z.object({
  reason: z.string().trim().min(3, 'Укажите причину аннулирования (минимум 3 символа)').max(400),
})

export const unredeemEntitlementSchema = z.object({
  reason: z.string().trim().min(3, 'Укажите причину отмены погашения (минимум 3 символа)').max(400),
})

export const updateLeadFollowUpSchema = z.object({
  followUpStatus: z.enum(FOLLOW_UP_STATUSES).optional(),
  followUpNote: z.string().trim().max(1000).optional(),
})

export const updateClinicSettingsSchema = z.object({
  telegramEnabled: z.boolean().optional(),
  telegramChatIds: z.array(z.string().trim().min(1).max(64)).max(10).optional(),
  telegramIncludePii: z.boolean().optional(),
  telegramIncludePiiConfirmed: z.boolean().optional(),
  telegramIncludeUtm: z.boolean().optional(),
  yandexMetricaId: z.string().trim().max(32).optional(),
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
  resetTwoFactor: z.boolean().optional(),
  newPassword: z.string().min(12).max(128).optional(),
})

export const dsarPhoneLookupSchema = z.object({
  phone: z.string().trim().min(6).max(32),
})

export const dsarEraseByPhoneSchema = z.object({
  phone: z.string().trim().min(6).max(32),
  confirmVoidActive: z.boolean().default(true),
})
