import type { SqliteClient } from '../db/client'
import { queryLeads } from './leads-query'
export function exportLeads(sqlite: SqliteClient, q: Parameters<typeof queryLeads>[1]) {
  const filters = { ...q, page: 1, pageSize: 500 }
  const items = sqlite.transaction(() => {
    const first = queryLeads(sqlite, filters)
    for (let page = 2; page <= first.totalPages; page++)
      first.items.push(...queryLeads(sqlite, { ...filters, page }).items)
    return first.items
  })()

  const headers = [
    'ID заявки',
    'Акция',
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
    'Согласие на звонок о подарке',
    'Комментарий',
    'Категория',
    'Оценка, ₽',
    'Свыше 4 000 ₽',
  ]

  const rows = items.map((item) => [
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
    item.benefitKind === 'GIFT'
      ? 'Подарок'
      : item.benefitKind === 'PROMO_PRIZE'
        ? 'Рекламный приз'
        : 'Скидка',
    item.valuationRub === null ? '' : String(item.valuationRub),
    item.benefitKind === 'DISCOUNT'
      ? ''
      : item.valuationRub === null
        ? 'Нет оценки'
        : item.valuationRub > 4000
          ? 'Да'
          : 'Нет',
  ])

  return { headers, rows }
}
