import { describe, expect, it } from 'vitest'
import {
  appearanceConfigSchema,
  buildDefaultAppearance,
  buildDefaultLegal,
  buildDefaultResult,
  buildStarterSectors,
  defaultFormFields,
  formConfigSchema,
  resultConfigSchema,
  type CampaignEditorPayload,
} from '../../shared/schemas/campaign'
import { validateCampaignConfig } from '../../shared/domain/campaign-validation'
import {
  neutralizeSpreadsheetFormula,
  serializeFormulaSafeCsv,
} from '../../shared/domain/export-safety'
import {
  computeEntitlementExpiryMs,
  formatCampaignCountdownMsk,
  formatMskDateRu,
  formatMskDateTimeRu,
  mskDateEndInclusiveMs,
  parseRuOrIsoDateToYmd,
} from '../../shared/domain/msk'
import {
  formatPhoneDisplay,
  formatPhoneInputLive,
  normalizePhoneToE164,
} from '../../shared/domain/phone'
import { buildSqnsBookingUrl, withBookingPromoCode } from '../../shared/domain/sqns'

function buildValidCampaignPayload(): CampaignEditorPayload {
  return {
    name: 'BELLARTI Декабрь',
    slug: 'bellarti-winter',
    isGuaranteedPrize: true,
    startsAtDate: '2026-12-01',
    endsAtDate: '2026-12-31',
    showCountdown: true,
    exhaustedSectorMode: 'MARK_DEPLETED',
    cooldownMode: 'INDEPENDENT',
    cooldownDays: null,
    validityMode: 'FIXED_DATE',
    validityFixedDate: '2026-12-31',
    validityRelativeDays: 14,
    redemptionHardCutoffDate: null,
    themePreset: 'brandbook-olive',
    appearance: buildDefaultAppearance('brandbook-olive'),
    form: { fields: defaultFormFields() },
    legal: buildDefaultLegal(),
    result: buildDefaultResult(),
    sectors: buildStarterSectors('brandbook-olive'),
  }
}

describe('Phone normalization (INV-4.1, AT-06)', () => {
  it('normalizes pasted, formatted, 8-, 7-, +7-, and bare 10-digit RU numbers to canonical E.164', () => {
    expect(normalizePhoneToE164('+79000000099')).toBe('+79000000099')
    expect(normalizePhoneToE164('89000000099')).toBe('+79000000099')
    expect(normalizePhoneToE164('8 (900) 000-00-99')).toBe('+79000000099')
    expect(normalizePhoneToE164('9000000099')).toBe('+79000000099')
    expect(normalizePhoneToE164('+7 (999) 123-45-67')).toBe('+79991234567')
    expect(formatPhoneDisplay('+79991234567')).toBe('+7 (999) 123-45-67')
    expect(formatPhoneInputLive('8 (900) 000-00-99')).toBe('+7 (900) 000-00-99')
    expect(normalizePhoneToE164('12345')).toBeNull()
  })

  it('supports valid international E.164 fallback', () => {
    expect(normalizePhoneToE164('+447911123456')).toBe('+447911123456')
    expect(formatPhoneInputLive('+447911123456')).toBe('+447911123456')
  })

  it('preserves 10-digit 8xx numbers, handles +7 + 8... paste, and allows Backspace at 3 digits', () => {
    expect(formatPhoneInputLive('8121234567')).toBe('+7 (812) 123-45-67')
    expect(formatPhoneInputLive('+789991234567')).toBe('+7 (999) 123-45-67')
    expect(formatPhoneInputLive('+7 (999')).toBe('+7 (999')
    expect(formatPhoneInputLive('+7 (999)')).toBe('+7 (999')
    expect(formatPhoneInputLive('+7 (999) 1')).toBe('+7 (999) 1')
  })
})

