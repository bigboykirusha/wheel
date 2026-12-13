import { normalizePhoneToE164 } from '../../../../shared/domain/phone'
import { dsarEraseByPhoneSchema } from '../../../../shared/schemas/admin'
import { getSqlite } from '../../../db/client'
import { eraseLeadsPiiAtomic } from '../../../utils/entitlement-service'
import { parseBodyOrThrow, throwApiError } from '../../../utils/errors'
import { requireStaff } from '../../../utils/staff-guard'

export default defineEventHandler(async (event) => {
  const { user, clientIp } = await requireStaff(event, { roles: ['admin_marketer'] })
  const body = await parseBodyOrThrow(event, dsarEraseByPhoneSchema)
  const canonicalPhone = normalizePhoneToE164(body.phone)
  if (!canonicalPhone) {
    throwApiError(event, {
      statusCode: 400,
      code: 'INVALID_PHONE',
      message: 'Введите корректный полный номер телефона пациента.',
    })
  }

  const sqlite = getSqlite()
  const result = sqlite
    .transaction(() => {
      const leadIds = sqlite
        .prepare('SELECT id FROM leads WHERE canonical_phone = ? AND erased_at_ms IS NULL')
        .pluck()
        .all(canonicalPhone) as string[]
      return eraseLeadsPiiAtomic(sqlite, {
        leadIds,
        actorUserId: user.id,
        actorRole: user.role,
        clientIp,
      })
    })
    .immediate()

  return { ok: true, ...result }
})
