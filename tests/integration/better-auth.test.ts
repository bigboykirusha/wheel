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

describe('Better Auth + Drizzle SQLite compatibility & security config (ADR-003)', () => {
  it('blocks public sign-up, authenticates provisioned staff, supports TOTP 2FA, and revokes sessions immediately', async () => {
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
      ).rejects.toThrow()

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
          twoFactorEnabled: false,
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
      const signInRes = await auth.handler(signInReq)
      expect(signInRes.status).toBe(200)

      const setCookie = signInRes.headers.get('set-cookie')
      expect(setCookie).toBeTruthy()
      const cookiePair = setCookie!.split(';')[0]!

      const sessionData = await auth.api.getSession({
        headers: new Headers({ cookie: cookiePair }),
      })
      expect(sessionData).not.toBeNull()
      expect((sessionData!.user as { role?: string }).role).toBe('admin_marketer')

      // 4. Enable TOTP 2FA + backup codes cleanly against SQLite
      const enable2faRes = await auth.api.enableTwoFactor({
        body: { password },
        headers: new Headers({ cookie: cookiePair, origin: 'http://localhost:3000' }),
      })
      expect(enable2faRes.totpURI).toContain('otpauth://totp/')
      expect(enable2faRes.backupCodes.length).toBe(8)

      // 5. Immediate session revocation in SQLite invalidates cookie (cookieCache disabled)
      handle.db.delete(schema.session).where(eq(schema.session.userId, userId)).run()
      const afterRevoke = await auth.api.getSession({
        headers: new Headers({ cookie: cookiePair }),
      })
      expect(afterRevoke).toBeNull()
    } finally {
      handle.sqlite.close()
    }
  })
})
