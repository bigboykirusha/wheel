import { serializeFormulaSafeCsv } from '../../../../shared/domain/export-safety'
import { formatMskDateYmd } from '../../../../shared/domain/msk'
import { getSqlite } from '../../../db/client'
import { writeAuditLog } from '../../../utils/audit'
import { queryLeads } from '../../../utils/leads-query'
import { requireStaff } from '../../../utils/staff-guard'

export default defineEventHandler(async (event) => {
  const { user, clientIp } = await requireStaff(event, { roles: ['admin_marketer'] })
  const q = getQuery(event)
  const sqlite = getSqlite()

  const result = queryLeads(sqlite, {
    search: typeof q.search === 'string' ? q.search : undefined,
    campaignId: typeof q.campaignId === 'string' ? q.campaignId : undefined,
    status: typeof q.status === 'string' ? q.status : undefined,
    followUpStatus: typeof q.followUpStatus === 'string' ? q.followUpStatus : undefined,
    onlyTelegramFailed: q.tgFailed === '1' || q.tgFailed === 'true',
    fromDate: typeof q.from === 'string' ? q.from : undefined,
    toDate: typeof q.to === 'string' ? q.to : undefined,
    page: 1,
    pageSize: 5000,
  })

  const headers = [
    'ID заявки',
    'Кампания',
    'Имя',
    'Телефон',
    'Email',
    'Мессенджер',
    'Подарок (номинал)',
    'Подарок (описание)',
    'Промокод',
    'Тип кода',
    'Статус сертификата',
    'Этап обработки',
    'Выдан (МСК)',
    'Действует до (МСК)',
    'Погашен (МСК)',
    'Кем погашен',
    'Источник (utm_source)',
    'Кампания (utm_campaign)',
    'Рекламное согласие',
    'Комментарий',
  ]

  const rows = result.items.map((item) => [
    item.opaqueId,
    item.campaignName,
    item.customerName,
    item.canonicalPhone || '—',
    item.email,
    item.messenger,
    item.prizeNominal,
    item.prizeTitle,
    item.code,
    item.codeMode,
    item.status,
    item.followUpStatus,
    item.issuedAtMsk,
    item.expiresAtMsk,
    item.redeemedAtMsk || '',
    item.redeemedBy || '',
    item.utmSource,
    item.utmCampaign,
    item.marketingConsent ? 'Да' : 'Нет',
    item.staffNote,
  ])

  const csv = serializeFormulaSafeCsv(headers, rows)

  writeAuditLog(sqlite, {
    category: 'ACCESS',
    action: 'EXPORT_CSV',
    actorUserId: user.id,
    actorRole: user.role,
    entityType: 'leads',
    entityId: 'export_csv',
    diff: { rowCount: rows.length, campaignId: q.campaignId ?? 'ALL' },
    ipAddress: clientIp,
  })

  const stamp = formatMskDateYmd(Date.now())
  setResponseHeader(event, 'Content-Type', 'text/csv; charset=utf-8')
  setResponseHeader(event, 'Content-Disposition', `attachment; filename="reme-leads-${stamp}.csv"`)
  return csv
})
