import pino from 'pino'
import { getAppEnv } from './env'

const REDACTED_PATHS = [
  'req.headers.cookie',
  'req.headers.authorization',
  'res.headers["set-cookie"]',
  '*.phone',
  '*.canonicalPhone',
  '*.canonical_phone',
  '*.email',
  '*.displayName',
  '*.display_name',
  '*.password',
  '*.totpCode',
  '*.backupCode',
  '*.idempotencyKey',
  '*.recoverySecret',
  '*.token',
]

export const logger = pino({
  level: getAppEnv().LOG_LEVEL,
  redact: {
    paths: REDACTED_PATHS,
    censor: '[REDACTED]',
  },
})
