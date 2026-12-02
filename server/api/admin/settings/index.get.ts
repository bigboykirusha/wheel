import { formatMskDateTimeRu } from '../../../../shared/domain/msk'
import { getSqlite } from '../../../db/client'
import { getClinicSettingsRow, safeJsonParse } from '../../../utils/campaign-mapper'
import { getAppEnv } from '../../../utils/env'
import { requireStaff } from '../../../utils/staff-guard'

export default defineEventHandler(async (event) => {
  await requireStaff(event, { roles: ['admin_marketer'] })
  const row = getClinicSettingsRow(getSqlite())
  const env = getAppEnv()

  return {
    settings: {
      telegramEnabled: Boolean(row.telegram_enabled),
      telegramChatIds: safeJsonParse<string[]>(row.telegram_chat_ids_json, []),
      telegramIncludePii: Boolean(row.telegram_include_pii),
      telegramIncludeUtm: Boolean(row.telegram_include_utm),
      telegramBotConfigured: Boolean(env.TELEGRAM_BOT_TOKEN),
      lastTelegramTestAtMsk: row.last_telegram_test_at_ms
        ? formatMskDateTimeRu(row.last_telegram_test_at_ms)
        : null,
      lastTelegramTestStatus: row.last_telegram_test_status || 'NONE',
      yandexMetricaId: row.yandex_metrica_id,
      vkPixelId: row.vk_pixel_id,
      defaultSqnsBookingUrl: row.default_sqns_booking_url,
      clinicIpAllowlist: row.clinic_ip_allowlist,
      dataRetentionDays: row.data_retention_days,
    },
  }
})
