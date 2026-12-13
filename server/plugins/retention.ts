import { logger } from '../utils/logger'
import { getSqlite } from '../db/client'
import { runRetentionBatch } from '../utils/retention'

export default defineNitroPlugin((nitro) => {
  const timer = setInterval(() => {
    try {
      runRetentionBatch(getSqlite())
    } catch {
      logger.error('Retention job failed')
    }
  }, 60000)
  timer.unref()
  nitro.hooks.hook('close', () => clearInterval(timer))
})
