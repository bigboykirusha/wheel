import { parseBodyOrThrow } from '../../../utils/errors'
import { getSqlite } from '../../../db/client'
import { leadFilters, queryLeads } from '../../../utils/leads-query'
import { requireStaff } from '../../../utils/staff-guard'

export default defineEventHandler(async (event) => {
  await requireStaff(event, { roles: ['admin_marketer'] })
  const q = await parseBodyOrThrow(event, leadFilters)

  return queryLeads(getSqlite(), q)
})
