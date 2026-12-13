import type { CampaignEditorPayload } from '../schemas/campaign'
import type { PublicCampaignDTO } from '../schemas/public'
import { formatRuNumber, type CampaignSectorView } from '../constants/presets'
import { prizeRest } from './typography'

/** Preserve a custom subtitle and any continuation of that same line in the full offer. */
export function prizeSubtitle(
  prize: Pick<CampaignSectorView, 'shortLabel' | 'serviceLine' | 'fullTitle'>
) {
  const title = prizeRest(prize.shortLabel, prize.fullTitle.trim())
  const line = prizeRest(prize.shortLabel, prize.serviceLine.trim())
  if (!line) return title
  if (
    title.toLowerCase().startsWith(line.toLowerCase()) &&
    /^[\s:,(—]/.test(title.slice(line.length))
  )
    return title
  return line
}

export function prizeLimits(prize: Pick<CampaignSectorView, 'minCheckRub' | 'maxDiscountRub'>) {
  const limits: string[] = []
  if (prize.minCheckRub) limits.push(`При чеке от ${formatRuNumber(prize.minCheckRub)} ₽`)
  if (prize.maxDiscountRub) limits.push(`Скидка до ${formatRuNumber(prize.maxDiscountRub)} ₽`)
  return limits
}

/** One explicit allowlist for the real campaign and the staff preview. */
export function publicTerms(legal: CampaignEditorPayload['legal']): PublicCampaignDTO['legal'] {
  return {
    pdnConsentUrl: legal.pdnConsentUrl,
    rulesUrl: legal.rulesUrl || '',
    organizerLegalLine: legal.organizerLegalLine,
    minAge: legal.minAge,
    singleUse: legal.singleUse,
    nonStackable: legal.nonStackable,
    stackableWithLoyalty: legal.stackableWithLoyalty,
    patientEligibility: legal.patientEligibility,
    transferability: legal.transferability,
    rulesSummaryText: legal.rulesSummaryText || '',
  }
}
