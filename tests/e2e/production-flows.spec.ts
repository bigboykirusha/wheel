import { createHmac } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import sharp from 'sharp'
import { capture } from './phase5-capture'

const baseURL = process.env.E2E_BASE_URL || 'http://127.0.0.1:3123'

function decodeBase32(input: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, '')
  let bits = 0
  let value = 0
  const bytes: number[] = []
  for (const ch of clean) {
    const idx = alphabet.indexOf(ch)
    if (idx === -1) continue
    value = (value << 5) | idx
    bits += 5
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  return Buffer.from(bytes)
}

function generateTotp(secretBase32: string, timeMs = Date.now()): string {
  const counter = Math.floor(timeMs / 1000 / 30)
  const buf = Buffer.alloc(8)
  buf.writeBigUInt64BE(BigInt(counter))
  const key = decodeBase32(secretBase32)
  const hmac = createHmac('sha1', key).update(buf).digest()
  const offset = hmac[hmac.length - 1]! & 0x0f
  const code =
    (((hmac[offset]! & 0x7f) << 24) |
      ((hmac[offset + 1]! & 0xff) << 16) |
      ((hmac[offset + 2]! & 0xff) << 8) |
      (hmac[offset + 3]! & 0xff)) %
    1_000_000
  return String(code).padStart(6, '0')
}

async function assertZeroAxeViolations(page: import('@playwright/test').Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(results.violations).toEqual([])
}

