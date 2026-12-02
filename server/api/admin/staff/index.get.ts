import { formatMskDateTimeRu } from '../../../../shared/domain/msk'
import { getSqlite } from '../../../db/client'
import { requireStaff } from '../../../utils/staff-guard'

export default defineEventHandler(async (event) => {
  await requireStaff(event, { roles: ['admin_marketer'] })

  const rows = getSqlite()
    .prepare(
      `SELECT u.id, u.name, u.email, u.role, u.is_active, u.two_factor_enabled, u.created_at,
              (SELECT MAX(s.updated_at) FROM session s WHERE s.user_id = u.id) AS last_session_ms
       FROM user u
       ORDER BY u.created_at ASC`
    )
    .all() as Array<{
    id: string
    name: string
    email: string
    role: 'admin_marketer' | 'reception'
    is_active: number
    two_factor_enabled: number
    created_at: number
    last_session_ms: number | null
  }>

  return {
    staff: rows.map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      role: r.role,
      isActive: Boolean(r.is_active),
      twoFactorEnabled: Boolean(r.two_factor_enabled),
      lastLoginMsk: r.last_session_ms ? formatMskDateTimeRu(r.last_session_ms) : 'Не входил',
    })),
  }
})
