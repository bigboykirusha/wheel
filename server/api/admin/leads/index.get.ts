import { getSqlite } from '../../../db/client'
import { queryLeads } from '../../../utils/leads-query'
import { requireStaff } from '../../../utils/staff-guard'

export default defineEventHandler(async (event) => {
  await requireStaff(event, { roles: ['admin_marketer'] })
  const q = getQuery(event)

  return queryLeads(getSqlite(), {
    search: typeof q.search === 'string' ? q.search : undefined,
    campaignId: typeof q.campaignId === 'string' ? q.campaignId : undefined,
    status: typeof q.status === 'string' ? q.status : undefined,
    followUpStatus: typeof q.followUpStatus === 'string' ? q.followUpStatus : undefined,
    onlyTelegramFailed: q.tgFailed === '1' || q.tgFailed === 'true',
    fromDate: typeof q.from === 'string' ? q.from : undefined,
    toDate: typeof q.to === 'string' ? q.to : undefined,
    page: q.page ? Number(q.page) : 1,
    pageSize: q.pageSize ? Number(q.pageSize) : 20,
  })
})