async function assertNoHorizontalOverflow(page: import('@playwright/test').Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1
  )
  expect(overflow).toBe(false)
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

    const participate = page.getByRole('button', { name: 'Участвовать в акции' })
    const dialog = page.getByRole('dialog', { name: 'Укажите контакты' })
    const phoneInput = dialog.locator('input[type="tel"]')
    const spinBtn = dialog.getByRole('button', { name: 'Крутить колесо' })
    const touch = await page.evaluate(() => matchMedia('(pointer: coarse)').matches)
    const closeDialog = dialog.getByRole('button', { name: 'Закрыть диалог' })
    const viewport = page.viewportSize()!
    if (testInfo.project.name === 'desktop-1440') {
      for (const [width, height] of [
        [768, 1024],
        [1280, 800],
      ] as const) {
        await page.setViewportSize({ width, height })
        await assertNoHorizontalOverflow(page)
        await expect(participate).toBeInViewport({ ratio: 1 })
        await capture(page, 'campaign', `${width}x${height}`)
      }
      await page.setViewportSize(viewport)
    }
    await expect(dialog).toHaveCount(0)
    await expect(participate).toBeInViewport({ ratio: 1 })
    await participate.click()
    await expect(dialog).toBeVisible()
    await expect(touch ? closeDialog : phoneInput).toBeFocused()
    await expect(spinBtn).toBeInViewport({ ratio: 1 })
    if (viewport.width < 640) {
      await expect
        .poll(() =>
          dialog.evaluate((el) => {
            const viewport = window.visualViewport
            const bottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight
            return Math.abs(el.getBoundingClientRect().bottom - bottom)
          })
        )
        .toBeLessThanOrEqual(1)
      await page.setViewportSize({ width: viewport.width, height: viewport.height - 200 })
      await expect(spinBtn).toBeInViewport({ ratio: 1 })
      await page.setViewportSize(viewport)
    }
    expect(
      await phoneInput.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
    ).toBeGreaterThanOrEqual(16)
    await capture(page, 'form', testInfo.project.name)
    await expect(dialog.getByText(/Имеются противопоказания/)).toBeVisible()
    await dialog.getByText('Условия акции · 18+', { exact: true }).click()
    await expect(dialog.getByText(/Не суммируется с акциями/)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(participate).toBeFocused()
    await participate.click()
    await assertNoHorizontalOverflow(page)

    // Submit validation error check (empty form) + WCAG AA
    await spinBtn.click()
    // One submit reports every invalid field; focus lands on the first one.
    await expect(phoneInput).toBeFocused()
    await expect(phoneInput).toHaveAttribute('aria-invalid', 'true')
    await expect(phoneInput).toHaveAccessibleDescription(/Введите корректный номер телефона/)
    await expect(page.locator('input[name="pdn"]')).toHaveAttribute('aria-invalid', 'true')
    await expect(page.locator('input[name="pdn"]')).toHaveAccessibleDescription(/согласие/)
    await assertZeroAxeViolations(page)
    await capture(page, 'validation', testInfo.project.name)

    // 7. Fill unique phone per project with paste-style RU format "8 (910) ..." & PDn only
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
    await expect(dialog.locator('input[name="pdn"]')).toBeFocused()
    await expect(
      dialog.getByText('Отметьте согласие на обработку персональных данных')
    ).toBeInViewport({
      ratio: 1,
    })
    await capture(page, 'consent-error', testInfo.project.name)

    // Check mandatory PDn checkbox only (marketing remains unchecked)
    await page.getByRole('checkbox').first().check({ force: true })
    const fullMotion = testInfo.project.name === 'mobile-android-360'
    const switchToReducedMotion = testInfo.project.name === 'mobile-ios-390'
    if (fullMotion || switchToReducedMotion) {
      await page.emulateMedia({ reducedMotion: 'no-preference' })
    }
    await spinBtn.click()
    await expect(dialog).toHaveCount(0)
    if (fullMotion || switchToReducedMotion) {
      await expect(page.locator('p[aria-live="polite"]')).toHaveText('Колесо вращается…')
      await expect(page.getByRole('button', { name: 'Колесо вращается…' })).toBeDisabled()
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

    // 8. Result certificate appears with real code & scannable SVG QR
    const codeLocator = page.locator('text=/REME-[2-9A-HJ-NP-Z]{8}/').first()
    await expect(codeLocator).toBeVisible({ timeout: switchToReducedMotion ? 2000 : 15_000 })
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
    const issuedCode = (await codeLocator.textContent())!.trim()
    expect(issuedCode).toMatch(/^REME-[2-9A-HJ-NP-Z]{8}$/)
    await expect(page.getByText('STALE-RECOVERY')).toHaveCount(0)

    await assertNoHorizontalOverflow(page)
    await assertZeroAxeViolations(page)
    expect(blockedTrackers).toEqual([])
    await expect(page.getByText('Привязан к телефону')).toBeVisible()
    await expect(page.getByText(/Закреплён за номером/)).toHaveCount(0)

    const qrToggle = page.getByRole('button', { name: /QR для проверки в клинике/ })
    const certificateQr = page.getByRole('img', { name: 'QR-код сертификата' })
    if (testInfo.project.name === 'desktop-1440') {
      await expect(certificateQr).toBeVisible()
      await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
      await page.getByRole('button', { name: 'Копировать', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Скопировано', exact: true })).toBeFocused()
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(issuedCode)
    } else {
      await expect(certificateQr).toBeHidden()
      await qrToggle.click()
      await expect(qrToggle).toHaveAttribute('aria-expanded', 'true')
      await expect(certificateQr).toBeVisible()
      await qrToggle.click()
      await expect(certificateQr).toBeHidden()
    }

    // 9. Reload same browser -> HttpOnly bounded recovery cookie restores EXACT same certificate (AT-07)
    await capture(page, 'certificate', testInfo.project.name)
    await page.reload()
    await expect(page.locator(`text=${issuedCode}`).first()).toBeVisible({ timeout: 10_000 })
    // A recovered certificate does not pull focus: nothing was pressed on this load.
    await expect(page.getByRole('heading', { level: 1 })).not.toBeFocused()

    // 10. Clean context (different browser/device) with same phone -> already-participated with ZERO code leak (AT-08)
    const cleanContext = await browser.newContext({
      baseURL,
      viewport: page.viewportSize() ?? { width: 390, height: 844 },
    })
    const cleanPage = await cleanContext.newPage()
    await cleanPage.emulateMedia({ reducedMotion: 'reduce' })
    await cleanPage.goto('/c/bellarti-winter', { waitUntil: 'networkidle' })
    await cleanPage.getByRole('button', { name: 'Участвовать в акции' }).click()
    const cleanPhone = cleanPage.locator('input[type="tel"]').first()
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
    await cleanContext.close()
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
    // Optional 2FA lives in the staff menu (two presses), not on the work screen.
    const staffMenu = receptionPage.getByRole('button', { name: /Меню сотрудника/ })
    await staffMenu.click()
    await receptionPage.getByRole('menuitem', { name: /Двухфакторная защита/ }).click()
    await expect(receptionPage.getByLabel('Текущий пароль')).toBeVisible()
    await receptionPage.getByRole('button', { name: 'Закрыть диалог' }).click()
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
    await receptionPage.getByRole('button', { name: /Погасить подарок/i }).click()
    await expect(receptionPage.getByRole('dialog')).toBeVisible()
    const confirmRedemption = receptionPage.getByRole('button', { name: 'Погасить', exact: true })
    await expect(confirmRedemption).toBeInViewport({ ratio: 1 })
    await capture(receptionPage, 'reception-confirm-360')
    await receptionPage.getByText('Добавить заметку', { exact: true }).click()
    await receptionPage.getByLabel('Заметка для коллег').fill('Тестовый визит')
    await expect(confirmRedemption).toBeInViewport({ ratio: 1 })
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
    const saveDraft = adminPage.getByRole('button', { name: 'В черновик', exact: true })
    await expect(saveDraft).toBeVisible()
    await adminPage.getByRole('tab', { name: 'Оформление' }).click()
    await adminPage.getByLabel('Заголовок страницы').fill('Заголовок в черновике')
    await expect(adminPage.getByText('Не сохранено', { exact: true })).toBeVisible()
    await saveDraft.click()
    await expect(adminPage.getByText('Черновик правок', { exact: true })).toBeVisible()
    await adminPage.reload({ waitUntil: 'networkidle' })
    await expect(adminPage.getByText('Черновик правок', { exact: true })).toBeVisible()
    await assertNoHorizontalOverflow(adminPage)
    await capture(adminPage, 'constructor-mobile-draft-360')
    await expect(adminPage.getByRole('tab', { name: 'Сертификат и Tilda' })).toBeInViewport({
      ratio: 1,
    })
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
      await adminPage.getByRole('tab', { name: 'Предпросмотр' }).click()
      await adminPage.getByRole('button', { name: '390', exact: true }).click()
      await expect(adminPage.getByText(/390 × 844/)).toBeVisible()
      const preview = adminPage.getByText(/390 × 844/)
      await expect(preview).toBeInViewport()
      const bounds = await adminPage.locator('[data-surface="campaign"]').boundingBox()
      expect(bounds?.x).toBeGreaterThanOrEqual(0)
      expect((bounds?.x ?? 0) + (bounds?.width ?? Infinity)).toBeLessThanOrEqual(width)
      await capture(adminPage, 'constructor-' + name)
      await adminPage.getByRole('tab', { name: 'Предпросмотр' }).press('ArrowLeft')
      await expect(adminPage.getByRole('tab', { name: 'Настройки' })).toHaveAttribute(
        'aria-selected',
        'true'
      )
    }
    await adminPage.setViewportSize({ width: 1440, height: 900 })
    await adminPage.getByRole('button', { name: 'Десктоп' }).click()
    // Rare preview modes live in the «Вид» menu; an active one shows as a chip that turns it off.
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
    await adminPage.getByRole('menuitemcheckbox', { name: /Выбирать области кликом/ }).click()
    await expect(viewMenu).toBeFocused()
    await adminPage
      .getByRole('button', { name: /Настроить сектор/ })
      .first()
      .press('Enter')
    const backToSectors = adminPage.getByRole('button', { name: 'Все сектора' })
    await expect(backToSectors).toBeVisible()
    await adminPage.getByRole('button', { name: /Расширенные настройки приза/ }).click()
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
    await adminPage.getByRole('button', { name: /^Выбор областей, выключить/ }).click()
    await adminPage.getByRole('button', { name: 'Сохранить черновик', exact: true }).click()
    await expect(adminPage.getByText('Не сохранено', { exact: true })).toHaveCount(0)

    // Switching preview states during a spin must release the wheel when it is shown again.
    const testSpin = adminPage.getByRole('button', { name: /Тестовый спин/i })
    const preview = adminPage.locator('[data-surface="campaign"]')
    await adminPage.emulateMedia({ reducedMotion: 'no-preference' })
    await testSpin.click()
    await expect(preview.getByRole('button', { name: 'Колесо вращается…' })).toBeDisabled()
    await viewMenu.click()
    await adminPage.getByRole('menuitemradio', { name: 'Пауза' }).click()
    await expect(preview.getByRole('heading', { name: /Обновляем условия/ })).toBeVisible()
    await adminPage.getByRole('button', { name: 'Вид: Пауза' }).click()
    await adminPage.getByRole('menuitemradio', { name: 'Колесо' }).click()
    await expect(preview.getByRole('button', { name: 'Участвовать в акции' })).toBeEnabled()

    await adminPage.emulateMedia({ reducedMotion: 'reduce' })
    await testSpin.click()
    await expect(adminPage.locator('text=TEST-0000').first()).toBeVisible({ timeout: 10_000 })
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
    const proof = adminPage.getByRole('dialog', { name: /Доказательство согласия/ })
    await expect(proof.getByText(/рекламное согласие, по желанию/)).toBeVisible()
    await adminPage.emulateMedia({ media: 'print' })
    await expect(proof.getByText(/рекламное согласие, по желанию/)).toBeVisible()
    await expect(adminPage.getByRole('heading', { name: 'Елена Соколова' })).toBeHidden()
    await expect(proof.getByRole('button', { name: 'Печать / PDF' })).toBeHidden()
    await adminPage.emulateMedia({ media: 'screen' })
    await proof.getByRole('button', { name: 'Закрыть', exact: true }).click()

    // 4. Analytics
    await adminPage.goto('/admin/analytics')
    await expect(adminPage.getByRole('heading', { name: 'Аналитика' })).toBeVisible()
    await expect(adminPage.getByRole('heading', { name: 'Воронка участия' })).toBeVisible()
    await assertZeroAxeViolations(adminPage)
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
    await expect(adminPage.getByRole('tab', { name: 'Персональные данные' })).toBeInViewport({
      ratio: 1,
    })
    await capture(adminPage, 'audit-mobile-390')
    await adminPage.setViewportSize({ width: 1440, height: 900 })

    await adminPage.getByRole('tab', { name: 'Персональные данные' }).click()
    await expect(
      adminPage.getByRole('heading', { name: 'Удаление данных пациента по запросу' })
    ).toBeVisible()

    // Enabling TOTP rotates this session and revokes a previously issued session.
    const secondSession = await browser.newContext({ baseURL })
    const loginPayload = { email: 'admin@reme-clinic.ru', password: 'RemeAdmin!2026#' }
    const login = await secondSession.request.post('/api/auth/sign-in/email', {
      data: loginPayload,
      headers: { origin: new URL(baseURL).origin },
    })
    expect(login.ok()).toBe(true)
    expect((await secondSession.request.get('/api/admin/me')).ok()).toBe(true)

    await adminPage.getByRole('tab', { name: 'Сотрудники' }).click()
    await adminPage.getByRole('button', { name: 'Подключить 2FA' }).click()
    const setupDialog = adminPage.getByRole('dialog')
    await setupDialog.getByLabel('Текущий пароль').fill(loginPayload.password)
    const [enableResponse] = await Promise.all([
      adminPage.waitForResponse((r) => r.url().endsWith('/api/auth/two-factor/enable') && r.ok()),
      setupDialog.getByRole('button', { name: 'Показать QR-код' }).click(),
    ])
    const { totpURI } = (await enableResponse.json()) as { totpURI: string }
    const secret = new URL(totpURI).searchParams.get('secret')
    expect(secret).toBeTruthy()
    await expect(setupDialog.getByText('Резервные коды')).toBeVisible()
    await setupDialog.getByLabel('6-значный код из приложения').fill(generateTotp(secret!))
    await setupDialog.getByRole('button', { name: 'Подтвердить и включить' }).click()
    await expect(setupDialog).toHaveCount(0)
    await expect(adminPage.getByRole('button', { name: 'Отключить 2FA' })).toBeVisible()
    expect((await secondSession.request.get('/api/admin/me')).status()).toBe(401)
    await secondSession.close()

    await adminPage.getByRole('button', { name: /Меню сотрудника/ }).click()
    await adminPage.getByRole('menuitem', { name: 'Выйти' }).click()
    await expect(adminPage).toHaveURL(/\/admin\/login/)
    await adminPage.getByLabel('Рабочая почта').fill(loginPayload.email)
    await adminPage.locator('input[type="password"]').fill(loginPayload.password)
    await adminPage.getByRole('button', { name: 'Войти' }).click()
    await expect(adminPage.getByRole('heading', { name: 'Дополнительная проверка' })).toBeVisible()
    expect((await adminCtx.request.get('/api/admin/me')).status()).toBe(401)
    await capture(adminPage, 'staff-2fa')
    await adminPage.getByLabel('Код подтверждения (6 цифр)').fill(generateTotp(secret!))
    await adminPage.getByRole('button', { name: 'Подтвердить вход' }).click()
    await expect(adminPage).toHaveURL(/\/admin\/campaigns/)
    await adminPage.goto('/admin/settings')
    await adminPage.getByRole('tab', { name: 'Сотрудники' }).click()
    await adminPage.getByRole('button', { name: 'Отключить 2FA' }).click()
    await adminPage.getByRole('dialog').getByLabel('Текущий пароль').fill(loginPayload.password)
    await adminPage.getByRole('dialog').getByRole('button', { name: 'Отключить 2FA' }).click()
    await expect(adminPage.getByRole('button', { name: 'Подключить 2FA' })).toBeVisible()

    await adminCtx.close()
  })
})
