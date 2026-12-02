import { getEffectiveEntitlementStatus } from '../../../../shared/domain/entitlement-state'
import { formatPhoneDisplay, normalizePhoneToE164 } from '../../../../shared/domain/phone'
import { dsarPhoneLookupSchema } from '../../../../shared/schemas/admin'
import { getSqlite } from '../../../db/client'
import type { DbEntitlementRow } from '../../../utils/campaign-mapper'
import { parseBodyOrThrow, throwApiError } from '../../../utils/errors'
import { requireStaff } from '../../../utils/staff-guard'

export default defineEventHandler(async (event) => {
  await requireStaff(event, { roles: ['admin_marketer'] })
  const body = await parseBodyOrThrow(event, dsarPhoneLookupSchema)
  const canonicalPhone = normalizePhoneToE164(body.phone)
  if (!canonicalPhone) {
    throwApiError(event, {
      statusCode: 400,
      code: 'INVALID_PHONE',
      message: 'Введите корректный полный номер телефона пациента.',
    })
  }

  const nowMs = Date.now()
  const rows = getSqlite()
    .prepare(
      `SELECT l.id, l.opaque_id, l.display_name, c.name AS campaign_name,
              e.code, e.status, e.expires_at_ms
       FROM leads l
       JOIN campaigns c ON c.id = l.campaign_id
       JOIN entitlements e ON e.lead_id = l.id
       WHERE l.canonical_phone = ? AND l.erased_at_ms IS NULL
       ORDER BY l.created_at_ms DESC`
    )
    .all(canonicalPhone) as Array<{
    id: string
    opaque_id: string
    display_name: string | null
    campaign_name: string
    code: string
    status: DbEntitlementRow['status']
    expires_at_ms: number
  }>

  const matches = rows.map((r) => ({
    leadId: r.id,
    opaqueId: r.opaque_id,
    customerName: r.display_name || 'Без имени',
    campaignName: r.campaign_name,
    code: r.code,
    status: getEffectiveEntitlementStatus(r.status, r.expires_at_ms, nowMs),
  }))

  return {
    canonicalPhone,
    phoneFormatted: formatPhoneDisplay(canonicalPhone),
    matches,
    activeEntitlementCount: matches.filter((m) => m.status === 'ISSUED').length,
  }
})
