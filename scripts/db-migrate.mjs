import './application-imports.mjs'
const { openMigratedDatabase } = await import('../server/db/client.ts')

const dbPath = process.env.DATABASE_PATH || './data/wheel.db'
const { sqlite } = openMigratedDatabase(dbPath)
sqlite.close()
console.log(`SQLite WAL migrations applied cleanly to ${dbPath}`)
