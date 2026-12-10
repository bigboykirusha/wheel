import { describe, expect, it } from 'vitest'
import { mediumName, placementName } from '../../shared/constants/placements'

describe('source and channel labels for staff', () => {
  it('names share-dialog placements, common sources and untagged visits in words', () => {
    expect(placementName('qr_clinic')).toBe('QR на стойке')
    expect(placementName('yandex_direct')).toBe('Яндекс Директ')
    expect(placementName('direct')).toBe('Без метки')
    expect(placementName('Yandex_Direct')).toBe('Яндекс Директ')
    expect(mediumName('OFFLINE')).toBe('Офлайн')
  })

  it('keeps an unknown value as typed, including prototype keys', () => {
    expect(placementName('partner_blog')).toBe('partner_blog')
    expect(placementName('constructor')).toBe('constructor')
    expect(mediumName('toString')).toBe('toString')
    expect(mediumName('—')).toBe('—')
    expect(mediumName('offline')).toBe('Офлайн')
  })
})
