import { formatMskDateTimeRu } from '../../../../shared/domain/msk'
import { getSqlite } from '../../../db/client'
import { getClinicSettingsRow } from '../../../utils/campaign-mapper'
import { getConfiguredTelegramChatIds } from '../../../utils/telegram-outbox'
import { getAppEnv } from '../../../utils/env'
import { requireStaff } from '../../../utils/staff-guard'

export default defineEventHandler(async (event) => {
  await requireStaff(event, { roles: ['admin_marketer'] })
  const db = getSqlite()
  const row = getClinicSettingsRow(db)
  const env = getAppEnv()

  return {
    settings: {
      revision: row.updated_at_ms,
      telegramEnabled: Boolean(row.telegram_enabled),
      telegramChatIds: getConfiguredTelegramChatIds(db, row).chatIds,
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
