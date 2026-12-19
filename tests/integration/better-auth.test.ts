import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDatabaseHandle, runDatabaseMigrations } from '../../server/db/client'
import * as schema from '../../server/db/schema'
import { createAuth } from '../../server/utils/auth'
import { getAppEnv } from '../../server/utils/env'

let tempDir = ''

beforeEach(() => {
  tempDir = mkdtempSync(join(tmpdir(), 'reme-wheel-auth-'))
})

afterEach(() => {
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true })
    tempDir = ''
  }
})

it('requires explicit separate HTTPS production origins outside local fixtures', () => {
  const config = {
    NODE_ENV: 'production',
    BETTER_AUTH_SECRET: randomUUID(),
    PUBLIC_APP_ORIGIN: 'https://public.example.org',
    ADMIN_APP_ORIGIN: 'https://admin.example.org',
  }
  expect(getAppEnv(config).BETTER_AUTH_URL).toBe(config.ADMIN_APP_ORIGIN)
  for (const ADMIN_APP_ORIGIN of [
    undefined,
    config.PUBLIC_APP_ORIGIN,
    'http://admin.example.org',
    'http://localhost:3000',
  ])
    expect(() => getAppEnv({ ...config, ADMIN_APP_ORIGIN })).toThrow()
})

describe('Better Auth + Drizzle SQLite compatibility & security config (ADR-003)', () => {
  it('blocks sign-up, signs in a previously enrolled staff account with its password, and revokes sessions immediately', async () => {
    const dbPath = join(tempDir, 'auth.db')
    const handle = createDatabaseHandle(dbPath)
    try {
      runDatabaseMigrations(handle)

      const env = getAppEnv({
        NODE_ENV: 'test',
        APP_ORIGIN: 'http://localhost:3000',
        DATABASE_PATH: dbPath,
        BETTER_AUTH_SECRET: 'test-only-random-secret-key-at-least-32-chars-long',
        BETTER_AUTH_URL: 'http://localhost:3000',
      })
      const auth = createAuth(handle.db, env)

      // 1. Public registration MUST be blocked (disableSignUp: true)
      await expect(
        auth.api.signUpEmail({
          body: {
            email: 'attacker@example.com',
            password: 'VeryStrongPassword123!',
            name: 'Public Attacker',
          },
        })
      ).rejects.toMatchObject({ body: { code: 'EMAIL_PASSWORD_SIGN_UP_DISABLED' } })

      // 2. Provision an admin_marketer account via Better Auth password hasher + SQLite insert
      const ctx = await auth.$context
      const password = 'ClinicAdminPassword!2026'
      const passwordHash = await ctx.password.hash(password)
      const now = new Date()
      const userId = randomUUID()

      handle.db
        .insert(schema.user)
        .values({
          id: userId,
          name: 'Главный администратор',
          email: 'admin@reme-clinic.ru',
          emailVerified: true,
          role: 'admin_marketer',
          isActive: true,
          twoFactorEnabled: true,
          createdAt: now,
          updatedAt: now,
        })
        .run()

      handle.db
        .insert(schema.account)
        .values({
          id: randomUUID(),
          accountId: userId,
          providerId: 'credential',
          userId,
          password: passwordHash,
          createdAt: now,
          updatedAt: now,
        })
        .run()

      // 3. Sign in via HTTP handler to verify session cookie & custom role field
      const signInReq = new Request('http://localhost:3000/api/auth/sign-in/email', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'http://localhost:3000',
        },
        body: JSON.stringify({
          email: 'admin@reme-clinic.ru',
          password,
        }),
      })
      const signInRes = await auth.handler(signInReq.clone())
      expect(signInRes.status).toBe(200)

      const setCookie = signInRes.headers.get('set-cookie')
      expect(setCookie).toBeTruthy()
      const cookiePair = setCookie!.split(';')[0]!

      const sessionData = await auth.api.getSession({
        headers: new Headers({ cookie: cookiePair }),
      })
      expect(sessionData).not.toBeNull()
      expect((sessionData!.user as { role?: string }).role).toBe('admin_marketer')

      const legacyEndpoint = await auth.handler(
        new Request('http://localhost:3000/api/auth/two-factor/enable', {
          method: 'POST',
          headers: { cookie: cookiePair, origin: 'http://localhost:3000' },
        })
      )
      expect(legacyEndpoint.status).toBe(404)

      // Immediate session revocation in SQLite invalidates the cookie (cookieCache disabled).
      handle.db.delete(schema.session).where(eq(schema.session.userId, userId)).run()
      const afterRevoke = await auth.api.getSession({
        headers: new Headers({ cookie: cookiePair }),
      })
      expect(afterRevoke).toBeNull()

      // The reset may commit while the asynchronous verifier still holds the old hash.
      const verify = ctx.password.verify
      const newHash = await ctx.password.hash('UpdatedStrongPassword2026!')
      ctx.password.verify = async (credentials) => {
        const valid = await verify(credentials)
        const updatedAt = new Date()
        handle.db
          .update(schema.account)
          .set({ password: newHash, updatedAt })
          .where(eq(schema.account.userId, userId))
          .run()
        handle.db.update(schema.user).set({ updatedAt }).where(eq(schema.user.id, userId)).run()
        handle.db.delete(schema.session).where(eq(schema.session.userId, userId)).run()
        return valid
      }
      const interrupted = await auth.handler(signInReq)
      expect(interrupted.ok).toBe(false)
      expect(interrupted.headers.get('set-cookie')).toBeNull()
      expect(handle.db.select().from(schema.session).all()).toHaveLength(0)
    } finally {
      handle.sqlite.close()
    }
  })
})
