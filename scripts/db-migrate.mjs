import './application-imports.mjs'
const { openMigratedDatabase } = await import('../server/db/client.ts')
const { getClinicSettingsRow } = await import('../server/utils/campaign-mapper.ts')
const { retentionConflict } = await import('../server/utils/retention.ts')

const dbPath = process.env.DATABASE_PATH || './data/wheel.db'
const { sqlite } = openMigratedDatabase(dbPath)
try {
  const conflict = retentionConflict(sqlite, getClinicSettingsRow(sqlite).data_retention_days)
  if (conflict) throw new Error('Проверка сроков перед запуском. ' + conflict)
} finally {
  sqlite.close()
}
console.log(`SQLite WAL migrations applied cleanly to ${dbPath}`)
