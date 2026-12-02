import Database from 'better-sqlite3'
import { hashPassword } from 'better-auth/crypto'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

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
const migrationsFolder = resolve(process.cwd(), 'drizzle')
const defaultSqns = 'https://app3.sqns.ru/booking/booking?orgid=15452'

if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error('ERROR: Set a valid ADMIN_EMAIL environment variable.')
  process.exit(1)
}

if (password.length < 12 || password.length > 128) {
  console.error('ERROR: ADMIN_PASSWORD must be between 12 and 128 characters.')
  process.exit(1)
}

if (FORBIDDEN_DEV_PASSWORDS.has(password)) {
  console.error('ERROR: Refusing to provision known development seed password.')
  process.exit(1)
}

if (dbPath !== ':memory:') {
  mkdirSync(dirname(resolve(dbPath)), { recursive: true })
}

const sqlite = new Database(dbPath)
try {
  sqlite.pragma('journal_mode = WAL')
  sqlite.pragma('synchronous = NORMAL')
  sqlite.pragma('foreign_keys = ON')
  sqlite.pragma('busy_timeout = 5000')
  sqlite.pragma('temp_store = MEMORY')

  const db = drizzle(sqlite)
  migrate(db, { migrationsFolder })

  sqlite.exec(`
    CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_update
    BEFORE UPDATE ON audit_logs
    BEGIN
      SELECT RAISE(ABORT, 'audit_logs is append-only');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_delete
    BEFORE DELETE ON audit_logs
    BEGIN
      SELECT RAISE(ABORT, 'audit_logs is append-only');
    END;
  `)

  const nowMs = Date.now()
  sqlite
    .prepare(
      `INSERT OR IGNORE INTO clinic_settings
         (id, telegram_enabled, telegram_chat_ids_json, telegram_include_pii, telegram_include_utm, yandex_metrica_id, vk_pixel_id, default_sqns_booking_url, clinic_ip_allowlist, data_retention_days, updated_at_ms)
       VALUES (1, 1, '[]', 0, 0, '94949330', '3386239', ?, '', 365, ?)`
    )
    .run(defaultSqns, nowMs)

  const passwordHash = await hashPassword(password)
  const tx = sqlite.transaction(() => {
    const existing = sqlite
      .prepare("SELECT 1 FROM user WHERE LOWER(email) = ? OR role = 'admin_marketer' LIMIT 1")
      .get(email)
    if (existing) return false

    const userId = randomUUID()
    sqlite
      .prepare(
        `INSERT INTO user (id, name, email, email_verified, role, is_active, two_factor_enabled, created_at, updated_at)
         VALUES (?, ?, ?, 1, 'admin_marketer', 1, 0, ?, ?)`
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
