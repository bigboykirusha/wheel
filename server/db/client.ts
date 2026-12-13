import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import * as schema from './schema'
import { getAppEnv } from '../utils/env'

export type SqliteClient = InstanceType<typeof Database>
export type AppDatabase = ReturnType<typeof drizzle<typeof schema>>

function applyMandatoryPragmas(sqlite: SqliteClient): void {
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
}

export function openMigratedDatabase(dbPath: string) {
  const handle = createDatabaseHandle(dbPath)
  try {
    runDatabaseMigrations(handle)
    return handle
  } catch (error) {
    handle.sqlite.close()
    throw error
  }
}

let singleton: { sqlite: SqliteClient; db: AppDatabase } | null = null

function getDbHandle(): { sqlite: SqliteClient; db: AppDatabase } {
  if (!singleton) {
    singleton = openMigratedDatabase(getAppEnv().DATABASE_PATH)
  }
  return singleton
}

export function getDb(): AppDatabase {
  return getDbHandle().db
}

export function getSqlite(): SqliteClient {
  return getDbHandle().sqlite
}
