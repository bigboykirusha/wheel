import { expect, test, type APIRequestContext } from '@playwright/test'
import { signIn } from './sign-in'
import { assertNoHorizontalOverflow, assertZeroAxeViolations } from './a11y'

async function publishPaperCampaign(
  api: APIRequestContext,
  headers: { origin: string },
  slug: string,
  mechanic: 'envelope' | 'scratch',
  layout: 'spin_first' | 'form_first'
) {
  const create = await api.post('/api/admin/campaigns', {
    headers,
    data: { mechanic, slug },
  })
  expect(create.ok()).toBe(true)
  const { campaign } = await create.json()
  const endpoint = '/api/admin/campaigns/' + campaign.id
  const draft = campaign.editor
  expect(draft.appearance.mechanic).toBe(mechanic)
  draft.appearance.pageLayout = layout
  draft.appearance.allowRespin = layout === 'spin_first'
  const save = await api.patch(endpoint, { headers, data: draft })
  expect(save.ok()).toBe(true)
  const { editRevision } = (await save.json()).campaign.editor
  expect((await api.post(endpoint + '/publish', { headers, data: { editRevision } })).ok()).toBe(
    true
  )
  return endpoint
}

test('envelope and scratch reveal one server result, including a manual swipe and recovery', async ({
  page,
  baseURL,
}, info) => {
  test.skip(!!process.env.E2E_BASE_URL, 'Local campaigns only')
  test.slow()
  const width = page.viewportSize()!.width
  const headers = { origin: baseURL! }
  expect((await signIn(page.request, baseURL!)).ok()).toBe(true)
  for (const mechanic of ['envelope', 'scratch'] as const) {
    const slug = mechanic + '-' + width + '-' + info.repeatEachIndex + '-' + info.retry
    const scratch = mechanic === 'scratch'
    const endpoint = await publishPaperCampaign(
      page.request,
      headers,
      slug,
      mechanic,
      scratch ? 'spin_first' : 'form_first'
    )
    try {
      await page.emulateMedia({ reducedMotion: width === 390 ? 'reduce' : 'no-preference' })
      await page.goto('/c/' + slug, { waitUntil: 'networkidle' })
      const stage = page.locator('[data-mechanic="' + mechanic + '"]')
      await expect(stage).toBeVisible()
      await expect(page.locator('[data-wheel-rim]')).toHaveCount(0)
      await assertNoHorizontalOverflow(page)
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      const contact = async () => {
        await page
          .locator('input[type=tel]')
          .fill('+7916' + (scratch ? '831' : '832') + String(width).padStart(4, '0'))
        await page.getByRole('checkbox').check()
      }
      const formFirst = !scratch || width >= 896
      if (formFirst) await contact()
      const spin = page.waitForResponse((r) => r.url().endsWith('/' + slug + '/spin'))
      await button(scratch ? 'Получить открытку' : 'Открыть конверт').click()
      if (scratch) {
        await expect(button('Открыть сразу')).toBeVisible()
        await assertZeroAxeViolations(page)
        const box = (await stage.locator('canvas').boundingBox())!
        const move = (x: number, y: number) =>
          page.mouse.move(box.x + box.width * x, box.y + box.height * y, { steps: 8 })
        await move(0.06, 0.38)
        await page.mouse.down()
        await move(0.26, 0.38)
        await move(0.06, 0.38)
        await move(0.26, 0.38)
        await expect(button('Открыть сразу')).toBeVisible()
        await move(0.91, 0.38)
        await move(0.06, 0.7)
        await page.mouse.up()
        await expect(button('Забрать этот подарок')).toBeVisible()
        const first = await stage.locator('strong').textContent()
        await page.reload({ waitUntil: 'networkidle' })
        await expect(stage.locator('strong')).toHaveText(first!)
        await button('Попробовать другой').click()
        await button('Открыть сразу').press('Enter')
        await expect(stage.locator('strong')).not.toHaveText(first!)
        await contact()
        await button('Забрать подарок').click()
      }
      const result = await spin
      expect(result.ok()).toBe(true)
      const article = page.getByRole('article')
      await expect(article).toContainText('REME-')
      const code = (await article.innerText()).match(/REME-[A-Z0-9]+/)![0]
      await page.reload()
      await expect(article).toContainText(code)
      await expect(stage).toHaveCount(0)
    } finally {
      await page.request.post(endpoint + '/end', { headers })
    }
  }
})

