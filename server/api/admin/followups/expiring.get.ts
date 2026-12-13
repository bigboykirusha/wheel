import { EXPIRING_WINDOW_DAYS } from '../../../../shared/domain/follow-up'
import { getSqlite } from '../../../db/client'
import { writeAuditLog } from '../../../utils/audit'
import { countExpiringFollowUps, listExpiringFollowUps } from '../../../utils/follow-up-queue'
import { requireStaff } from '../../../utils/staff-guard'

export default defineEventHandler(async (event) => {
  const { user, clientIp } = await requireStaff(event, { roles: ['admin_marketer', 'reception'] })
  const sqlite = getSqlite()

  // The badge on the redeem screen needs only the size of the queue: no personal data, no audit.
  if (getQuery(event).summary === '1') {
    const counts = countExpiringFollowUps(sqlite)
    return {
      windowDays: EXPIRING_WINDOW_DAYS,
      count: counts.callable,
      withoutConsent: counts.withoutConsent,
      items: [],
    }
  }

  const { items, withoutConsent } = listExpiringFollowUps(sqlite)
  // Opening the queue shows names and masked numbers: one access entry per view, no PII in it.
  writeAuditLog(sqlite, {
    category: 'ACCESS',
    action: 'FOLLOWUP_QUEUE_VIEW',
    actorUserId: user.id,
    actorRole: user.role,
    entityType: 'followup_queue',
    entityId: 'expiring',
    diff: { shown: items.length, withoutConsent },
    ipAddress: clientIp,
  })

  return { windowDays: EXPIRING_WINDOW_DAYS, count: items.length, withoutConsent, items }
})
