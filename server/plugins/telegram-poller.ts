import { getSqlite } from '../db/client'
import { getAppEnv } from '../utils/env'
import { errorFields, logger } from '../utils/logger'
import { processPendingTelegramDeliveries } from '../utils/telegram-outbox'

export default defineNitroPlugin((nitroApp) => {
  const env = getAppEnv()
  if (env.NODE_ENV === 'test') return

  let inFlight = false
  const timer = setInterval(async () => {
    if (inFlight) return
    inFlight = true
    try {
      const sqlite = getSqlite()
      await processPendingTelegramDeliveries(sqlite, { limit: 10 })
    } catch (err) {
      logger.warn(errorFields(err), 'Telegram outbox poll cycle error')
    } finally {
      inFlight = false
    }
  }, 4000)

  if (typeof timer.unref === 'function') {
    timer.unref()
  }

  nitroApp.hooks.hook('close', () => {
    clearInterval(timer)
  })
})
