import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'

const host = '127.0.0.1'
const fixtures = [
  {
    port: 3123,
    name: 'e2e',
    publicOrigin: 'http://127.0.0.1:3123',
    adminOrigin: 'http://127.0.0.1:3123',
  },
  {
    port: 3124,
    name: 'e2e-multi-host',
    publicOrigin: 'http://wheel.localhost:3124',
    adminOrigin: 'http://admin-wheel.localhost:3124',
  },
]

// The servers run the prebuilt .output: refuse to test a bundle older than the sources.
function assertFreshBuild() {
  const bundle = '.output/server/index.mjs'
  if (!existsSync(bundle)) throw new Error('No production build. Run `pnpm build` first.')
  const builtAt = statSync(bundle).mtimeMs
  const newest = (path) => {
    const info = statSync(path)
    if (!info.isDirectory()) return info.mtimeMs
    return readdirSync(path).reduce((max, name) => Math.max(max, newest(join(path, name))), 0)
  }
  const sourcesAt = Math.max(...['app', 'server', 'shared', 'public', 'nuxt.config.ts'].map(newest))
  if (sourcesAt > builtAt) {
    throw new Error('.output is older than the sources. Run `pnpm build` before the E2E suite.')
  }
}

// Own the Nitro processes directly. Stopping a shell wrapper on Windows can leave SQLite locked.
export default async function startServers() {
  assertFreshBuild()
  const children = []
  const fixtureRoot = mkdtempSync(join(tmpdir(), 'reme-wheel-e2e-'))
  async function stop() {
    await Promise.all(
      children.map(async (child) => {
        if (child.exitCode !== null || child.signalCode !== null) return
        const done = once(child, 'exit')
        child.kill()
        await done
      })
    )
    rmSync(fixtureRoot, { recursive: true, force: true, maxRetries: 5 })
  }

  try {
    for (const { port, name, publicOrigin, adminOrigin } of fixtures) {
      // Fail before starting a second service on an occupied port.
      const probe = createServer().listen(port, host)
      await once(probe, 'listening')
      probe.close()
      await once(probe, 'close')

      const env = {
        ...process.env,
        HOST: host,
        PORT: String(port),
        NODE_ENV: 'production',
        E2E_FIXTURES: '1',
        TELEGRAM_BOT_TOKEN: '',
        GIFT_TELEGRAM_NAME: 'test_clinic_bot',
        GIFT_TELEGRAM_TOKEN: 'test-guest-telegram',
        GIFT_TELEGRAM_SECRET: 't'.repeat(40),
        GIFT_MAX_NAME: 'test_max_bot',
        GIFT_MAX_TOKEN: 'test-guest-max',
        GIFT_MAX_SECRET: 'm'.repeat(40),
        DATABASE_PATH: join(fixtureRoot, name + '-wheel.db'),
        UPLOADS_DIR: join(fixtureRoot, name + '-uploads'),
        PUBLIC_APP_ORIGIN: publicOrigin,
        ADMIN_APP_ORIGIN: adminOrigin,
        NUXT_PUBLIC_APP_ORIGIN: publicOrigin,
        BETTER_AUTH_URL: adminOrigin,
        BETTER_AUTH_SECRET: 'e2e-only-test-secret-key-at-least-32-characters-long',
        SPIN_RATE_LIMIT_PER_HOUR_PER_IP: '100',
        SPIN_RATE_LIMIT_PER_30S_PER_IP: '100',
        TILDA_ALLOWED_ORIGINS:
          port === 3124 ? 'http://tilda.localhost:3125' : 'http://127.0.0.1:3125',
      }
      execFileSync(process.execPath, ['scripts/seed.mjs'], { env: { ...env, NODE_ENV: 'test' } })
      const child = spawn(
        process.execPath,
        ['--import', './tests/e2e/fixtures/gift-providers.mjs', '.output/server/index.mjs'],
        { env, stdio: 'inherit' }
      )
      await once(child, 'spawn')
      children.push(child)
      const deadline = Date.now() + 45_000
      while (true) {
        if (child.exitCode !== null || child.signalCode || Date.now() >= deadline) {
          throw new Error('Nitro did not become ready on port ' + port)
        }
        const response = await fetch('http://' + host + ':' + port + '/api/healthz', {
          signal: AbortSignal.timeout(1500),
        }).catch(() => null)
        if (response?.ok) break
        await delay(250)
      }
    }
    return stop
  } catch (error) {
    await stop()
    throw error
  }
}
