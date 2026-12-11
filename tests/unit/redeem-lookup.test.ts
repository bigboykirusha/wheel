import { describe, expect, it } from 'vitest'
import { parseRedeemQuery } from '../../shared/domain/redeem-lookup'

describe('parseRedeemQuery', () => {
  it('reads a code dictated with spaces, in lower case or without the hyphen', () => {
    expect(parseRedeemQuery('REME 7ZJ72EST').code).toBe('REME-7ZJ72EST')
    expect(parseRedeemQuery(' reme-7zj72est ').code).toBe('REME-7ZJ72EST')
    expect(parseRedeemQuery('reme7zj72est').code).toBe('REME-7ZJ72EST')
    expect(parseRedeemQuery('7ZJ7 2EST').codeCore).toBe('7ZJ72EST')
  })

  it('refuses short or generic partial queries, so reception cannot list the base', () => {
    for (const q of ['E', 'R', '-', 'REME', 'REME-', 'REME-7Z', '12', '900']) {
      const parsed = parseRedeemQuery(q)
      expect(parsed.codeCore, q).toBe('')
      expect(parsed.phoneSuffix, q).toBe('')
    }
  })

  it('keeps the last digits of a phone, and the last ten of a full number', () => {
    expect(parseRedeemQuery('4567').phoneSuffix).toBe('4567')
    expect(parseRedeemQuery('8 (900) 000-31-05').phoneSuffix).toBe('9000003105')
    expect(parseRedeemQuery('+7 900 000-31-05').phoneSuffix).toBe('9000003105')
  })
})
