import { eq } from 'drizzle-orm'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { twoFactor } from 'better-auth/plugins'
import { isLoopbackHostname, safeHostname, safeOrigin } from '../../shared/domain/hosts'
import { getDb, type AppDatabase } from '../db/client'
import * as schema from '../db/schema'
import { getAppEnv, type AppEnv } from './env'

export const SESSION_ABSOLUTE_SECONDS = 12 * 60 * 60 // 12h absolute lifetime (A14)
export const ADMIN_IDLE_MS = 60 * 60 * 1000 // 60m idle TTL for admin_marketer
export const RECEPTION_IDLE_MS = 4 * 60 * 60 * 1000 // 4h idle TTL for reception

export function createAuth(db: AppDatabase, env: AppEnv = getAppEnv()) {
  const useSecureCookies =
    env.NODE_ENV === 'production' && env.ADMIN_APP_ORIGIN.startsWith('https://')

  return betterAuth({
    appName: "Re'Me Clinic Wheel",
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: (request) => {
      const origins = new Set<string>()
      const adminOrigin = safeOrigin(env.ADMIN_APP_ORIGIN)
      const authOrigin = safeOrigin(env.BETTER_AUTH_URL)
      if (adminOrigin) origins.add(adminOrigin)
      if (authOrigin) origins.add(authOrigin)

      // In local dev/test, allow loopback admin origins (e.g. admin-wheel.localhost:3000 or localhost:3000)
      if (env.NODE_ENV !== 'production' && request) {
        const reqOrigin = safeOrigin(request.headers.get('origin') || request.url)
        const reqHost = safeHostname(reqOrigin)
        if (reqOrigin && isLoopbackHostname(reqHost) && !reqHost.startsWith('wheel.')) {
          origins.add(reqOrigin)
        }
      }
      return Array.from(origins)
    },
    database: drizzleAdapter(db, {
      provider: 'sqlite',
      schema,
    }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      autoSignIn: false,
    },
    session: {
      expiresIn: SESSION_ABSOLUTE_SECONDS,
      disableSessionRefresh: true,
      cookieCache: {
        enabled: false,
      },
      additionalFields: {
        lastActivityAt: {
          type: 'date',
          required: false,
        },
      },
    },
    databaseHooks: {
      session: {
        create: {
          before: async (session) => {
            const [u] = await db
              .select({ isActive: schema.user.isActive })
              .from(schema.user)
              .where(eq(schema.user.id, session.userId))
              .limit(1)
            if (!u || !u.isActive) {
              return false
            }
            return { data: session }
          },
        },
      },
    },
    user: {
      additionalFields: {
        role: {
          type: 'string',
          required: true,
          defaultValue: 'reception',
          input: false,
        },
        isActive: {
          type: 'boolean',
          required: true,
          defaultValue: true,
          input: false,
        },
      },
    },
    rateLimit: {
      enabled: true,
      window: 60,
      max: 40,
      customRules: {
        '/sign-in/email': { window: 60, max: 15 },
        '/two-factor/*': { window: 60, max: 15 },
      },
    },
    advanced: {
      useSecureCookies,
      // Strictly host-only cookies (no Domain attribute) so admin sessions never cross to wheel.reme-clinic.ru
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: 'lax',
        secure: useSecureCookies,
      },
      ipAddress: {
        ipAddressHeaders: ['x-forwarded-for', 'x-real-ip'],
      },
    },
    plugins: [
      twoFactor({
        issuer: "Re'Me Clinic Wheel",
        totpOptions: {
          digits: 6,
          period: 30,
        },
        backupCodeOptions: {
          amount: 8,
          length: 10,
        },
      }),
    ],
  })
}

export type AppAuth = ReturnType<typeof createAuth>

let singletonAuth: AppAuth | null = null

export function getAuth(): AppAuth {
  if (!singletonAuth) {
    singletonAuth = createAuth(getDb(), getAppEnv())
  }
  return singletonAuth
}
