import { z } from 'zod'
import { parseBodyOrThrow } from '../../../utils/errors'
import { getSqlite } from '../../../db/client'
import { lookupCertificates } from '../../../utils/redeem-lookup'
import { requireStaff } from '../../../utils/staff-guard'

export default defineEventHandler(async (event) => {
  await requireStaff(event, { roles: ['admin_marketer', 'reception'] })
  const query = await parseBodyOrThrow(
    event,
    z.object({
      q: z.string().trim().max(100),
      phone: z.string().trim().max(32).default(''),
      candidateId: z.string().trim().min(1).max(100).optional(),
    })
  )

  return lookupCertificates(getSqlite(), query)
})
