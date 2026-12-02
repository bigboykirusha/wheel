import writeXlsxFile from 'write-excel-file/node'
import { neutralizeSpreadsheetFormula } from '../../../../shared/domain/export-safety'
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

  const cell = (v: unknown, bold = false) => ({
    value: neutralizeSpreadsheetFormula(v),
    type: String,
    ...(bold ? { fontWeight: 'bold' as const } : {}),
  })

  const data = [
    headers.map((h) => cell(h, true)),
    ...result.items.map((item) => [
      cell(item.opaqueId),
      cell(item.campaignName),
      cell(item.customerName),
      cell(item.canonicalPhone || '—'),
      cell(item.email),
      cell(item.messenger),
      cell(item.prizeNominal),
      cell(item.prizeTitle),
      cell(item.code),
      cell(item.codeMode),
      cell(item.status),
      cell(item.followUpStatus),
      cell(item.issuedAtMsk),
      cell(item.expiresAtMsk),
      cell(item.redeemedAtMsk || ''),
      cell(item.redeemedBy || ''),
      cell(item.utmSource),
      cell(item.utmCampaign),
      cell(item.marketingConsent ? 'Да' : 'Нет'),
      cell(item.staffNote),
    ]),
  ]

  const buffer = await writeXlsxFile(data).toBuffer()

  writeAuditLog(sqlite, {
    category: 'ACCESS',
    action: 'EXPORT_XLSX',
    actorUserId: user.id,
    actorRole: user.role,
    entityType: 'leads',
    entityId: 'export_xlsx',
    diff: { rowCount: result.items.length, campaignId: q.campaignId ?? 'ALL' },
    ipAddress: clientIp,
  })

  const stamp = formatMskDateYmd(Date.now())
  setResponseHeader(
    event,
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  )
  setResponseHeader(event, 'Content-Disposition', `attachment; filename="reme-leads-${stamp}.xlsx"`)
  return buffer
})
