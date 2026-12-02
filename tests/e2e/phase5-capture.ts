import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import type { Page } from '@playwright/test'

export async function capture(page: Page, name: string, project = '') {
  const pass = process.env.PHASE5_CAPTURE
  if (pass !== 'before' && pass !== 'after' && pass !== 'qa') return

  const directory =
    pass === 'qa' ? join('test-results', 'phase5-screens') : join('docs', 'design', 'phase-5', pass)
  await mkdir(directory, { recursive: true })
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await page.screenshot({
    path: join(directory, `${name}${project ? `-${project}` : ''}.png`),
    fullPage: true,
    animations: 'disabled',
  })
}
