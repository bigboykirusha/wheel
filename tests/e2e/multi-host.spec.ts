import { createServer } from 'node:http'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import {
  buildTildaInlineSnippet,
  buildTildaPopupSnippet,
  buildTildaUtmPassthroughSnippet,
} from '../../shared/domain/tilda'
import { capture } from './phase5-capture'

const publicOrigin = 'http://wheel.localhost:3124'
const adminOrigin = 'http://admin-wheel.localhost:3124'
const tildaOrigin = 'http://tilda.localhost:3125'
const unknownOrigin = 'http://unlisted.localhost:3124'
const slug = 'bellarti-winter'
const campaignUrl = publicOrigin + '/c/' + slug

async function signIn(page: Page) {
  await page.goto(adminOrigin)
  await expect(page).toHaveURL(adminOrigin + '/admin/login')
  await page.getByLabel('Рабочая почта').fill('admin@reme-clinic.ru')
  await page.locator('input[type="password"]').fill('RemeAdmin!2026#')
  const [login] = await Promise.all([
    page.waitForResponse((r) => r.url() === adminOrigin + '/api/auth/sign-in/email'),
    page.getByRole('button', { name: 'Войти' }).click(),
  ])
  await expect(page).toHaveURL(adminOrigin + '/admin/campaigns')
  return login
}

