import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const dbPath = process.env.DATABASE_PATH || './data/wheel.db'
const migrationsFolder = resolve(process.cwd(), 'drizzle')
const defaultSqns = 'https://app3.sqns.ru/booking/booking?orgid=15452'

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

  sqlite
    .prepare(
      `INSERT OR IGNORE INTO clinic_settings
         (id, telegram_enabled, telegram_chat_ids_json, telegram_include_pii, telegram_include_utm, yandex_metrica_id, vk_pixel_id, default_sqns_booking_url, clinic_ip_allowlist, data_retention_days, updated_at_ms)
       VALUES (1, 1, '[]', 0, 0, '94949330', '3386239', ?, '', 365, ?)`
    )
    .run(defaultSqns, Date.now())

  console.log(`SQLite WAL migrations applied cleanly to ${dbPath}`)
} finally {
  sqlite.close()
}
