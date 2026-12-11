import type { EntitlementEffectiveStatus } from '~~/shared/constants/domain'

/** One certificate as `/api/admin/redeem/lookup` returns it. */
export interface RedeemLookupItem {
  entitlementId: string
  leadOpaqueId: string
  campaignId: string
  campaignName: string
  campaignSlug: string
  customerName: string
  canonicalPhone: string
  phoneFormatted: string
  prizeNominal: string
  prizeTitle: string
  eligibleServices: string
  minCheckRub: number | null
  minAge: number
  singleUse: boolean
  nonStackable: boolean
  transferability: string
  code: string
  codeMode: 'AUTO_GENERATED' | 'STATIC'
  status: EntitlementEffectiveStatus
  expiresAtMs: number
  expiresAtMsk: string
  originalExpiresAtMsk: string
  redeemedAtMsk: string | null
  redeemedBy: string | null
  redemptionNote: string | null
  voidReason: string | null
  staffNote: string
}

export interface RedeemLookupResponse {
  query: string
  testCodeRejected: boolean
  requirePhoneForStaticCode: boolean
  matches: RedeemLookupItem[]
}

/**
 * The card leads with the nominal; the title follows. «Сертификат 3 000 ₽ на …» drops the words up
 * to the nominal; any other title («Скидка 10% …», «45 минут авторского массажа …») is kept whole.
 */
export function prizeRest(nominal: string, title: string) {
  if (!title) return ''
  const at = title.indexOf(nominal)
  const before = title.slice(0, Math.max(0, at)).trim()
  const after = title.slice(at + nominal.length)
  if (at < 0 || !/^(сертификат)?$/i.test(before) || (after && !/^\s/.test(after))) return title
  return after.trim()
}