describe('Spreadsheet formula neutralization & CSV safety (AC-RED-03)', () => {
  it('neutralizes leading formula triggers and adds UTF-8 BOM', () => {
    expect(neutralizeSpreadsheetFormula("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0")
    expect(neutralizeSpreadsheetFormula('+79991234567')).toBe("'+79991234567")
    expect(neutralizeSpreadsheetFormula('-2+3')).toBe("'-2+3")
    expect(neutralizeSpreadsheetFormula('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)")
    expect(neutralizeSpreadsheetFormula('\t=1+1')).toBe("'\t=1+1")
    expect(neutralizeSpreadsheetFormula('Анна Соколова')).toBe('Анна Соколова')

    const csv = serializeFormulaSafeCsv(
      ['Имя', 'Телефон'],
      [["=CMD|' /C calc'!A0", '+79991234567']]
    )
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv).toContain("'=CMD|' /C calc'!A0")
    expect(csv).toContain("'+79991234567")
  })
})

describe('MSK helpers & SQNS post-hash UTM preservation', () => {
  it('parses RU/ISO dates and formats MSK inclusive timestamps cleanly', () => {
    expect(parseRuOrIsoDateToYmd('14.12.2026')).toBe('2026-12-14')
    expect(parseRuOrIsoDateToYmd('2026-12-14')).toBe('2026-12-14')
    expect(parseRuOrIsoDateToYmd('31.02.2026')).toBeNull()

    const endMs = mskDateEndInclusiveMs('2026-12-14')
    expect(formatMskDateRu(endMs)).toBe('14.12.2026')
    expect(formatMskDateTimeRu(endMs)).toBe('14.12.2026, 23:59 МСК')
    expect(
      computeEntitlementExpiryMs({
        validityMode: 'FIXED_DATE',
        validityFixedDate: '2026-12-14',
      })
    ).toBe(endMs)
  })

  it('preserves post-hash utm_source for SQNS deep links and rejects javascript: URLs', () => {
    expect(
      buildSqnsBookingUrl(
        'https://app3.sqns.ru/booking/booking?orgid=15452#/combo/99',
        'bellarti-winter'
      )
    ).toBe(
      'https://app3.sqns.ru/booking/booking?orgid=15452#/combo/99?utm_source=wheel_bellarti-winter'
    )

    expect(buildSqnsBookingUrl('javascript:alert(1)', 'bellarti')).toContain('https://app3.sqns.ru')
  })

  it('carries the promo code into the booking link, inside an SQNS hash route too', () => {
    const plain = buildSqnsBookingUrl(
      'https://app3.sqns.ru/booking/booking?orgid=15452',
      'bellarti'
    )
    expect(withBookingPromoCode(plain, 'REME-AB12CD34')).toBe(
      'https://app3.sqns.ru/booking/booking?orgid=15452&utm_source=wheel_bellarti&utm_content=REME-AB12CD34'
    )
    const routed = buildSqnsBookingUrl('https://app3.sqns.ru/b?orgid=1#/combo/99', 'bellarti')
    expect(withBookingPromoCode(routed, 'REME-AB12CD34')).toBe(
      'https://app3.sqns.ru/b?orgid=1#/combo/99?utm_source=wheel_bellarti&utm_content=REME-AB12CD34'
    )
    // The clinic's own utm_content wins; no code (voided) or an unsafe link: unchanged
    expect(withBookingPromoCode('https://app3.sqns.ru/b?utm_content=winter', 'X')).toBe(
      'https://app3.sqns.ru/b?utm_content=winter'
    )
    expect(withBookingPromoCode(plain, '')).toBe(plain)
    expect(withBookingPromoCode('javascript:alert(1)', 'X')).toBe('javascript:alert(1)')
  })
})

describe('Campaign countdown in the page header', () => {
  it('names the end date in words and says it is the campaign that ends', () => {
    const endsAt = mskDateEndInclusiveMs('2027-03-05')
    expect(formatCampaignCountdownMsk(endsAt, endsAt - 10 * 86_400_000)).toBe('Акция до 5 марта')
    expect(formatCampaignCountdownMsk(endsAt, endsAt - 2 * 3_600_000)).toBe('Осталось 2 ч 0 мин')
  })
})

describe('Campaign publish & live-edit validator (AT-03, AT-09, INV-8.2, INV-10.3)', () => {
  it('passes on a valid ReMe starter campaign', () => {
    const res = validateCampaignConfig(buildValidCampaignPayload())
    expect(res.ready).toBe(true)
    expect(res.issues).toHaveLength(0)
  })

  it('warns once about prize names a phone wheel can only show small or cut', () => {
    const starter = validateCampaignConfig(buildValidCampaignPayload())
    expect(starter.warnings.some((w) => w.code === 'WHEEL_LABEL_CRAMPED')).toBe(false)

    const payload = buildValidCampaignPayload()
    payload.sectors[0]!.shortLabel = 'Биоревитализация лица'
    payload.sectors[1]!.shortLabel = 'Профессиональная чистка'
    const res = validateCampaignConfig(payload)
    const cramped = res.warnings.filter((w) => w.code === 'WHEEL_LABEL_CRAMPED')
    expect(cramped).toHaveLength(1)
    expect(cramped[0]!.message).toContain('«Профессиональная чистка»')
    expect(res.ready).toBe(true)
  })

  it('measures cramped names in the label layout the wheel really uses', () => {
    const payload = buildValidCampaignPayload()
    payload.sectors[0]!.shortLabel = 'Консультация'
    const crampedIn = (textMode: 'auto' | 'tangential' | 'radial') => {
      payload.appearance.textMode = textMode
      return validateCampaignConfig(payload).warnings.some((w) => w.code === 'WHEEL_LABEL_CRAMPED')
    }
    expect(crampedIn('tangential')).toBe(true)
    expect(crampedIn('radial')).toBe(false)
    expect(crampedIn('auto')).toBe(false)

    // Under AUTO_HIDE, depleted sectors hidden from patients do not trigger the wheel warning.
    const autoHide = buildValidCampaignPayload()
    autoHide.exhaustedSectorMode = 'AUTO_HIDE'
    autoHide.sectors[0]!.shortLabel = 'Профессиональная чистка'
    autoHide.sectors[0]!.stockCap = 1
    autoHide.sectors[0]!.issuedCount = 1
    expect(
      validateCampaignConfig(autoHide).warnings.some((w) => w.code === 'WHEEL_LABEL_CRAMPED')
    ).toBe(false)
  })

  it('ignores hidden TEST- prefix in STATIC code mode while still blocking TEST- static codes', () => {
    const payload = buildValidCampaignPayload()
    payload.sectors[0]!.codeMode = 'STATIC'
    payload.sectors[0]!.codePrefix = 'TEST-'
    payload.sectors[0]!.staticCode = 'WELCOME15'
    expect(
      validateCampaignConfig(payload).issues.some((i) => i.code === 'FORBIDDEN_TEST_PREFIX')
    ).toBe(false)

    payload.sectors[0]!.staticCode = 'TEST-15'
    expect(
      validateCampaignConfig(payload).issues.some((i) => i.code === 'FORBIDDEN_TEST_STATIC')
    ).toBe(true)
  })

  it('blocks zero-weight active sectors (AT-03) and missing unlimited fallback (AT-09)', () => {
    const payload = buildValidCampaignPayload()
    payload.sectors[0]!.weight = 0
    for (const s of payload.sectors) s.stockCap = 10

    const res = validateCampaignConfig(payload)
    expect(res.ready).toBe(false)
    expect(res.issues.some((i) => i.code === 'ZERO_WEIGHT_ACTIVE')).toBe(true)
    expect(res.issues.some((i) => i.code === 'GUARANTEED_NEEDS_UNLIMITED')).toBe(true)
  })

  it('blocks TEST-* prefixes, reserved slugs, and deleting sectors with issuedCount > 0', () => {
    const payload = buildValidCampaignPayload()
    payload.slug = 'admin'
    payload.sectors[0]!.codePrefix = 'TEST-'
    payload.sectors[1]!.id = 'sec-kept'
    payload.sectors[1]!.stockCap = 3

    const existingMap = new Map([
      ['sec-kept', { issuedCount: 5 }],
      ['sec-removed', { issuedCount: 2 }],
    ])

    const res = validateCampaignConfig(payload, { existingSectorsById: existingMap })
    expect(res.ready).toBe(false)
    expect(res.issues.some((i) => i.code === 'RESERVED_SLUG')).toBe(true)
    expect(res.issues.some((i) => i.code === 'FORBIDDEN_TEST_PREFIX')).toBe(true)
    expect(res.issues.some((i) => i.code === 'STOCK_BELOW_ISSUED')).toBe(true)
    expect(res.issues.some((i) => i.code === 'CANNOT_DELETE_ISSUED_SECTOR')).toBe(true)
  })

  it('reads legacy campaign copy while keeping one field name in the form', () => {
    const fields = defaultFormFields()
    expect(
      formConfigSchema.parse({
        fields: fields.map((field) => ({ ...field, placeholder: 'Пример' })),
      }).fields
    ).toEqual(fields)
    const appearance = appearanceConfigSchema.parse({ eyebrow: 'Архив', subtitle: 'Обложка' })
    expect(appearance).not.toHaveProperty('eyebrow')
    expect(appearance.subtitle).toBe('Обложка')
  })

  it('drops the retired pageLayout from stored appearance, and defaults QR/save flags off', () => {
    // Campaigns saved with either old layout keep their appearance; the field is simply dropped.
    for (const pageLayout of ['wheel_first', 'form_first']) {
      const parsed = appearanceConfigSchema.safeParse({ pageLayout, headline: 'Старая акция' })
      expect(parsed.success).toBe(true)
      expect(parsed.data).not.toHaveProperty('pageLayout')
      expect(parsed.data?.headline).toBe('Старая акция')
    }
    expect(appearanceConfigSchema.parse({}).backgroundOverlay).toBe(true)
    expect(appearanceConfigSchema.parse({ backgroundOverlay: false }).backgroundOverlay).toBe(false)

    const defResult = resultConfigSchema.parse({})
    expect(defResult.showResultQr).toBe(false)
    expect(defResult.showSaveCertificate).toBe(false)
    expect(
      resultConfigSchema.parse({ showResultQr: true, showSaveCertificate: true }).showResultQr
    ).toBe(true)
  })
})
