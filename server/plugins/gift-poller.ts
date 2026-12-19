import { getSqlite } from '../db/client'
import { deliverGifts } from '../utils/gift-outbox'
import { errorFields, logger } from '../utils/logger'
import { getAppEnv } from '../utils/env'

export default defineNitroPlugin((nitro) => {
  if (getAppEnv().NODE_ENV === 'test') return
  let busy = false
  const timer = setInterval(async () => {
    if (busy) return
    busy = true
    try {
      await deliverGifts(getSqlite())
    } catch (err) {
      logger.warn(errorFields(err), 'Gift delivery cycle failed')
    } finally {
      busy = false
    }
  }, 2500)
  timer.unref()
  nitro.hooks.hook('close', () => {
    clearInterval(timer)
  })
})
