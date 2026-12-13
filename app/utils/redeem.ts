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
  maxDiscountRub: number | null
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
  candidates?: Array<
    Pick<
      RedeemLookupItem,
      'entitlementId' | 'campaignName' | 'prizeNominal' | 'expiresAtMsk' | 'status'
    > & { phoneSuffix: string; codeSuffix: string }
  >
  matches: RedeemLookupItem[]
}