test('republishing during a scratch cancels the old hold and unlocks the next draw', async ({
  page,
  baseURL,
}, info) => {
  test.skip(!!process.env.E2E_BASE_URL, 'Local campaigns only')
  const headers = { origin: baseURL! }
  const api = page.request
  expect((await signIn(api, baseURL!)).ok()).toBe(true)
  const slug =
    'reveal-' + page.viewportSize()!.width + '-' + info.repeatEachIndex + '-' + info.retry
  const created = await api.post('/api/admin/campaigns', {
    headers,
    data: { slug, mechanic: 'scratch' },
  })
  const { campaign } = await created.json()
  const endpoint = '/api/admin/campaigns/' + campaign.id
  async function publish(mechanic: 'scratch' | 'wheel') {
    const { editor } = (await (await api.get(endpoint)).json()).campaign
    editor.appearance.headline += '!'
    Object.assign(editor.appearance, {
      mechanic,
      giftMethod: 'choice',
      pageLayout: 'spin_first',
      ctaLabel: 'Открыть подарок',
    })
    const patch = await api.patch(endpoint, { headers, data: editor })
    expect(patch.ok()).toBe(true)
    const { editRevision } = (await patch.json()).campaign.editor
    expect((await api.post(endpoint + '/publish', { headers, data: { editRevision } })).ok()).toBe(
      true
    )
  }
  try {
    await publish('scratch')
    await page.goto('/c/' + slug, { waitUntil: 'networkidle' })
    const open = page.getByRole('button', { name: 'Открыть подарок', exact: true })
    for (const next of ['scratch', 'wheel'] as const) {
      await open.click()
      const skip = page.getByRole('button', { name: 'Открыть сразу' })
      await expect(skip).toBeVisible()
      await publish(next)
      await page.evaluate(() => window.dispatchEvent(new Event('focus')))
      await expect(skip).toHaveCount(0)
      await expect(page.locator('[data-mechanic] strong')).toHaveCount(0)
      await expect(open).toBeEnabled()
    }
    await expect(page.locator('[data-wheel-rim]')).toBeVisible()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open.click()
    await expect(page.getByRole('button', { name: 'Забрать в Telegram' })).toBeVisible()
  } finally {
    await api.post(endpoint + '/end', { headers })
  }
})

test('the opened envelope clears the gift action and hides its seal on short phones', async ({
  page,
  baseURL,
}, info) => {
  test.skip(!!process.env.E2E_BASE_URL, 'Local campaigns only')
  const headers = { origin: baseURL! }
  const api = page.request
  expect((await signIn(api, baseURL!)).ok()).toBe(true)
  const slug = 'seal-' + page.viewportSize()!.width + '-' + info.repeatEachIndex + '-' + info.retry
  const endpoint = await publishPaperCampaign(api, headers, slug, 'envelope', 'spin_first')
  try {
    await page.emulateMedia({
      reducedMotion: page.viewportSize()!.width === 1440 ? 'reduce' : 'no-preference',
    })
    await page.setViewportSize({ width: 320, height: 568 })
    await page.goto('/c/' + slug, { waitUntil: 'networkidle' })
    const paper = page.locator('[data-mechanic="envelope"] .paper')
    const seal = paper.locator('.seal')
    await expect(seal).toBeVisible()
    await page.getByRole('button', { name: 'Открыть конверт' }).click()
    const keep = page.getByRole('button', { name: 'Забрать этот подарок' })
    await expect(keep).toBeEnabled()
    await expect(seal).toBeHidden()
    for (const viewport of [
      { width: 320, height: 568 },
      { width: 360, height: 640 },
    ]) {
      await page.setViewportSize(viewport)
      await expect
        .poll(async () => {
          const box = (await paper.boundingBox())!
          return (await keep.boundingBox())!.y - (box.y + box.height)
        })
        .toBeGreaterThan(0)
    }
  } finally {
    await api.post(endpoint + '/end', { headers })
  }
})
