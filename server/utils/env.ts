import { z } from 'zod'

const originSchema = z.url().transform((value, ctx) => {
  const url = new URL(value)
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    ctx.addIssue({ code: 'custom', message: 'Expected an HTTP(S) origin without a path' })
    return z.NEVER
  }
  return url.origin
})

const optionalOrigin = z.preprocess(
  (value) => (typeof value === 'string' ? value.trim() || undefined : value),
  originSchema.optional()
)

const rawEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_ORIGIN: originSchema.default('http://localhost:3000'),
  PUBLIC_APP_ORIGIN: optionalOrigin,
  ADMIN_APP_ORIGIN: optionalOrigin,
  DATABASE_PATH: z.string().min(1).default('./data/wheel.db'),
  UPLOADS_DIR: z.string().min(1).default('./data/uploads'),
  BETTER_AUTH_SECRET: z
    .string()
    .min(32, 'BETTER_AUTH_SECRET must be at least 32 characters')
    .default('dev-only-insecure-secret-change-me-32-chars-minimum'),
  BETTER_AUTH_URL: optionalOrigin,
  TILDA_ALLOWED_ORIGINS: z.string().default('https://reme-clinic.ru https://www.reme-clinic.ru'),
  SPIN_RATE_LIMIT_PER_HOUR_PER_IP: z.coerce.number().int().min(1).max(1000).default(45),
  ALTCHA_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  ALTCHA_HMAC_KEY: z.string().default(''),
  TELEGRAM_BOT_TOKEN: z.string().default(''),
  TELEGRAM_API_BASE_URL: z.string().url().default('https://api.telegram.org'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
})

export interface AppEnv {
  NODE_ENV: 'development' | 'test' | 'production'
  APP_ORIGIN: string
  PUBLIC_APP_ORIGIN: string
  ADMIN_APP_ORIGIN: string
  DATABASE_PATH: string
  UPLOADS_DIR: string
  BETTER_AUTH_SECRET: string
  BETTER_AUTH_URL: string
  TILDA_ALLOWED_ORIGINS: string
  SPIN_RATE_LIMIT_PER_HOUR_PER_IP: number
  ALTCHA_ENABLED: boolean
  ALTCHA_HMAC_KEY: string
  TELEGRAM_BOT_TOKEN: string
  TELEGRAM_API_BASE_URL: string
  LOG_LEVEL: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent'
}

let cachedEnv: AppEnv | null = null

export function getAppEnv(source: Record<string, string | undefined> = process.env): AppEnv {
  if (source === process.env && cachedEnv) {
    return cachedEnv
  }
  const parsed = rawEnvSchema.parse(source)
  if (
    parsed.NODE_ENV === 'production' &&
    (parsed.BETTER_AUTH_SECRET.startsWith('dev-only-insecure-secret') ||
      parsed.BETTER_AUTH_SECRET.startsWith('replace-with-'))
  ) {
    throw new Error('Refusing to start in production with default BETTER_AUTH_SECRET')
  }

  const publicOrigin = parsed.PUBLIC_APP_ORIGIN || parsed.APP_ORIGIN
  const adminOrigin = parsed.ADMIN_APP_ORIGIN || parsed.BETTER_AUTH_URL || parsed.APP_ORIGIN
  if (parsed.BETTER_AUTH_URL && parsed.BETTER_AUTH_URL !== adminOrigin) {
    throw new Error('BETTER_AUTH_URL must match ADMIN_APP_ORIGIN')
  }

  const resolved: AppEnv = {
    ...parsed,
    APP_ORIGIN: publicOrigin,
    PUBLIC_APP_ORIGIN: publicOrigin,
    ADMIN_APP_ORIGIN: adminOrigin,
    BETTER_AUTH_URL: adminOrigin,
  }

  if (source === process.env) {
    cachedEnv = resolved
  }
  return resolved
}