test.describe('Isolated production hosts and Tilda', () => {
  test.skip(
    ({ browserName, viewport }) =>
      browserName !== 'chromium' || (viewport?.width ?? 0) < 1200 || !!process.env.E2E_BASE_URL,
    'The bundled dual-host fixture uses Chromium loopback DNS'
  )

  test('separates public routing, staff cookies, API origins and CSP', async ({
    page,
    context,
    request,
  }) => {
    await page.goto(publicOrigin + '/?utm_source=tilda')
    await expect(page).toHaveURL(campaignUrl + '?utm_source=tilda')
    await expect(page.locator('a[href^="/admin"]')).toHaveCount(0)

    for (const path of ['/admin/login', '/Admin/Login', '/api/admin/me', '/api/auth/get-session']) {
      expect((await page.goto(publicOrigin + path))?.status()).toBe(404)
    }
    expect((await page.goto(unknownOrigin + '/admin/login'))?.status()).toBe(404)

    const login = await signIn(page)
    const sessionHeader = (await login.headersArray()).find(
      ({ name, value }) => name === 'set-cookie' && value.includes('session_token=')
    )
    expect(sessionHeader?.value).toMatch(/;\s*HttpOnly/i)
    expect(sessionHeader?.value).not.toMatch(/;\s*Domain=/i)
    expect(await context.cookies(adminOrigin)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ domain: 'admin-wheel.localhost', httpOnly: true }),
      ])
    )
    expect(await context.cookies(publicOrigin)).toEqual([])
    const dashboard = await page.reload()
    expect(dashboard?.headers()['content-security-policy']).toContain('frame-src ' + publicOrigin)
    expect(dashboard?.headers()['content-security-policy']).not.toContain('mc.yandex.ru')

    await page.getByRole('button', { name: 'Ссылка и Tilda' }).first().click()
    const share = page.getByRole('dialog', { name: 'Размещение акции' })
    await expect(
      share.getByText(campaignUrl + '?utm_source=tilda_banner', { exact: true })
    ).toBeVisible()
    await share.getByLabel('Где разместить ссылку').selectOption('telegram')
    await expect(
      share.getByText(campaignUrl + '?utm_source=telegram', { exact: true })
    ).toBeVisible()
    await share.getByRole('button', { name: 'Копировать ссылку' }).click()
    await expect(share.getByRole('button', { name: 'Скопировано' })).toBeVisible()
    await capture(page, 'campaign-share')
    await share.getByRole('tab', { name: 'QR на стойке', exact: true }).click()
    await expect(share.getByRole('img', { name: 'QR-код' })).toBeVisible()
    await expect(
      share.getByText(campaignUrl + '?utm_source=qr_clinic', { exact: true })
    ).toBeVisible()
    for (const format of ['PNG', 'SVG']) {
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        share.getByRole('link', { name: new RegExp('Скачать ' + format) }).click(),
      ])
      expect(download.suggestedFilename()).toMatch(new RegExp('\\.' + format.toLowerCase() + '$'))
      expect(await download.failure()).toBeNull()
    }
    await share.getByRole('tab', { name: 'Код для Tilda', exact: true }).click()
    await expect(share.locator('pre')).toContainText(campaignUrl + '?embed=1')
    await share.getByRole('button', { name: 'Закрыть диалог' }).click()

    // The Tilda mock-up page is a local tool: a production build neither links nor serves it.
    await page.goto(adminOrigin + '/admin/settings')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Проверка интеграции с Tilda' })).toHaveCount(0)
    const accessibility = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'])
      .analyze()
    expect(accessibility.violations).toEqual([])
    const mockup = await page.goto(adminOrigin + '/admin/tilda-playground')
    expect(mockup?.status()).toBe(404)

    const adminSpinStatus = await page.evaluate(async () => {
      const response = await fetch('/api/public/campaigns/bellarti-winter/spin', { method: 'POST' })
      return response.status
    })
    expect(adminSpinStatus).toBe(404)

    const crossSurface = await request.post('http://127.0.0.1:3124/api/auth/sign-in/email', {
      headers: { host: new URL(adminOrigin).host, origin: publicOrigin },
      data: {},
    })
    expect(crossSurface.status()).toBe(403)
  })

  test('generated Tilda snippets preserve attribution, resize, and enforce framing rules', async ({
    page,
  }) => {
    const params = { slug, publicOrigin }
    const fixture = createServer((req, res) => {
      const body =
        req.headers.host === new URL(tildaOrigin).host
          ? '<a href="' +
            publicOrigin +
            '/?utm_medium=banner">Все акции</a>' +
            '<a href="#reme-wheel">Открыть колесо</a>' +
            buildTildaUtmPassthroughSnippet(publicOrigin) +
            buildTildaPopupSnippet(params) +
            buildTildaInlineSnippet(params)
          : '<iframe title="Колесо" src="' + campaignUrl + '?embed=1"></iframe>'
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      res.end('<!doctype html><html lang="ru"><body>' + body + '</body></html>')
    })
    await new Promise<void>((resolve, reject) => {
      fixture.once('error', reject)
      fixture.listen(3125, '127.0.0.1', resolve)
    })
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.addInitScript(() => {
        if (window.location.hostname !== 'wheel.localhost' || window === window.top) return
        Object.defineProperty(window, 'sessionStorage', {
          get() {
            throw new DOMException('Disabled by the browser', 'SecurityError')
          },
        })
      })
      await page.goto(tildaOrigin + '/fixture?utm_source=clinic&yclid=synthetic-click')
      const rootLink = new URL(
        (await page.getByRole('link', { name: 'Все акции' }).getAttribute('href'))!
      )
      expect(rootLink.searchParams.get('utm_medium')).toBe('banner')
      expect(rootLink.searchParams.get('utm_source')).toBe('clinic')
      expect(rootLink.searchParams.get('yclid')).toBe('synthetic-click')
      const iframe = page.locator('#reme-wheel-inline')
      await expect(iframe).toHaveAttribute(
        'src',
        /embed=1.*utm_source=clinic.*yclid=synthetic-click/
      )
      const inline = page.frameLocator('#reme-wheel-inline')
      await expect(inline.getByRole('heading', { level: 1 })).toBeVisible()
      await expect.poll(() => iframe.evaluate((el) => el.style.height)).not.toBe('680px')

      const trigger = page.getByRole('link', { name: 'Открыть колесо' })
      expect(await page.locator('#reme-wheel-iframe').getAttribute('src')).toBeNull()
      await trigger.click()
      const popup = page.getByRole('dialog')
      await expect(popup).toBeVisible()
      await expect(popup.getByRole('button', { name: 'Закрыть окно' })).toBeFocused()
      const popupCampaign = page.frameLocator('#reme-wheel-iframe')
      await expect(popupCampaign.getByRole('heading', { level: 1 })).toBeVisible()
      const contactForm = popupCampaign.locator('[data-contact-form]')
      await expect(contactForm).toBeVisible()
      const popupPhone = contactForm.getByLabel('Номер телефона')
      await popupPhone.fill('8 (910) 555-57-91')
      await contactForm.getByLabel('Ваше имя').fill('Участник Теста')
      await contactForm.getByRole('checkbox').check()
      let releaseSubmit!: () => void
      const holdSubmit = new Promise<void>((resolve) => {
        releaseSubmit = resolve
      })
      await page.route(
        '**/api/public/campaigns/bellarti-winter/spin',
        async (route) => {
          await holdSubmit
          await route.abort()
        },
        { times: 1 }
      )
      const submit = contactForm.getByRole('button', { name: 'Крутить колесо' })
      try {
        await submit.click()
        const pending = contactForm.getByRole('button', { name: 'Проверяем участие…' })
        await expect(pending).toBeDisabled()
        await pending.press('Escape')
        await expect(popup).toBeVisible()
      } finally {
        releaseSubmit()
      }
      await expect(submit).toBeEnabled()
      await popupPhone.press('Escape')
      await expect(popup).toBeHidden()
      await expect(trigger).toBeFocused()

      // The iframe can award a prize even when the embedding browser denies storage access.
      await inline.locator('input[type="tel"]').fill('8 (910) 555-57-92')
      await inline.getByLabel(/Ваше имя/i).fill('Участник Теста')
      await inline.getByRole('checkbox').first().check({ force: true })
      await inline.getByRole('button', { name: /Крутить колесо/ }).click()
      await expect(inline.getByText(/REME-[A-Z0-9]{8}/).first()).toBeVisible({ timeout: 10_000 })

      const embedResponse = await page.goto(campaignUrl + '?embed=1')
      expect(embedResponse?.headers()['content-security-policy']).toContain(
        'frame-ancestors ' + tildaOrigin + ';'
      )
      expect(embedResponse?.headers()['x-frame-options']).toBeUndefined()

      const campaign = await page.goto(adminOrigin + '/c/' + slug + '?utm_source=staff')
      expect(campaign?.url()).toBe(campaignUrl + '?utm_source=staff')
      expect(campaign?.headers()['x-frame-options']).toBe('DENY')
      expect(campaign?.headers()['content-security-policy']).toContain("frame-ancestors 'none'")

      const deniedFrame = page.waitForEvent('requestfailed', {
        predicate: (req) => req.url() === campaignUrl + '?embed=1',
      })
      await page.goto('http://unlisted.localhost:3125/fixture')
      expect((await deniedFrame).failure()?.errorText).toContain('ERR_BLOCKED_BY_RESPONSE')
    } finally {
      fixture.close()
      fixture.closeAllConnections()
    }
  })

  test('discovers the hidden theme, uploads a background and publishes the chosen illustration', async ({
    page,
  }) => {
    await signIn(page)
    await page.getByRole('button', { name: 'Новая акция' }).click()
    const create = page.getByRole('dialog', { name: 'Новая акция Re’Me Clinic' })
    await expect(create.getByText('После титров')).toHaveCount(0)
    await create.getByLabel(/Название акции/).fill('Станция у моря')
    await create.getByRole('button', { name: 'Создать черновик' }).click()
    await page.getByRole('tab', { name: 'Оформление' }).click()
    const secret = page.getByRole('button', { name: /После титров/ })
    await expect(secret).toHaveCount(0)
    const library = page.getByRole('region', { name: 'Фон страницы' })
    await library.locator('button[aria-pressed]').last().click()
    const trigger = page.getByRole('button', { name: 'Фирменное оформление Re’Me' })
    for (let i = 0; i < 5; i++) await trigger.press('Enter')
    await secret.click()
    // «Без фона» plus the theme's four illustrations
    await expect(library.locator('button[aria-pressed]')).toHaveCount(5)
    await expect(library.getByRole('button', { name: 'Флирт у бассейна' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    await library
      .getByLabel('Загрузить свой')
      .setInputFiles('public/campaign-art/seaside-evening-thumb.webp')
    await expect(library.getByRole('button', { name: 'Свой фон', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    await expect(page.locator('.campaign-page-root')).toHaveCSS('background-image', /uploads/)
    await library.getByRole('button', { name: 'Без фона' }).click()
    await page.getByRole('button', { name: 'iPhone 17 Pro Max', exact: true }).click()
    for (const [name, id] of [
      ['Флирт у бассейна', 'poolside-peach'],
      ['Поцелуй за кулисами', 'backstage-rose'],
    ] as const) {
      await library.getByRole('button', { name }).click()
      await expect(page.locator('.campaign-page-root')).toHaveCSS(
        'background-image',
        new RegExp(id)
      )
      await capture(page, id)
    }
    const [published] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/publish')),
      page.getByRole('button', { name: 'Опубликовать', exact: true }).click(),
    ])
    expect(published.ok()).toBe(true)
    const { campaign } = await published.json()
    await page.reload()
    await page.getByRole('tab', { name: 'Оформление' }).click()
    await expect(secret).toHaveAttribute('aria-pressed', 'true')
    await page.goto(publicOrigin + '/c/' + campaign.live.slug)
    const root = page.locator('.campaign-page-root')
    await expect(root).toHaveAttribute('data-preset', 'anime-sakura')
    await expect(root).toHaveCSS('background-image', /backstage-rose\.webp/)
    expect(
      (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations
    ).toEqual([])
  })

  test('creates, publishes, pauses, resumes, ends, archives and clones a campaign', async ({
    page,
  }, testInfo) => {
    await signIn(page)
    const campaignName = 'Приёмочная акция ' + testInfo.retry
    await page.getByRole('button', { name: 'Новая акция' }).click()
    const create = page.getByRole('dialog', { name: 'Новая акция Re’Me Clinic' })
    await create.getByLabel(/Название акции/).fill(campaignName)
    await create.getByRole('button', { name: 'Создать черновик' }).click()
    await expect(page).toHaveURL(/\/admin\/campaigns\/[^/]+\/edit$/)
    await page.getByRole('tab', { name: 'Основное' }).click()
    const campaignNameInput = page.getByLabel('Название акции (для сотрудников)')
    await campaignNameInput.fill('')
    await page.getByRole('tab', { name: 'Оформление' }).click()
    const publish = page.getByRole('button', { name: 'Опубликовать', exact: true })
    await publish.click()
    await expect(campaignNameInput).toBeFocused()
    await expect(campaignNameInput).toHaveAttribute('aria-invalid', 'true')
    await expect(campaignNameInput).toHaveAccessibleDescription(/от 2 символов/)
    await capture(page, 'campaign-publish-name-error')
    await campaignNameInput.fill(campaignName)
    const advanced = page.getByRole('button', { name: /Расширенные настройки \(адрес ссылки/ })
    await expect(advanced).toHaveAttribute('aria-expanded', 'false')
    await expect(page.getByLabel('Короткий адрес страницы')).toHaveCount(0)
    await advanced.click()
    await expect(page.getByLabel('Короткий адрес страницы')).toBeVisible()
    await expect(campaignNameInput).toHaveValue(campaignName)
    await page.getByRole('tab', { name: 'Оформление' }).click()
    const library = page.getByRole('region', { name: 'Фон страницы' })
    // «Без фона» plus the theme's four illustrations
    await expect(library.locator('button[aria-pressed]')).toHaveCount(5)
    await library.locator('button[aria-pressed]').nth(3).click()
    await page.getByRole('button', { name: /Новогодняя хвоя/ }).click()
    // «Без фона» plus the theme's four illustrations
    await expect(library.locator('button[aria-pressed]')).toHaveCount(5)
    await expect(library.getByRole('button', { name: 'Свет свечей' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    await library.getByRole('button', { name: 'Иней на хвое' }).click()
    const preview = page.locator('.campaign-page-root')
    await expect(preview).toHaveCSS('background-image', /fir\.webp/)
    await expect(preview.getByRole('img', { name: 'Re’Me Clinic', exact: true })).toHaveAttribute(
      'src',
      '/campaign-art/wordmark-holiday.png'
    )

    const [publication] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/publish')),
      publish.click(),
    ])
    expect(publication.ok()).toBe(true)
    const { campaign } = (await publication.json()) as { campaign: { live: { slug: string } } }
    const publishedUrl = publicOrigin + '/c/' + campaign.live.slug
    const seasonal = await page.context().newPage()
    await seasonal.goto(publishedUrl)
    const brand = seasonal.getByRole('img', { name: 'Re’Me Clinic', exact: true })
    await expect(brand).toBeVisible()
    await brand.evaluate((img) => (img as HTMLImageElement).decode())
    for (const [width, height] of [
      [360, 640],
      [390, 844],
      [1440, 900],
    ] as const) {
      await seasonal.setViewportSize({ width, height })
      await capture(seasonal, 'seasonal-campaign', String(width))
    }
    await seasonal.close()

    await page.goto(adminOrigin + '/admin/campaigns')
    const row = page.locator('[data-campaign-row]').filter({
      has: page.getByRole('link', { name: campaignName, exact: true }),
    })
    // Rare row actions live in «Ещё»; the menu returns focus to its button.
    const more = row.getByRole('button', { name: `Ещё действия: ${campaignName}` })
    const rowAction = async (name: string) => {
      await more.click()
      await page.getByRole('menuitem', { name, exact: true }).click()
    }
    const expectMenuItem = async (name: string) => {
      await more.click()
      await expect(page.getByRole('menuitem', { name, exact: true })).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(more).toBeFocused()
    }
    await expect(row.getByRole('link', { name: 'Настроить' })).toBeVisible()
    await expect(row.getByRole('button', { name: 'Ссылка и Tilda' })).toBeVisible()

    await rowAction('Поставить на паузу')
    await expect(page.getByText('Акция поставлена на паузу', { exact: true })).toBeVisible()
    await expectMenuItem('Возобновить')
    const patient = await page.context().newPage()
    await patient.goto(publishedUrl)
    await expect(patient.locator('.campaign-page-root')).toHaveCSS('background-image', /fir\.webp/)
    await expect(patient.locator('.campaign-page-root')).toHaveAttribute(
      'data-preset',
      'new-year-fir'
    )
    await expect(patient.getByRole('heading', { name: /Обновляем условия акции/ })).toBeVisible()
    await rowAction('Возобновить')
    await expect(page.getByText('Акция возобновлена', { exact: true })).toBeVisible()
    await expectMenuItem('Поставить на паузу')

    await rowAction('Завершить…')
    const end = page.getByRole('dialog', { name: `Завершить акцию «${campaignName}»?` })
    await end.getByRole('button', { name: 'Отмена' }).click()
    await expect(more).toBeFocused()
    await expectMenuItem('Поставить на паузу')
    await rowAction('Завершить…')
    await end.getByRole('button', { name: 'Завершить акцию' }).click()
    await expect(end).toBeHidden()
    await patient.reload()
    await expect(
      patient.getByRole('heading', { name: /Выдача сертификатов завершена/ })
    ).toBeVisible()
    await patient.close()

    await rowAction('В архив')
    await expect(row).toHaveCount(0)
    await page.getByRole('tab', { name: /Архив/ }).click()
    await rowAction('Восстановить из архива')
    await page.getByRole('tab', { name: /Все/ }).click()
    const [clone] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/clone')),
      rowAction('Дублировать'),
    ])
    expect(clone.ok()).toBe(true)
    const { campaign: draft } = (await clone.json()) as {
      campaign: { status: string; live: { name: string } }
    }
    expect(draft.status).toBe('DRAFT')
    await expect(page.getByRole('link', { name: draft.live.name, exact: true })).toBeVisible()
  })
})
