import { formatMskDateTimeRu } from '../../../shared/domain/msk'
import { getSqlite } from '../../db/client'
import { safeJsonParse } from '../../utils/campaign-mapper'
import { requireStaff } from '../../utils/staff-guard'

export default defineEventHandler(async (event) => {
  await requireStaff(event, { roles: ['admin_marketer'] })
  const q = getQuery(event)
  const category = typeof q.category === 'string' && q.category !== 'ALL' ? q.category : null
  const search = typeof q.search === 'string' ? q.search.trim() : ''
  const limit = Math.min(200, Math.max(10, Number(q.limit) || 80))

  const where = ['1 = 1']
  const params: unknown[] = []

  if (category && ['CONFIG', 'ENTITLEMENT', 'ACCESS', 'AUTH'].includes(category)) {
    where.push('a.category = ?')
    params.push(category)
  }
  if (search) {
    const lowerLike = `%${search.toLocaleLowerCase('ru-RU')}%`
    where.push(
      "(ulower(a.action) LIKE ? OR ulower(a.entity_id) LIKE ? OR ulower(COALESCE(a.reason, '')) LIKE ? OR ulower(COALESCE(u.name, '')) LIKE ?)"
    )
    params.push(lowerLike, lowerLike, lowerLike, lowerLike)
  }

  const rows = getSqlite()
    .prepare(
      `SELECT a.id, a.category, a.action, a.actor_user_id, a.actor_role, a.entity_type, a.entity_id,
              a.reason, a.diff_json, a.ip_address, a.created_at_ms, u.name AS actor_name
       FROM audit_logs a
       LEFT JOIN user u ON u.id = a.actor_user_id
       WHERE ${where.join(' AND ')}
       ORDER BY a.id DESC
       LIMIT ?`
    )
    .all(...params, limit) as Array<{
    id: number
    category: 'CONFIG' | 'ENTITLEMENT' | 'ACCESS' | 'AUTH'
    action: string
    actor_user_id: string | null
    actor_role: string | null
    entity_type: string
    entity_id: string
    reason: string | null
    diff_json: string | null
    ip_address: string | null
    created_at_ms: number
    actor_name: string | null
  }>

  return {
    entries: rows.map((r) => ({
      id: r.id,
      category: r.category,
      action: r.action,
      actorName: r.actor_name || 'Система',
      actorRole: r.actor_role || 'system',
      entityType: r.entity_type,
      entityId: r.entity_id,
      reason: r.reason || '',
      diff: safeJsonParse(r.diff_json, null),
      timestampMsk: formatMskDateTimeRu(r.created_at_ms),
    })),
  }
})
