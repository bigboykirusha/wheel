import { describe, expect, it } from 'vitest'
import { formatRuPercent } from '../../shared/constants/presets'
import { typo } from '../../shared/domain/typography'

const NBSP = ' '

describe('typo', () => {
  it('returns an empty string for empty input', () => {
    expect(typo('')).toBe('')
    expect(typo(null)).toBe('')
    expect(typo(undefined)).toBe('')
  })

  it('keeps thousands groups and units together', () => {
    expect(typo('до 6 000 ₽')).toBe(`до${NBSP}6${NBSP}000${NBSP}₽`)
    expect(typo('Скидка 10 %')).toBe(`Скидка 10${NBSP}%`)
    expect(typo('45 минут')).toBe('45 минут')
  })

  it('binds short words forward, including two in a row', () => {
    expect(typo('и в клинике')).toBe(`и${NBSP}в${NBSP}клинике`)
    expect(typo('Запишитесь на консультацию')).toBe(`Запишитесь на${NBSP}консультацию`)
  })

  it('keeps a day with its month and a time with its zone', () => {
    expect(typo('до 31 декабря 2026')).toBe(`до${NBSP}31${NBSP}декабря 2026`)
    expect(typo('23:59 МСК')).toBe(`23:59${NBSP}МСК`)
  })

  it('never breaks the clinic name and keeps a dash on the previous line', () => {
    expect(typo('Re’Me Clinic')).toBe(`Re’Me${NBSP}Clinic`)
    expect(typo('Подарок — сертификат')).toBe(`Подарок${NBSP}— сертификат`)
  })

  it('does not touch words that only start like a short word', () => {
    expect(typo('Вагон')).toBe('Вагон')
    expect(typo('Иван')).toBe('Иван')
  })
})

describe('formatRuPercent', () => {
  it('uses a decimal comma, one decimal at most and a non-breaking space', () => {
    expect(formatRuPercent(57.7)).toBe(`57,7${NBSP}%`)
    expect(formatRuPercent(66.666)).toBe(`66,7${NBSP}%`)
    expect(formatRuPercent(100)).toBe(`100${NBSP}%`)
    expect(formatRuPercent('3.3')).toBe(`3,3${NBSP}%`)
  })

  it('shows a dash for values that are not numbers', () => {
    expect(formatRuPercent(Number.NaN)).toBe('—')
    expect(formatRuPercent('abc')).toBe('—')
  })
})

describe('typo: law numbers and phones', () => {
  it('binds «152-ФЗ» with a non-breaking hyphen', () => {
    expect(typo('(152-ФЗ)')).toBe('(152‑ФЗ)')
  })

  it('keeps a Russian phone on one line', () => {
    expect(typo('+7 (915) 600-94-86')).toBe(`+7${NBSP}(915)${NBSP}600‑94‑86`)
  })
})

describe('typo: Latin-Russian compounds', () => {
  it('keeps «RF-лифтинг» on one line', () => {
    expect(typo('RF-лифтинг')).toBe('RF‑лифтинг')
  })
})
