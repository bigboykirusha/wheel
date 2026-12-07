import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import * as schema from './schema'
import { getAppEnv } from '../utils/env'
import { DEFAULT_SQNS_BOOKING_URL } from '../../shared/domain/sqns'

export type SqliteClient = InstanceType<typeof Database>
export type AppDatabase = ReturnType<typeof drizzle<typeof schema>>

export function applyMandatoryPragmas(sqlite: SqliteClient): void {
  sqlite.pragma('journal_mode = WAL')
  sqlite.pragma('synchronous = NORMAL')
  sqlite.pragma('foreign_keys = ON')
  sqlite.pragma('busy_timeout = 5000')
  sqlite.pragma('temp_store = MEMORY')
}

export function ensureAppendOnlyAuditTriggers(sqlite: SqliteClient): void {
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
}

export function ensureClinicSettingsSingleton(sqlite: SqliteClient): void {
  sqlite
    .prepare(
      `INSERT OR IGNORE INTO clinic_settings
         (id, telegram_enabled, telegram_chat_ids_json, telegram_include_pii, telegram_include_utm, yandex_metrica_id, vk_pixel_id, default_sqns_booking_url, clinic_ip_allowlist, data_retention_days, updated_at_ms)
       VALUES (1, 1, '[]', 0, 0, '94949330', '3386239', ?, '', 365, ?)`
    )
    .run(DEFAULT_SQNS_BOOKING_URL, Date.now())
}

export function createDatabaseHandle(dbPath: string): { sqlite: SqliteClient; db: AppDatabase } {
  if (dbPath !== ':memory:') {
    mkdirSync(dirname(resolve(dbPath)), { recursive: true })
  }
  const sqlite = new Database(dbPath)
  applyMandatoryPragmas(sqlite)
  // SQLite's built-in LOWER() is ASCII-only; register UTF-8 Cyrillic lowercase helper for admin search.
  sqlite.function('ulower', { deterministic: true }, (value: unknown) =>
    typeof value === 'string' ? value.toLocaleLowerCase('ru-RU') : value
  )
  const db = drizzle(sqlite, { schema })
  return { sqlite, db }
}

export function runDatabaseMigrations(
  handle: { sqlite: SqliteClient; db: AppDatabase },
  migrationsFolder: string = resolve(process.cwd(), 'drizzle')
): void {
  migrate(handle.db, { migrationsFolder })
  ensureAppendOnlyAuditTriggers(handle.sqlite)
  ensureClinicSettingsSingleton(handle.sqlite)
}

let singleton: { sqlite: SqliteClient; db: AppDatabase } | null = null

export function getDbHandle(): { sqlite: SqliteClient; db: AppDatabase } {
  if (!singleton) {
    const env = getAppEnv()
    const handle = createDatabaseHandle(env.DATABASE_PATH)
    runDatabaseMigrations(handle)
    singleton = handle
  }
  return singleton
}

export function getDb(): AppDatabase {
  return getDbHandle().db
}

export function getSqlite(): SqliteClient {
  return getDbHandle().sqlite
}

export function resetDbSingletonForTest(): void {
  if (singleton) {
    try {
      singleton.sqlite.close()
    } catch {
      // ignore close errors during test teardown
    }
    singleton = null
  }
}
