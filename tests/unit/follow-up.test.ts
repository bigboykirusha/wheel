import { describe, expect, it } from 'vitest'
import {
  appendFollowUpNote,
  expiringWindowEndMs,
  followUpStatusAfter,
  mskDaysUntil,
} from '../../shared/domain/follow-up'
import { mskDateEndInclusiveMs } from '../../shared/domain/msk'

describe('reminder call outcomes', () => {
  it('moves the lead for every outcome but a missed call', () => {
    expect(followUpStatusAfter('NO_ANSWER', 'CONTACTED')).toBe('CONTACTED')
    expect(followUpStatusAfter('BOOKED', 'NEW')).toBe('BOOKED')
    expect(followUpStatusAfter('LOST', 'NEW')).toBe('LOST')
  })

  it('puts the newest line on top and trims only the oldest characters past the limit', () => {
    expect(appendFollowUpNote(null, 'a')).toBe('a')
    expect(appendFollowUpNote('b\nc', 'a')).toBe('a\nb\nc')
    // A long marketer note loses its tail, never the whole text
    const long = 'x'.repeat(980)
    const next = appendFollowUpNote(long, '11.12 · Не дозвонились')
    expect(next.length).toBeLessThanOrEqual(1000)
    expect(next.startsWith('11.12 · Не дозвонились\nxxx')).toBe(true)
  })

  it('counts days and the window by the Moscow calendar', () => {
    const expiry = mskDateEndInclusiveMs('2026-12-11')
    // 10:00 MSK on the expiry day, the evening before, and just after midnight
    expect(mskDaysUntil(expiry, Date.parse('2026-12-11T07:00:00Z'))).toBe(0)
    expect(mskDaysUntil(expiry, Date.parse('2026-12-10T20:00:00Z'))).toBe(1)
    expect(mskDaysUntil(expiry, Date.parse('2026-12-10T21:30:00Z'))).toBe(0)
    // The window ends at 23:59:59.999 MSK of the seventh day from today
    expect(expiringWindowEndMs(Date.parse('2026-12-11T07:00:00Z'))).toBe(
      mskDateEndInclusiveMs('2026-12-18')
    )
  })
})
