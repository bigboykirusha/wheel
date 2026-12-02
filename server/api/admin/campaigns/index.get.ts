import { getSqlite } from '../../../db/client'
import { listAdminCampaigns } from '../../../utils/campaign-service'
import { requireStaff } from '../../../utils/staff-guard'

export default defineEventHandler(async (event) => {
  await requireStaff(event, { roles: ['admin_marketer'] })
  const sqlite = getSqlite()
  return {
    campaigns: listAdminCampaigns(sqlite),
  }
})
