import { hashPassword } from 'better-auth/crypto'
import { randomUUID } from 'node:crypto'
import './application-imports.mjs'
const { openMigratedDatabase } = await import('../server/db/client.ts')

/**
 * Production-safe CLI for provisioning the initial administrator account
 * WITHOUT seeding any synthetic campaigns, leads, or development credentials.
 *
 * Usage:
 *   ADMIN_EMAIL="owner@reme-clinic.ru" ADMIN_NAME="Имя Фамилия" ADMIN_PASSWORD="..." pnpm db:provision-admin
 */

const FORBIDDEN_DEV_PASSWORDS = new Set([
  'RemeAdmin!2026#',
  'RemeReception!2026#',
  'password',
  '123456789012',
])

const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase()
const name = (process.env.ADMIN_NAME || 'Администратор Re’Me Clinic').trim()
const password = process.env.ADMIN_PASSWORD || ''
const dbPath = process.env.DATABASE_PATH || './data/wheel.db'

if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error('ERROR: Set a valid ADMIN_EMAIL environment variable.')
  process.exit(1)
}

if (!password.trim() || password.length < 12 || password.length > 128) {
  console.error('ERROR: ADMIN_PASSWORD must be between 12 and 128 characters.')
  process.exit(1)
}

if (FORBIDDEN_DEV_PASSWORDS.has(password)) {
  console.error('ERROR: Refusing to provision known development seed password.')
  process.exit(1)
}

const { sqlite } = openMigratedDatabase(dbPath)
try {
  const nowMs = Date.now()

  const passwordHash = await hashPassword(password)
  const tx = sqlite.transaction(() => {
    const existing = sqlite
      .prepare("SELECT 1 FROM user WHERE LOWER(email) = ? OR role = 'admin_marketer' LIMIT 1")
      .get(email)
    if (existing) return false

    const userId = randomUUID()
    sqlite
      .prepare(
        `INSERT INTO user (id, name, email, email_verified, role, is_active, created_at, updated_at)
         VALUES (?, ?, ?, 1, 'admin_marketer', 1, ?, ?)`
      )
      .run(userId, name, email, nowMs, nowMs)

    sqlite
      .prepare(
        `INSERT INTO account (id, account_id, provider_id, user_id, password, created_at, updated_at)
         VALUES (?, ?, 'credential', ?, ?, ?, ?)`
      )
      .run(randomUUID(), userId, userId, passwordHash, nowMs, nowMs)

    sqlite
      .prepare(
        `INSERT INTO audit_logs (category, action, actor_user_id, actor_role, entity_type, entity_id, reason, created_at_ms)
         VALUES ('AUTH', 'STAFF_CREATE', ?, 'admin_marketer', 'user', ?, 'Создание первого администратора', ?)`
      )
      .run(userId, userId, nowMs)

    return true
  })

  if (tx.immediate()) {
    console.log('Provisioned the initial administrator.')
  } else {
    console.error('ERROR: An administrator or an account with this email already exists.')
    process.exitCode = 1
  }
} finally {
  sqlite.close()
}
