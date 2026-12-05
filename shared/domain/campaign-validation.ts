import { RESERVED_SLUGS } from '../constants/domain'
import { evaluateContrast, hasLowAdjacentSeparation, pickAccessibleInk } from './wcag'
import { mskDateEndInclusiveMs, mskDateStartMs, parseRuOrIsoDateToYmd } from './msk'
import { isSafeHttpUrl } from './sqns'
import { maxPhoneLabelChars, measurePhoneWedgeLabel } from './wheel'
import { campaignEditorPayloadSchema, type CampaignEditorPayload } from '../schemas/campaign'

export type ValidationTab = 'campaign' | 'appearance' | 'sectors' | 'form' | 'result'

export interface ValidationIssue {
  code: string
  tab: ValidationTab
  message: string
  severity: 'blocker' | 'warning'
}

export interface PublishReadinessResult {
  ready: boolean
  issues: ValidationIssue[]
  warnings: ValidationIssue[]
}

export function validateCampaignConfig(
  payload: CampaignEditorPayload,
  opts?: {
    existingSlugs?: ReadonlySet<string>
    currentSlug?: string
    existingSectorsById?: ReadonlyMap<string, { issuedCount: number }>
  }
): PublishReadinessResult {
  const issues: ValidationIssue[] = []
  const warnings: ValidationIssue[] = []

  const name = campaignEditorPayloadSchema.shape.name.safeParse(payload.name)
  if (!name.success) {
    issues.push({
      code: 'INVALID_CAMPAIGN_NAME',
      tab: 'campaign',
      severity: 'blocker',
      message: name.error.issues[0]!.message,
    })
  }

  // 1. Slug validation & reserved prefixes
  const cleanSlug = payload.slug.trim().toLowerCase()
  if (!/^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/.test(cleanSlug)) {
    issues.push({
      code: 'INVALID_SLUG',
      tab: 'campaign',
      severity: 'blocker',
      message: 'Адрес страницы должен содержать 3–64 символа: строчная латиница, цифры и дефис.',
    })
  } else if (RESERVED_SLUGS.has(cleanSlug) || cleanSlug === 'prototype') {
    issues.push({
      code: 'RESERVED_SLUG',
      tab: 'campaign',
      severity: 'blocker',
      message: `Адрес «/c/${cleanSlug}» зарезервирован системой.`,
    })
  } else if (
    opts?.existingSlugs &&
    cleanSlug !== opts.currentSlug &&
    opts.existingSlugs.has(cleanSlug)
  ) {
    issues.push({
      code: 'DUPLICATE_SLUG',
      tab: 'campaign',
      severity: 'blocker',
      message: `Адрес «/c/${cleanSlug}» уже используется другой кампанией.`,
    })
  }

  // 2. Schedule validation (MSK)
  const startYmd = parseRuOrIsoDateToYmd(payload.startsAtDate)
  const endYmd = parseRuOrIsoDateToYmd(payload.endsAtDate)
  if (payload.startsAtDate && !startYmd) {
    issues.push({
      code: 'INVALID_START_DATE',
      tab: 'campaign',
      severity: 'blocker',
      message: 'Некорректная дата старта акции (МСК).',
    })
  }
  if (payload.endsAtDate && !endYmd) {
    issues.push({
      code: 'INVALID_END_DATE',
      tab: 'campaign',
      severity: 'blocker',
      message: 'Некорректная дата окончания акции (МСК).',
    })
  }
  if (startYmd && endYmd) {
    if (mskDateEndInclusiveMs(endYmd) <= mskDateStartMs(startYmd)) {
      issues.push({
        code: 'INVALID_SCHEDULE_RANGE',
        tab: 'campaign',
        severity: 'blocker',
        message: 'Дата окончания акции должна быть позже даты старта (МСК).',
      })
    }
  }

  // 3. Validity mode & cooldown checks
  if (payload.validityMode === 'FIXED_DATE') {
    const fixedYmd = parseRuOrIsoDateToYmd(payload.validityFixedDate)
    if (!fixedYmd) {
      issues.push({
        code: 'MISSING_FIXED_EXPIRY',
        tab: 'campaign',
        severity: 'blocker',
        message: 'Укажите фиксированную дату окончания действия сертификата (МСК).',
      })
    }
  } else if (!payload.validityRelativeDays || payload.validityRelativeDays < 1) {
    issues.push({
      code: 'INVALID_RELATIVE_DAYS',
      tab: 'campaign',
      severity: 'blocker',
      message: 'Срок действия сертификата должен быть не менее 1 дня.',
    })
  }

  if (
    payload.cooldownMode === 'CLINIC_COOLDOWN_DAYS' &&
    (!payload.cooldownDays || payload.cooldownDays < 1)
  ) {
    issues.push({
      code: 'INVALID_COOLDOWN_DAYS',
      tab: 'campaign',
      severity: 'blocker',
      message: 'Укажите длительность межкампанийного ограничения (в днях).',
    })
  }

  // 4. Sector count, weights, stock & INV-2.1 / INV-6.2 / INV-8.2 / INV-10.3
  const activeSectors = payload.sectors.filter((s) => s.status !== 'ARCHIVED')
  if (activeSectors.length < 2 || activeSectors.length > 12) {
    issues.push({
      code: 'INVALID_SECTOR_COUNT',
      tab: 'sectors',
      severity: 'blocker',
      message: 'На колесе должно быть от 2 до 12 активных секторов.',
    })
  } else if (activeSectors.length > 8) {
    warnings.push({
      code: 'MANY_SECTORS',
      tab: 'sectors',
      severity: 'warning',
      message: 'Более 8 секторов: проверьте читаемость подписей на экране 360×640.',
    })
  }

  let eligibleTotalWeight = 0
  let unlimitedEligibleCount = 0

  for (const sec of payload.sectors) {
    const existingIssued =
      (sec.id ? opts?.existingSectorsById?.get(sec.id)?.issuedCount : undefined) ??
      sec.issuedCount ??
      0

    // INV-10.3: Ban TEST-* prefixes & static codes everywhere
    if (sec.codePrefix.trim().toUpperCase().startsWith('TEST')) {
      issues.push({
        code: 'FORBIDDEN_TEST_PREFIX',
        tab: 'sectors',
        severity: 'blocker',
        message: `Сектор «${sec.shortLabel}»: префикс TEST- зарезервирован для тестового режима.`,
      })
    }
    if (sec.codeMode === 'STATIC') {
      const staticCode = (sec.staticCode || '').trim()
      if (staticCode.length < 3) {
        issues.push({
          code: 'MISSING_STATIC_CODE',
          tab: 'sectors',
          severity: 'blocker',
          message: `Сектор «${sec.shortLabel}»: укажите статический промокод (минимум 3 символа).`,
        })
      } else if (staticCode.toUpperCase().startsWith('TEST')) {
        issues.push({
          code: 'FORBIDDEN_TEST_STATIC',
          tab: 'sectors',
          severity: 'blocker',
          message: `Сектор «${sec.shortLabel}»: статический код не может начинаться с TEST-.`,
        })
      }
    }

    // INV-8.2: Never lower stock_cap below already issued_count
    if (sec.stockCap !== null && sec.stockCap < existingIssued) {
      issues.push({
        code: 'STOCK_BELOW_ISSUED',
        tab: 'sectors',
        severity: 'blocker',
        message: `Сектор «${sec.shortLabel}»: лимит (${sec.stockCap}) меньше уже выданных сертификатов (${existingIssued}).`,
      })
    }

    if (sec.status === 'ARCHIVED') continue

    // INV-2.1: Active sectors cannot have weight = 0
    if (!Number.isInteger(sec.weight) || sec.weight < 1 || sec.weight > 9999) {
      issues.push({
        code: 'ZERO_WEIGHT_ACTIVE',
        tab: 'sectors',
        severity: 'blocker',
        message: `Сектор «${sec.shortLabel}»: вес активного сектора должен быть от 1 до 9999.`,
      })
    } else {
      const isDepleted = sec.stockCap !== null && existingIssued >= sec.stockCap
      if (!isDepleted) {
        eligibleTotalWeight += sec.weight
        if (sec.stockCap === null) {
          unlimitedEligibleCount += 1
        }
      }
    }

    // Prize type value sanity
    if (sec.prizeType === 'FIXED_DISCOUNT') {
      const amt = Number(sec.prizeValue)
      if (!Number.isFinite(amt) || amt <= 0) {
        issues.push({
          code: 'INVALID_FIXED_DISCOUNT',
          tab: 'sectors',
          severity: 'blocker',
          message: `Сектор «${sec.shortLabel}»: укажите корректную сумму скидки в рублях.`,
        })
      } else if (amt > 4000) {
        warnings.push({
          code: 'TAX_REMINDER_4000',
          tab: 'sectors',
          severity: 'warning',
          message: `Сектор «${sec.shortLabel}»: номинал свыше 4 000 ₽ требует согласования формулировки с юристом (НК РФ ст. 217).`,
        })
      }
    } else if (sec.prizeType === 'PERCENT_DISCOUNT') {
      const pct = Number(sec.prizeValue)
      if (!Number.isFinite(pct) || pct < 1 || pct > 100) {
        issues.push({
          code: 'INVALID_PERCENT_DISCOUNT',
          tab: 'sectors',
          severity: 'blocker',
          message: `Сектор «${sec.shortLabel}»: скидка в процентах должна быть от 1 до 100%.`,
        })
      }
    }

    if (sec.sqnsUrlOverride && !isSafeHttpUrl(sec.sqnsUrlOverride)) {
      issues.push({
        code: 'INVALID_SECTOR_SQNS_URL',
        tab: 'sectors',
        severity: 'blocker',
        message: `Сектор «${sec.shortLabel}»: ссылка SQNS должна начинаться с https://.`,
      })
    }

    // Contrast check
    const ink = pickAccessibleInk(sec.colorHex, '#1F1D1A', '#FAF8F4')
    const contrast = evaluateContrast(ink, sec.colorHex)
    if (!contrast.passesAA) {
      warnings.push({
        code: 'LOW_SECTOR_CONTRAST',
        tab: 'sectors',
        severity: 'warning',
        message: `Сектор «${sec.shortLabel}»: контрастность текста ${contrast.ratio}:1 ниже WCAG AA (4.5:1).`,
      })
    }
  }

  // INV-8.2: Check that no existing sector with issuedCount > 0 was hard-deleted
  if (opts?.existingSectorsById) {
    const incomingIds = new Set(payload.sectors.map((s) => s.id).filter(Boolean))
    for (const [sectorId, meta] of opts.existingSectorsById.entries()) {
      if (meta.issuedCount > 0 && !incomingIds.has(sectorId)) {
        issues.push({
          code: 'CANNOT_DELETE_ISSUED_SECTOR',
          tab: 'sectors',
          severity: 'blocker',
          message:
            'Нельзя удалить сектор, по которому уже выданы сертификаты. Используйте архивацию сектора.',
        })
      }
    }
  }

  // Prize names a 360px phone wheel can only show small or cut. One warning names them all.
  if (activeSectors.length >= 2 && activeSectors.length <= 12) {
    const pointerPosition = payload.appearance.rimStyle === 'sculpted' ? 'right' : 'top'
    // Only names that shortening would help: a size set by the wheel itself is not the admin's.
    const cramped = activeSectors.filter(
      (sec) =>
        measurePhoneWedgeLabel({
          label: sec.shortLabel,
          sliceCount: activeSectors.length,
          pointerPosition,
        }).cramped
    )
    if (cramped.length) {
      const names = cramped.map((sec) => `«${sec.shortLabel}»`).join(', ')
      const limit = maxPhoneLabelChars(activeSectors.length, pointerPosition)
      warnings.push({
        code: 'WHEEL_LABEL_CRAMPED',
        tab: 'sectors',
        severity: 'warning',
        message:
          cramped.length === 1
            ? `Надпись ${names} на колесе в телефоне получится мелкой или обрезанной. При ${activeSectors.length} секторах помещается около ${limit} знаков в слове.`
            : `Надписи ${names} на колесе в телефоне получатся мелкими или обрезанными. При ${activeSectors.length} секторах помещается около ${limit} знаков в слове.`,
      })
    }
  }

  // Adjacent slice visual separation warning
  for (let i = 0; i < activeSectors.length; i++) {
    const a = activeSectors[i]!
    const b = activeSectors[(i + 1) % activeSectors.length]!
    if (hasLowAdjacentSeparation(a.colorHex, b.colorHex)) {
      warnings.push({
        code: 'LOW_ADJACENT_SEPARATION',
        tab: 'sectors',
        severity: 'warning',
        message: `Соседние сектора «${a.shortLabel}» и «${b.shortLabel}» близки по оттенку — рекомендуем чередовать контрастные цвета.`,
      })
      break
    }
  }

  // INV-2.1: Total eligible weight must be > 0
  if (eligibleTotalWeight <= 0) {
    issues.push({
      code: 'NO_ELIGIBLE_SECTORS',
      tab: 'sectors',
      severity: 'blocker',
      message: 'На колесе нет ни одного доступного сектора с положительным весом и остатком.',
    })
  }

  // INV-6.2 & INV-6.3: Guaranteed prize requires >= 1 active unlimited sector
  if (payload.isGuaranteedPrize && unlimitedEligibleCount < 1) {
    issues.push({
      code: 'GUARANTEED_NEEDS_UNLIMITED',
      tab: 'sectors',
      severity: 'blocker',
      message:
        'Для режима «Гарантированный приз» нужен минимум 1 активный безлимитный сектор (∞) с весом ≥ 1.',
    })
  }

  // 5. Form mandatory phone check (FR-FRM-01)
  const phoneField = payload.form.fields.find((f) => f.key === 'phone')
  if (!phoneField || !phoneField.enabled || !phoneField.required) {
    issues.push({
      code: 'PHONE_FIELD_REQUIRED',
      tab: 'form',
      severity: 'blocker',
      message: 'Поле «Номер телефона» обязательно и не может быть отключено.',
    })
  }
  const visitField = payload.form.fields.find((field) => field.key === 'visit_type')
  if (visitField?.enabled) {
    const options = visitField.options ?? []
    if (
      options.length === 0 ||
      options.some((option) => !option.trim()) ||
      new Set(options).size !== options.length
    ) {
      issues.push({
        code: 'INVALID_VISIT_OPTIONS',
        tab: 'form',
        severity: 'blocker',
        message: `Добавьте уникальные варианты для поля «${visitField.label}».`,
      })
    }
  }

  // 6. Legal & Result URLs check (FR-FRM-03)
  if (
    !isSafeHttpUrl(payload.legal.pdnConsentUrl) ||
    !isSafeHttpUrl(payload.legal.privacyPolicyUrl) ||
    !isSafeHttpUrl(payload.legal.advertisingConsentUrl)
  ) {
    issues.push({
      code: 'MISSING_LEGAL_URLS',
      tab: 'form',
      severity: 'blocker',
      message:
        'Укажите корректные ссылки на согласие ПДн, политику конфиденциальности и рекламное согласие.',
    })
  }
  if (!payload.legal.medicalDisclaimerText.trim()) {
    issues.push({
      code: 'MISSING_MEDICAL_DISCLAIMER',
      tab: 'form',
      severity: 'blocker',
      message: 'Обязательный текст 38-ФЗ о противопоказаниях не может быть пустым.',
    })
  }
  if (payload.legal.rulesUrl && !isSafeHttpUrl(payload.legal.rulesUrl)) {
    issues.push({
      code: 'INVALID_RULES_URL',
      tab: 'form',
      severity: 'blocker',
      message: 'Укажите корректную ссылку на полные правила акции.',
    })
  }
  if (payload.result.sqnsBookingUrl && !isSafeHttpUrl(payload.result.sqnsBookingUrl)) {
    issues.push({
      code: 'INVALID_SQNS_URL',
      tab: 'result',
      severity: 'blocker',
      message: 'Ссылка онлайн-записи SQNS должна начинаться с https://.',
    })
  }

  return {
    ready: issues.length === 0,
    issues,
    warnings,
  }
}
