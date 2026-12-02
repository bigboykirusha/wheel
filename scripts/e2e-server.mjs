import { execFileSync, spawn } from 'node:child_process'
import { rmSync } from 'node:fs'
import { resolve } from 'node:path'

const dbPath = resolve(process.cwd(), process.env.DATABASE_PATH || './data/e2e-wheel.db')
for (const suffix of ['', '-wal', '-shm']) {
  rmSync(`${dbPath}${suffix}`, { force: true })
}

execFileSync(process.execPath, [resolve(process.cwd(), 'scripts/seed.mjs')], {
  stdio: 'inherit',
  env: {
    ...process.env,
    DATABASE_PATH: dbPath,
    NODE_ENV: 'test',
  },
})

const child = spawn(process.execPath, [resolve(process.cwd(), '.output/server/index.mjs')], {
  stdio: 'inherit',
  env: {
    ...process.env,
    DATABASE_PATH: dbPath,
  },
})

const forwardSignal = (sig) => {
  if (!child.killed) child.kill(sig)
}
process.on('SIGINT', () => forwardSignal('SIGINT'))
process.on('SIGTERM', () => forwardSignal('SIGTERM'))

child.on('exit', (code) => {
  process.exit(code ?? 0)
})
