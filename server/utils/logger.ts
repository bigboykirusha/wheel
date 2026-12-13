import pino from 'pino'
import { getAppEnv } from './env'

const PRIVATE_FIELDS = [
  'phone',
  'canonicalPhone',
  'canonical_phone',
  'name',
  'displayName',
  'display_name',
  'customerName',
  'email',
  'messenger',
  'password',
  'totpCode',
  'backupCode',
  'idempotencyKey',
  'recoverySecret',
  'token',
  'secret',
  'cookie',
  'authorization',
  'code',
  'attribution',
  'customFields',
  'query',
  'body',
  'customer_name',
  'phoneFormatted',
  'companyWebsite',
  'lead',
  'consentSnapshot',
  'session',
  'userAgent',
  'ipAddress',
  'otp',
  'recoveryToken',
  'accessToken',
  'refreshToken',
  'apiKey',
  'message',
  'reason',
  'note',
  'utmSource',
  'utmMedium',
  'utmCampaign',
  'utmContent',
  'utmTerm',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_source',
  'utm_content',
]
const REDACTED_PATHS = [
  'req.headers.cookie',
  'req.headers.authorization',
  'res.headers["set-cookie"]',
  'req.url',
  'err',
  ...PRIVATE_FIELDS.flatMap((field) => [field, '*.' + field, '*.*.' + field]),
]

export function createAppLogger(
  destination: pino.DestinationStream,
  level = getAppEnv().LOG_LEVEL
) {
  return pino(
    {
      level,
      redact: {
        paths: REDACTED_PATHS,
        censor: '[REDACTED]',
      },
    },
    destination
  )
}

export const logger = createAppLogger(process.stdout)
