import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import sharp from 'sharp'
import { capture } from './phase5-capture'

const baseURL = process.env.E2E_BASE_URL || 'http://127.0.0.1:3123'

async function assertZeroAxeViolations(page: import('@playwright/test').Page) {
  await page.evaluate(async () => {
    await Promise.allSettled(
      document
        .getAnimations()
        .filter((animation) => Number.isFinite(animation.effect?.getComputedTiming().endTime))
        .map((animation) => animation.finished)
    )
  })
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'])
    .analyze()
  expect(results.violations).toEqual([])
}

async function assertNoHorizontalOverflow(page: import('@playwright/test').Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1
  )
  expect(overflow).toBe(false)
}

async function assertEditorScroll(page: import('@playwright/test').Page) {
  const settings = page.getByRole('region', { name: 'Настройки акции' })
  await settings.hover()
  await page.mouse.wheel(0, 800)
  await expect.poll(() => settings.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  await expect(page.getByRole('banner').first()).toBeInViewport({ ratio: 1 })
  expect(
    await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)
  ).toBeLessThanOrEqual(1)
  await settings.evaluate((el) => {
    el.scrollTop = 0
  })
}

test.describe('Public Campaign, Cookie Gating, Recovery & Accessibility', () => {
  test('healthz, blocked signup, cookie pixel gating, full spin + cookie recovery + anti-repeat + WCAG AA', async ({
    page,
    browser,
    request,
  }, testInfo) => {
    // 1. Health check & blocked public registration
    const health = await request.get('/api/healthz')
    expect(health.status()).toBe(200)
    expect(await health.json()).toEqual({ ok: true })
    expect((await request.get('/design-gallery')).status()).toBe(404)

    // Fail-closed CSRF check: mutating POST without Origin/Referer is rejected in production (A14)
    const csrfBlocked = await request.post('/api/public/campaigns/bellarti-winter/spin', {
      data: {},
    })
    expect(csrfBlocked.status()).toBe(403)

    const originHeader = { origin: new URL(baseURL).origin }
    const blockedSignup = await request.post('/api/auth/sign-up/email', {
      // The health check does not load the auth bundle. Allow its cold start on slow disks.
      timeout: 30_000,
      headers: originHeader,
      data: {
        email: 'blocked@example.com',
        password: 'VeryStrongPassword123!',
        name: 'Blocked User',
      },
    })
    expect(blockedSignup.status()).toBeGreaterThanOrEqual(400)
    expect(blockedSignup.status()).toBeLessThan(500)

    // 2. Verify public API never leaks weight/stock_cap/remaining_stock (INV-1.2)
    const publicDto = await request.get('/api/public/campaigns/bellarti-winter')
    expect(publicDto.status()).toBe(200)
    const rawDtoText = await publicDto.text()
    expect(rawDtoText).not.toContain('stockCap')
    expect(rawDtoText).not.toContain('stock_cap')
    expect(rawDtoText).not.toContain('remaining_stock')
    expect(rawDtoText).not.toContain('"weight"')

    // A fresh visitor has no prior analytics consent.
    const blockedTrackers: string[] = []
    page.on('request', (req) => {
      const url = req.url()
      if (url.includes('mc.yandex.ru') || url.includes('top-fwz1.mail.ru')) {
        blockedTrackers.push(url)
      }
    })

    // 4. Landing page -> active campaign
    await page.goto('/?utm_source=clinic-site')
    await expect(page).toHaveURL(/\/c\/bellarti-winter\?utm_source=clinic-site$/)
    await assertNoHorizontalOverflow(page)
    await assertZeroAxeViolations(page)
    await capture(page, 'start', testInfo.project.name)

    // 5. Open public campaign /c/bellarti-winter with reduced motion for snappy deterministic reveal
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.route(
      '**/api/public/campaigns/bellarti-winter/recovery',
      async (route) => {
        const spin = await page.waitForResponse(
          (response) => response.url().endsWith('/bellarti-winter/spin') && response.ok()
        )
        const { entitlement } = await spin.json()
        await route.fulfill({ json: { entitlement: { ...entitlement, code: 'STALE-RECOVERY' } } })
      },
      { times: 1 }
    )
    const opened = page.waitForResponse(
      (response) =>
        response.url().endsWith('/bellarti-winter/events') &&
        response.request().postDataJSON()?.eventType === 'wheel_open'
    )
    await page.goto(
      `/c/bellarti-winter?utm_source=e2e_test&utm_medium=banner&utm_content=${'a'.repeat(140)}`
    )
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    expect((await opened).ok()).toBe(true)
    await assertNoHorizontalOverflow(page)

    expect(blockedTrackers).toEqual([])
    await expect(page.locator('footer')).toHaveCount(0)
    await expect(
      page.getByRole('button', { name: /Только необходимые|Все подарки и условия|Призы и правила/ })
    ).toHaveCount(0)
    await assertZeroAxeViolations(page)
    await capture(page, 'campaign', testInfo.project.name)

    const contactForm = page.locator('[data-contact-form]')
    const phoneInput = contactForm.locator('input[type="tel"]')
    const spinBtn = contactForm.getByRole('button', { name: 'Крутить колесо' })
    const wheel = page.getByRole('region', { name: 'Колесо подарков' })
    const pdnCheckbox = contactForm.getByRole('checkbox', {
      name: /согласие на обработку данных/,
    })
    const viewport = page.viewportSize()!
    if (testInfo.project.name === 'desktop-1440') {
      for (const [width, height] of [
        [768, 1024],
        [1280, 800],
      ] as const) {
        await page.setViewportSize({ width, height })
        await assertNoHorizontalOverflow(page)
        await expect(spinBtn).toBeInViewport({ ratio: 1 })
        await expect(wheel).toBeInViewport({ ratio: 1 })
        await capture(page, 'campaign', `${width}x${height}`)
      }
      await page.setViewportSize(viewport)
      await expect
        .poll(() =>
          page.evaluate(() => {
            const form = document.querySelector('[data-contact-form]')!.getBoundingClientRect()
            const wheel = document
              .querySelector('[aria-label="Колесо подарков"]')!
              .getBoundingClientRect()
            return Math.abs(form.top + form.height / 2 - (wheel.top + wheel.height / 2))
          })
        )
        .toBeLessThanOrEqual(1)
    }
    await expect(contactForm).toBeVisible()
    await expect(wheel).toBeVisible()
    await expect(phoneInput).not.toBeFocused()
    // A compact funnel: the field's name is its placeholder, the label is for screen readers.
    await expect(phoneInput).toHaveAttribute(
      'placeholder',
      await phoneInput.evaluate((el) => (el as HTMLInputElement).labels![0]!.textContent!.trim())
    )
    await expect(spinBtn).toBeInViewport({ ratio: 1 })
    await expect(contactForm.getByRole('checkbox')).toHaveCount(1)
    if (viewport.width < 640) {
      const formBox = (await contactForm.boundingBox())!
      const wheelBox = (await wheel.boundingBox())!
      expect(formBox.width).toBeGreaterThanOrEqual(viewport.width - 48)
      expect(wheelBox.y).toBeGreaterThanOrEqual(formBox.y + formBox.height)
      await page.setViewportSize({ width: viewport.width, height: viewport.height - 200 })
      await assertNoHorizontalOverflow(page)
      await phoneInput.scrollIntoViewIfNeeded()
      await expect(phoneInput).toBeInViewport({ ratio: 1 })
      await spinBtn.scrollIntoViewIfNeeded()
      await expect(spinBtn).toBeInViewport({ ratio: 1 })
      await page.setViewportSize(viewport)
    }
    expect(
      await phoneInput.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
    ).toBeGreaterThanOrEqual(16)
    await capture(page, 'form', testInfo.project.name)
    await expect(contactForm.getByText(/Имеются противопоказания/)).toHaveCount(0)
    await expect(contactForm.getByText('Условия акции · 18+', { exact: true })).toHaveCount(0)
    await expect(
      contactForm.getByText(/18\+|Сертификат действует|Используется однократно/)
    ).toHaveCount(0)
    await expect(contactForm.getByText(/Не суммируется с акциями|ИНН 7728309333/)).toHaveCount(0)
    await expect(contactForm.getByRole('list', { name: 'Услуги по сертификатам' })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(contactForm).toBeVisible()
    await assertNoHorizontalOverflow(page)

    // Validation only marks the controls: no visible error text, the form keeps its height.
    const formHeight = () => contactForm.evaluate((el) => el.getBoundingClientRect().height)
    const originalFormHeight = await formHeight()
    await spinBtn.click()
    // One submit reports every invalid field; focus lands on the first one.
    await expect(phoneInput).toBeFocused()
    await expect(phoneInput).toHaveAttribute('aria-invalid', 'true')
    await expect(phoneInput).toHaveAccessibleDescription(
      /Укажите номер телефона|Номер: \+7 и 10 цифр/
    )
    await expect(contactForm.getByLabel('Ваше имя')).toHaveAttribute('aria-invalid', 'true')
    await expect(pdnCheckbox).toHaveAttribute('aria-invalid', 'true')
    // The field's own message is only its accessible description.
    await expect(
      contactForm.locator('.sr-only', { hasText: 'Укажите номер телефона' })
    ).toHaveCount(1)
    expect(await formHeight()).toBe(originalFormHeight)
    await assertZeroAxeViolations(page)
    // The consent link receives clicks on its text independently of the checkbox label.
    const consentLinkHits = await page.locator('.campaign-consent a').evaluateAll((links) =>
      links.map((link) => {
        const box = link.getBoundingClientRect()
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
        return hit === link || link.contains(hit)
      })
    )
    expect(consentLinkHits).toEqual([true])
    await capture(page, 'validation', testInfo.project.name)

    // 7. Fill unique phone per project with paste-style RU format "8 (910) ..." & mandatory PDn consent
    const projectSuffix =
      testInfo.project.name === 'mobile-android-360'
        ? '11101'
        : testInfo.project.name === 'mobile-ios-390'
          ? '11102'
          : '11103'
    const rawPhone = `8 (910) 55${projectSuffix.slice(0, 1)}-${projectSuffix.slice(1, 3)}-${projectSuffix.slice(3, 5)}`

    await phoneInput.fill(rawPhone)
    await page.getByLabel(/Ваше имя/i).fill('Тестовый Пациент')
    await spinBtn.click()
    await expect(pdnCheckbox).toBeFocused()
    await expect(pdnCheckbox).toBeInViewport({ ratio: 1 })
    await expect(pdnCheckbox).toHaveAccessibleDescription(
      'Отметьте согласие, чтобы получить подарок'
    )
    await expect(pdnCheckbox).toHaveCSS('width', '44px')
    await expect(pdnCheckbox).toHaveCSS('height', '44px')
    expect(await pdnCheckbox.evaluate((el) => getComputedStyle(el, '::before').borderWidth)).toBe(
      '2px'
    )
    await capture(page, 'consent-error', testInfo.project.name)

    // Check mandatory PDn checkbox
    await pdnCheckbox.check()
    await expect(pdnCheckbox).not.toHaveAttribute('aria-invalid')
    const fullMotion = testInfo.project.name === 'mobile-android-360'
    const switchToReducedMotion = testInfo.project.name === 'mobile-ios-390'
    if (fullMotion || switchToReducedMotion) {
      await page.emulateMedia({ reducedMotion: 'no-preference' })
    }
    await spinBtn.click()
    if (fullMotion || switchToReducedMotion) {
      await expect(pdnCheckbox).toBeDisabled()
      await expect(page.locator('p[aria-live="polite"]')).toHaveText('Колесо вращается…')
      await expect(page.getByLabel('Колесо подарков')).toBeInViewport({ ratio: 1 })
    }
    if (switchToReducedMotion) {
      await expect
        .poll(() =>
          page.evaluate(() =>
            document
              .getAnimations()
              .some((animation) => animation.effect?.getTiming().duration === 3900)
          )
        )
        .toBe(true)
      await page.emulateMedia({ reducedMotion: 'reduce' })
    }

    // 8. Result certificate appears with a real code and booking link.
    const codeLocator = page.locator('text=/REME-[2-9A-HJ-NP-Z]{8}/').first()
    await expect(codeLocator).toBeVisible({ timeout: switchToReducedMotion ? 2000 : 15_000 })
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
    const issuedCode = (await codeLocator.textContent())!.trim()
    expect(issuedCode).toMatch(/^REME-[2-9A-HJ-NP-Z]{8}$/)
    await expect(page.getByText('STALE-RECOVERY')).toHaveCount(0)

    await page.getByRole('article').evaluate(async (certificate) => {
      await Promise.allSettled(
        certificate
          .getAnimations({ subtree: true })
          .filter((animation) => Number.isFinite(animation.effect?.getComputedTiming().endTime))
          .map((animation) => animation.finished)
      )
    })
    await assertNoHorizontalOverflow(page)
    await assertZeroAxeViolations(page)
    expect(blockedTrackers).toEqual([])
    await expect(
      page.getByText(/18\+|Однократно|Не суммируется с акциями|Привязан к телефону/)
    ).toHaveCount(0)
    await expect(page.getByText('Он закреплён за вашим номером телефона')).toBeVisible()

    await expect(
      page.getByRole('button', { name: /QR для проверки в клинике|Сохранить сертификат/ })
    ).toHaveCount(0)
    await expect(page.getByRole('img', { name: 'QR-код сертификата' })).toHaveCount(0)
    if (testInfo.project.name === 'desktop-1440') {
      await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
      await page.getByRole('button', { name: 'Копировать', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Готово', exact: true })).toBeFocused()
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(issuedCode)
    }

    // 9. Reload same browser -> HttpOnly bounded recovery cookie restores EXACT same certificate (AT-07)
    // without flashing the wheel before /recovery resolves.
    await capture(page, 'certificate', testInfo.project.name)
    let releaseReloadRecovery!: () => void
    const holdReloadRecovery = new Promise<void>((resolve) => {
      releaseReloadRecovery = resolve
    })
    await page.route(
      '**/api/public/campaigns/bellarti-winter/recovery',
      async (route) => {
        await holdReloadRecovery
        await route.continue()
      },
      { times: 1 }
    )
    const reloadDone = page.reload()
    await page.waitForLoadState('domcontentloaded')
    await expect(contactForm).toHaveCount(0)
    releaseReloadRecovery()
    await reloadDone
    await expect(page.locator(`text=${issuedCode}`).first()).toBeVisible({ timeout: 10_000 })
    // A recovered certificate does not pull focus: nothing was pressed on this load.
    await expect(page.getByRole('heading', { level: 1 })).not.toBeFocused()

    const reminders = page.getByRole('button', { name: 'Напомнить о подарке' })
    await expect(reminders).toHaveAccessibleDescription(/даёте согласие на рекламу/)
    await expect(page.getByRole('link', { name: 'согласие на рекламу' })).toBeVisible()
    await reminders.click()
    const stopReminders = page.getByRole('button', { name: 'Не напоминать' })
    await expect(stopReminders).toBeVisible()
    await page.reload()
    await expect(stopReminders).toBeVisible()
    await stopReminders.click()
    await expect(reminders).toBeVisible()

    const recoveryPath = '**/api/public/campaigns/bellarti-winter/recovery'
    await page.route(recoveryPath, (route) => route.fulfill({ status: 503 }), { times: 1 })
    await page.reload()
    await expect(
      page.getByRole('heading', { name: 'Не удалось загрузить сертификат' })
    ).toBeVisible()
    await expect(contactForm).toHaveCount(0)
    await page.getByRole('button', { name: 'Повторить', exact: true }).click()
    await expect(page.getByText(issuedCode, { exact: true })).toBeVisible()
    await expect(reminders).toBeVisible()

    // 10. Clean context (different browser/device) with same phone -> already-participated with ZERO code leak (AT-08)
    const cleanContext = await browser.newContext({
      baseURL,
      viewport: page.viewportSize() ?? { width: 390, height: 844 },
    })
    const cleanPage = await cleanContext.newPage()
    await cleanPage.emulateMedia({ reducedMotion: 'reduce' })
    await cleanPage.goto('/c/bellarti-winter', { waitUntil: 'networkidle' })
    const cleanPhone = cleanPage.getByLabel('Номер телефона')
    await cleanPhone.fill(rawPhone)
    await expect(cleanPhone).toHaveValue(/\+7/)
    await cleanPage.getByLabel(/Ваше имя/i).fill('Повторная Попытка')
    await cleanPage.getByRole('checkbox').first().check({ force: true })
    await cleanPage.getByRole('button', { name: /Крутить колесо/i }).click()

    await expect(cleanPage.getByText(/Этот номер уже участвовал в акции/i)).toBeVisible({
      timeout: 10_000,
    })
    // Verify issued promo code is NOT disclosed to unauthenticated re-submission!
    await expect(cleanPage.locator(`text=${issuedCode}`)).toHaveCount(0)
    await cleanPage.getByRole('button', { name: 'Ввести другой номер' }).click()
    await expect(cleanPhone).toBeFocused()
    await expect(cleanPhone).toHaveValue('')
    await expect(cleanPage.getByRole('checkbox')).not.toBeChecked()
    await cleanContext.close()
  })

  test('the form stays open after a failed request and retry spins the visible wheel', async ({
    page,
  }, testInfo) => {
    await page.goto('/c/first-visit')
    const form = page.locator('[data-contact-form]')
    const wheel = page.getByRole('region', { name: 'Колесо подарков' })
    await expect(form.getByRole('heading', { name: 'Подарок к первому визиту' })).toBeVisible()
    const wheelBox = (await wheel.boundingBox())!
    const formBox = (await form.boundingBox())!
    if (page.viewportSize()!.width < 768) {
      expect(wheelBox.y).toBeGreaterThanOrEqual(formBox.y + formBox.height)
    } else {
      expect(wheelBox.x + wheelBox.width).toBeLessThanOrEqual(formBox.x)
    }
    await assertNoHorizontalOverflow(page)
    await assertZeroAxeViolations(page)
    await capture(page, 'form-first', testInfo.project.name)
    const phone = '+7916555' + String(page.viewportSize()!.width).padStart(4, '0')
    await form.getByLabel('Номер телефона').fill(phone)
    await form.getByLabel('Ваше имя').fill('Тест')
    await form.getByRole('checkbox').check()
    const spinEndpoint = '**/api/public/campaigns/first-visit/spin'
    await page.route(spinEndpoint, (route) => route.abort(), { times: 1 })
    const firstAttempt = page.waitForRequest(spinEndpoint)
    await form.getByRole('button', { name: 'Крутить колесо' }).click()
    await expect(form.getByRole('alert')).toContainText('повторная попытка безопасна')
    await expect(form.getByLabel('Номер телефона')).toBeEnabled()
    await expect(form.getByRole('checkbox')).toBeChecked()
    const retry = page.waitForRequest(spinEndpoint)
    await form.getByRole('button', { name: 'Крутить колесо' }).click()
    expect((await retry).postDataJSON().idempotencyKey).toBe(
      (await firstAttempt).postDataJSON().idempotencyKey
    )
    await expect(form.getByRole('button', { name: 'Колесо вращается…' })).toBeVisible()
    await expect(form.getByLabel('Номер телефона')).toBeDisabled()
    await expect(wheel).toBeInViewport({ ratio: 1 })
    await expect(page.getByRole('article')).toBeVisible({ timeout: 15000 })
  })

  test('loads the external counters with existing clinic consent', async ({ page }) => {
    const trackers: string[] = []
    await page.route(/^https:\/\/(mc\.yandex\.ru|top-fwz1\.mail\.ru)\//, async (route) => {
      trackers.push(new URL(route.request().url()).hostname)
      await route.fulfill({ contentType: 'text/javascript', body: '' })
    })
    await page
      .context()
      .addCookies([{ name: 'reme_analytics_consent', value: 'granted', url: baseURL }])

    await page.goto('/c/bellarti-winter')
    await expect.poll(() => trackers.toSorted()).toEqual(['mc.yandex.ru', 'top-fwz1.mail.ru'])
  })
})

test.describe('Staff Auth, RBAC, Reception Redemption & Admin Portal', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1200, 'Full staff workflow runs on desktop')

  test('reception RBAC and redemption, admin login and constructor, leads, analytics and settings', async ({
    browser,
    request,
  }, testInfo) => {
    test.setTimeout(90_000)
    // Prepare a real issued certificate via public API for deterministic reception lookup & admin inspection
    const spinRes = await request.post('/api/public/campaigns/bellarti-winter/spin', {
      headers: { origin: new URL(baseURL).origin },
      data: {
        idempotencyKey: `e2e-admin-flow-${testInfo.retry}-0001`,
        phone: `+7916555889${testInfo.retry}`,
        name: 'Елена Соколова',
        pdnConsent: true,
        marketingConsent: false,
        attribution: {
          utmSource: 'newsletter_reme_'.repeat(8).slice(0, 120),
          deviceType: 'mobile',
        },
      },
    })
    expect(spinRes.status()).toBe(200)
    const spinData = (await spinRes.json()) as { entitlement: { code: string } }
    const realCode = spinData.entitlement.code
    expect(realCode).toMatch(/^REME-/)

    // -----------------------------------------------------------------------
    // PART A: Reception Sign-In, RBAC Enforcement, TEST-* Reject & Redemption
    // -----------------------------------------------------------------------
    const receptionCtx = await browser.newContext({
      baseURL,
      viewport: { width: 1440, height: 900 },
    })
    const receptionPage = await receptionCtx.newPage()

    await receptionPage.goto('/admin/campaigns')
    // Unauthenticated must redirect to /admin/login
    await expect(receptionPage).toHaveURL(/\/admin\/login/)
    await assertZeroAxeViolations(receptionPage)
    await capture(receptionPage, 'staff-login')

    await receptionPage.locator('input[type="email"]').fill('reception@reme-clinic.ru')
    await receptionPage.locator('input[type="password"]').fill('RemeReception!2026#')
    await receptionPage.getByRole('button', { name: 'Войти' }).click()

    // Reception lands on /admin/redeem
    await expect(receptionPage).toHaveURL(/\/admin\/redeem/, { timeout: 15_000 })
    await assertZeroAxeViolations(receptionPage)
    const staffMenu = receptionPage.getByRole('button', { name: /Меню сотрудника/ })
    await staffMenu.click()
    await expect(receptionPage.getByRole('menuitem', { name: 'Выйти' })).toBeVisible()
    await expect(receptionPage.getByRole('menuitem', { name: /Двухфакторная защита/ })).toHaveCount(
      0
    )
    await receptionPage.keyboard.press('Escape')
    await expect(staffMenu).toBeFocused()

    // Reception blocked from /admin/campaigns (RBAC)
    await receptionPage.goto('/admin/campaigns')
    await expect(receptionPage).toHaveURL(/\/admin\/redeem/)
    // Typing before hydration would be wiped when v-model mounts, so let the redirected page settle.
    await receptionPage.waitForLoadState('networkidle')

    // INV-10.3: TEST-* code is hard-rejected at /admin/redeem
    const lookupInput = receptionPage.locator('#redeem-lookup-input')
    await lookupInput.fill('TEST-9999')
    await lookupInput.press('Enter')
    await expect(receptionPage.getByText(/Тестовый код — погашение запрещено/i)).toBeVisible()

    // Look up the real issued certificate and redeem atomically (AT-14)
    await lookupInput.fill(realCode)
    await lookupInput.press('Enter')
    await expect(receptionPage.getByText('Елена Соколова')).toBeVisible()
    await lookupInput.fill('TEST-9999')
    await expect(receptionPage.getByRole('button', { name: /Погасить подарок/i })).toHaveCount(0)
    await expect(receptionPage.getByText(/Тестовый код — погашение запрещено/i)).toBeVisible()
    await lookupInput.fill(realCode)
    await expect(receptionPage.getByText('Елена Соколова')).toBeVisible()
    await capture(receptionPage, 'reception')
    await receptionPage.setViewportSize({ width: 360, height: 640 })
    // Two steps in the card itself: Escape steps back to the button, a second press confirms.
    const redeemButton = receptionPage.getByRole('button', { name: /Погасить подарок/i })
    await redeemButton.click()
    const confirmGroup = receptionPage.getByRole('group', { name: /^Погасить REME-/ })
    await expect(confirmGroup).toBeFocused()
    await receptionPage.keyboard.press('Escape')
    await expect(redeemButton).toBeFocused()
    await redeemButton.click()
    const confirmRedemption = confirmGroup.getByRole('button', { name: 'Подтвердить', exact: true })
    await confirmRedemption.scrollIntoViewIfNeeded()
    await expect(confirmRedemption).toBeInViewport({ ratio: 1 })
    await capture(receptionPage, 'reception-confirm-360')
    await confirmGroup.getByLabel(/Заметка для коллег/).fill('Тестовый визит')
    await assertZeroAxeViolations(receptionPage)
    await confirmRedemption.click()

    // The card stays in place, announces its new status and takes focus.
    await expect(receptionPage.getByRole('status').filter({ hasText: /Погашен/ })).toBeVisible({
      timeout: 10_000,
    })
    await expect(receptionPage.locator('h3[id^="redeem-card-"]').first()).toBeFocused()
    await receptionCtx.close()

    // -----------------------------------------------------------------------
    // PART B: Admin sign-in, constructor, leads, exports, analytics and settings.
    // -----------------------------------------------------------------------
    const adminCtx = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } })
    const adminPage = await adminCtx.newPage()

    // Typing before hydration would be wiped when v-model mounts (seen as an empty email).
    await adminPage.goto('/admin/login', { waitUntil: 'networkidle' })
    await adminPage.locator('input[type="email"]').fill('admin@reme-clinic.ru')
    await adminPage.locator('input[type="password"]').fill('RemeAdmin!2026#')

    await adminPage.getByRole('button', { name: 'Войти' }).click()

    // 1. Campaigns dashboard
    await expect(adminPage).toHaveURL(/\/admin\/campaigns/, { timeout: 15_000 })
    await expect(adminPage.getByText(/BELLARTI «Белая коза»/i).first()).toBeVisible()
    const campaignRow = adminPage.locator('[data-campaign-row]').first()
    await expect(campaignRow).toBeVisible()
    await expect(campaignRow.locator('span.rounded-full.ring-inset')).toHaveCount(0)
    await assertNoHorizontalOverflow(adminPage)
    await assertZeroAxeViolations(adminPage)
    const dismissToast = adminPage.getByRole('button', { name: 'Скрыть уведомление' })
    if (await dismissToast.isVisible()) await dismissToast.click()
    await capture(adminPage, 'campaigns')
    await adminPage.setViewportSize({ width: 390, height: 844 })
    await capture(adminPage, 'campaigns-mobile-390')
    await assertNoHorizontalOverflow(adminPage)
    await adminPage.setViewportSize({ width: 1440, height: 900 })

    // 2. Constructor + Zero-DB Test Spin (verify 0 new DB leads created!)
    const leadsBeforeTestSpin = (await (await adminCtx.request.get('/api/admin/leads')).json())
      .total as number
    await adminPage.emulateMedia({ reducedMotion: 'reduce' })
    await adminPage.getByRole('link', { name: 'Настроить', exact: true }).first().click()
    await expect(adminPage).toHaveURL(/\/admin\/campaigns\/.+\/edit/, { timeout: 15_000 })
    await expect(adminPage.getByRole('button', { name: /Тестовый спин/i })).toBeVisible()
    await capture(adminPage, 'constructor')
    await adminPage.setViewportSize({ width: 360, height: 640 })
    await expect(adminPage.getByRole('main')).toBeVisible()
    // Nothing to save yet: on a phone the save icon says so and stays focusable without acting.
    await expect(
      adminPage.getByRole('button', { name: 'Изменения сохранены', exact: true })
    ).toHaveAttribute('aria-disabled', 'true')
    await adminPage.getByRole('tab', { name: 'Оформление' }).click()
    await adminPage.getByLabel('Заголовок страницы').fill('Заголовок в черновике')
    const saveDraft = adminPage.getByRole('button', { name: 'Сохранить черновик', exact: true })
    await expect(saveDraft).toBeVisible()
    await assertEditorScroll(adminPage)
    await saveDraft.click()
    await expect(adminPage.getByText('Черновик правок сохранён', { exact: true })).toBeVisible()
    await adminPage.reload({ waitUntil: 'networkidle' })
    await adminPage.getByRole('tab', { name: 'Оформление' }).click()
    await expect(adminPage.getByLabel('Заголовок страницы')).toHaveValue('Заголовок в черновике')
    await assertNoHorizontalOverflow(adminPage)
    await capture(adminPage, 'constructor-mobile-draft-360')
    // Five tabs scroll in one row on a phone; choosing one brings it fully into view.
    const resultTab = adminPage.getByRole('tab', { name: 'Сертификат', exact: true })
    await resultTab.click()
    await expect(resultTab).toBeInViewport({ ratio: 1 })
    await adminPage.getByRole('tab', { name: /^Призы/ }).click()
    await assertNoHorizontalOverflow(adminPage)
    await capture(adminPage, 'constructor-prizes-360')
    for (const [width, height, name] of [
      [390, 844, 'mobile-390'],
      [768, 1024, 'tablet-768'],
    ] as const) {
      await adminPage.setViewportSize({ width, height })
      await expect(adminPage.getByRole('heading', { level: 1 }).first()).toBeVisible()
      await assertNoHorizontalOverflow(adminPage)
      await adminPage.getByRole('tab', { name: /^(Предпросмотр|Превью)$/ }).click()
      // A phone previews at its own width; the width switch appears from 640px.
      if (width >= 640)
        await adminPage.getByRole('button', { name: 'iPhone 17 Pro Max', exact: true }).click()
      const preview = adminPage.locator('.device--iphone .device-screen')
      await expect(preview).toBeInViewport({ ratio: 0.99 })
      expect(await preview.evaluate((el) => [el.clientWidth, el.clientHeight])).toEqual([440, 956])
      const bounds = await adminPage.locator('[data-surface="campaign"]').boundingBox()
      expect(bounds?.x).toBeGreaterThanOrEqual(0)
      expect((bounds?.x ?? 0) + (bounds?.width ?? Infinity)).toBeLessThanOrEqual(width)
      await capture(adminPage, 'constructor-' + name)
      await adminPage.getByRole('tab', { name: /^(Предпросмотр|Превью)$/ }).press('ArrowLeft')
      await expect(adminPage.getByRole('tab', { name: 'Настройки' })).toHaveAttribute(
        'aria-selected',
        'true'
      )
    }
    await adminPage.setViewportSize({ width: 1440, height: 900 })
    await adminPage.getByRole('button', { name: 'Десктоп' }).click()
    // The preview menu switches public screen states.
    const viewMenu = adminPage.getByRole('button', { name: 'Вид', exact: true })
    await viewMenu.click()
    await assertZeroAxeViolations(adminPage)
    const publish = adminPage.getByRole('button', { name: 'Опубликовать изменения', exact: true })
    const publishBox = await publish.boundingBox()
    expect(publishBox).not.toBeNull()
    await adminPage.mouse.click(
      publishBox!.x + publishBox!.width / 2,
      publishBox!.y + publishBox!.height / 2
    )
    await expect(adminPage.getByRole('menu')).toHaveCount(0)
    await expect(adminPage.getByRole('dialog')).toHaveCount(0)
    await expect(viewMenu).toBeFocused()
    await viewMenu.click()
    await expect(adminPage.getByRole('menuitemcheckbox')).toHaveCount(0)
    await adminPage.keyboard.press('Escape')
    await expect(viewMenu).toBeFocused()
    await adminPage.getByRole('tab', { name: /^Призы/ }).click()
    await adminPage
      .getByRole('button', { name: /Настроить приз/ })
      .first()
      .press('Enter')
    const backToSectors = adminPage.getByRole('button', { name: 'Все призы' })
    await expect(backToSectors).toBeVisible()
    await adminPage.getByRole('button', { name: /Расширенные настройки приза/ }).click()
    await adminPage.setViewportSize({ width: 1900, height: 533 })
    await assertEditorScroll(adminPage)
    await capture(adminPage, 'constructor-short-desktop')
    await adminPage.setViewportSize({ width: 1440, height: 900 })
    await adminPage.getByLabel('Загрузить иконку').setInputFiles({
      name: 'prize-icon.png',
      mimeType: 'image/png',
      buffer: await sharp({
        create: { width: 24, height: 24, channels: 3, background: '#5a5037' },
      })
        .png()
        .toBuffer(),
    })
    await expect(adminPage.getByRole('button', { name: 'Убрать иконку' })).toBeVisible()
    await expect(adminPage.locator('svg image[href^="/uploads/"]')).toHaveCount(1)
    await backToSectors.click()
    await adminPage.getByRole('button', { name: 'Сохранить черновик', exact: true }).click()
    await expect(adminPage.getByText('Черновик правок сохранён', { exact: true })).toBeVisible()

    // Switching preview states during a spin must release the wheel when it is shown again.
    const testSpin = adminPage.getByRole('button', { name: /Тестовый спин/i })
    const preview = adminPage.locator('[data-surface="campaign"]')
    await adminPage.emulateMedia({ reducedMotion: 'no-preference' })
    await testSpin.click()
    await expect(preview.getByText('Тестовая прокрутка колеса…')).toBeAttached()
    await expect(preview.locator('input[type="tel"]')).toBeDisabled()
    await viewMenu.click()
    await adminPage.getByRole('menuitemradio', { name: 'Пауза' }).click()
    await expect(preview.getByRole('heading', { name: /Обновляем условия/ })).toBeVisible()
    await adminPage.getByRole('button', { name: 'Вид: Пауза' }).click()
    await adminPage.getByRole('menuitemradio', { name: 'Старт', exact: true }).click()
    await expect(preview.getByRole('button', { name: 'Крутить колесо' })).toBeEnabled()

    await adminPage.getByRole('tab', { name: 'Оформление' }).click()
    await expect(preview.locator('[data-contact-form]')).toBeVisible()
    await expect(preview.getByLabel('Колесо подарков')).toBeVisible()
    await expect(adminPage.getByRole('button', { name: /Форма сразу|Сначала колесо/ })).toHaveCount(
      0
    )
    await expect(preview.getByText(/Сертификат действует/)).toHaveCount(0)
    await expect(preview.getByRole('heading', { level: 1 })).toBeVisible()
    await assertZeroAxeViolations(adminPage)
    await capture(adminPage, 'constructor-form-first-desktop')
    await adminPage.getByRole('button', { name: 'iPhone 17 Pro Max', exact: true }).click()
    await expect(preview.locator('[data-contact-form]')).toBeVisible()
    await expect(preview.getByLabel('Колесо подарков')).toBeVisible()
    await capture(adminPage, 'constructor-form-first-390')
    await adminPage.getByRole('button', { name: '360', exact: true }).click()
    await expect(preview.locator('[data-contact-form]')).toBeVisible()
    const consentHeight = await preview.locator('.campaign-consent > span').evaluate((el) => {
      const style = getComputedStyle(el)
      return el.getBoundingClientRect().height / parseFloat(style.lineHeight)
    })
    // One quiet line even at 360 px
    expect(consentHeight).toBeLessThanOrEqual(1.2)
    await capture(adminPage, 'constructor-form-first-360')
    await adminPage.getByRole('button', { name: 'Обсидиан и шампань' }).click()
    await expect(preview.locator('header')).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
    await assertZeroAxeViolations(adminPage)
    await capture(adminPage, 'constructor-form-first-dark-360')
    await adminPage.getByRole('button', { name: 'Десктоп' }).click()
    await assertZeroAxeViolations(adminPage)
    await capture(adminPage, 'constructor-form-first-dark-desktop')
    await adminPage.getByRole('button', { name: /Новогодняя хвоя/ }).click()
    await expect(preview).toHaveAttribute('data-preset', 'new-year-fir')
    await assertZeroAxeViolations(adminPage)
    await capture(adminPage, 'constructor-new-year')
    await adminPage.getByRole('button', { name: 'Архитектура Re’Me' }).click()
    await adminPage.emulateMedia({ reducedMotion: 'reduce' })
    await testSpin.click()
    await expect(adminPage.locator('text=TEST-0000').first()).toBeVisible({ timeout: 10_000 })
    await expect(preview.getByRole('heading', { name: 'Подарок ваш' })).toBeVisible()
    await expect(preview.getByText(/Тестовый режим:|Вернуться к колесу/)).toHaveCount(0)
    await expect(adminPage.getByRole('button', { name: 'Сбросить тест' })).toBeVisible()
    await capture(adminPage, 'constructor-test')
    const leadsAfterTestSpin = (await (await adminCtx.request.get('/api/admin/leads')).json())
      .total as number
    expect(leadsAfterTestSpin).toBe(leadsBeforeTestSpin)

    // 3. Leads list + real CSV/XLSX formula-safe exports + Lead detail + UNREDEEM
    await adminPage.goto('/admin/leads')
    await expect(adminPage.getByRole('link', { name: 'Елена Соколова' }).first()).toBeVisible({
      timeout: 10_000,
    })
    await assertZeroAxeViolations(adminPage)

    const csvRes = await adminCtx.request.get('/api/admin/leads/export.csv')
    await capture(adminPage, 'leads')
    expect(csvRes.status()).toBe(200)
    expect(csvRes.headers()['content-type']).toContain('text/csv')
    const csvText = await csvRes.text()
    expect(csvText).toContain(realCode)

    const xlsxRes = await adminCtx.request.get('/api/admin/leads/export.xlsx')
    expect(xlsxRes.status()).toBe(200)
    expect(xlsxRes.headers()['content-type']).toContain('spreadsheetml')

    // Open lead detail
    await adminPage.getByRole('link', { name: 'Елена Соколова' }).first().click()
    await expect(adminPage).toHaveURL(/\/admin\/leads\/.+/)
    await expect(adminPage.getByRole('heading', { name: 'Елена Соколова' })).toBeVisible({
      timeout: 10_000,
    })
    await expect(adminPage.getByText(realCode).first()).toBeVisible()
    await assertZeroAxeViolations(adminPage)
    await capture(adminPage, 'lead-detail')
    for (const [width, height] of [
      [360, 640],
      [1024, 768],
    ] as const) {
      await adminPage.setViewportSize({ width, height })
      await assertNoHorizontalOverflow(adminPage)
    }
    await adminPage.setViewportSize({ width: 1440, height: 900 })
    await adminPage.getByRole('button', { name: /согласия/i }).click()
    const proof = adminPage.getByRole('dialog', { name: /Подтверждение согласия/ })
    await expect(proof.getByText(/согласие на рекламу: позвоним/)).toBeVisible()
    await adminPage.emulateMedia({ media: 'print' })
    await expect(proof.getByText(/согласие на рекламу: позвоним/)).toBeVisible()
    await expect(adminPage.getByRole('heading', { name: 'Елена Соколова' })).toBeHidden()
    await expect(proof.getByRole('button', { name: 'Печать / PDF' })).toBeHidden()
    await adminPage.emulateMedia({ media: 'screen' })
    await proof.getByRole('button', { name: 'Закрыть', exact: true }).click()

    // 4. Analytics
    await adminPage.goto('/admin/analytics')
    await expect(adminPage.getByRole('heading', { name: 'Аналитика' })).toBeVisible()
    await expect(adminPage.getByRole('heading', { name: 'Воронка участия' })).toBeVisible()
    await assertZeroAxeViolations(adminPage)
    const bySource = adminPage.getByRole('table', { name: 'Сертификаты по источникам' })
    await expect(bySource.getByRole('columnheader', { name: 'Погашено' })).toBeVisible()
    await expect(bySource.getByRole('rowheader', { name: /newsletter_reme_/ })).toBeVisible()
    await capture(adminPage, 'analytics')
    await adminPage.setViewportSize({ width: 360, height: 640 })
    await adminPage.getByRole('combobox', { name: 'Период' }).selectOption('custom')
    await expect(adminPage.getByLabel('С даты')).toBeVisible()
    await expect(adminPage.getByLabel('По дату')).toBeVisible()
    await assertNoHorizontalOverflow(adminPage)
    await capture(adminPage, 'analytics-mobile-360')
    await adminPage.setViewportSize({ width: 1440, height: 900 })

    // 5. Settings (Integrations, Staff, Audit, 152-FZ)
    await adminPage.goto('/admin/settings')
    await expect(adminPage.getByRole('heading', { name: 'Настройки клиники' })).toBeVisible()
    await assertZeroAxeViolations(adminPage)
    await capture(adminPage, 'settings')

    await adminPage.getByRole('tab', { name: 'Сотрудники' }).click()
    await expect(adminPage.getByText('reception@reme-clinic.ru')).toBeVisible()

    await adminPage.getByRole('tab', { name: 'Журнал действий' }).click()
    await expect(
      adminPage.getByText('Погашение сертификата', { exact: true }).first()
    ).toBeVisible()
    await adminPage.setViewportSize({ width: 390, height: 844 })
    await assertNoHorizontalOverflow(adminPage)
    await assertZeroAxeViolations(adminPage)
    const tabTops = await adminPage
      .getByRole('tablist', { name: 'Разделы настроек' })
      .getByRole('tab')
      .evaluateAll((tabs) => tabs.map((el) => Math.round(el.getBoundingClientRect().top)))
    expect(Math.max(...tabTops) - Math.min(...tabTops)).toBeLessThanOrEqual(2)
    await capture(adminPage, 'audit-mobile-390')
    const privacyTab = adminPage.getByRole('tab', { name: 'Персональные данные' })
    await privacyTab.click()
    await expect(privacyTab).toBeInViewport({ ratio: 0.99 })
    await expect(
      adminPage.getByRole('heading', { name: 'Удаление данных пациента по запросу' })
    ).toBeVisible()
    await adminPage.setViewportSize({ width: 1440, height: 900 })

    await adminPage.getByRole('button', { name: /Меню сотрудника/ }).click()
    await adminPage.getByRole('menuitem', { name: 'Выйти' }).click()
    await expect(adminPage).toHaveURL(/\/admin\/login/)
    await adminPage.waitForLoadState('networkidle')
    await adminPage.getByLabel('Рабочая почта').fill('admin@reme-clinic.ru')
    await adminPage.locator('input[type="password"]').fill('RemeAdmin!2026#')
    await adminPage.getByRole('button', { name: 'Войти' }).click()
    await expect(adminPage).toHaveURL(/\/admin\/campaigns/)
    expect((await adminCtx.request.get('/api/admin/me')).ok()).toBe(true)

    await adminCtx.close()
  })
})
