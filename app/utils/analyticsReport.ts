import type { AnalyticsResponse, JourneyCohort } from '~~/shared/domain/analytics'
import { formatMskDateRu, formatMskDateTimeRu } from '~~/shared/domain/msk'
import { formatRuNumber, formatRuPercent } from '~~/shared/constants/presets'

export function participationSteps(stats: AnalyticsResponse['kpis']) {
  return [
    { label: 'Уникальные входы', count: stats.views },
    { label: 'Крутили колесо', count: stats.wheelSpins },
    { label: 'Получили сертификат', count: stats.cohortIssued },
    { label: 'Перешли к записи', count: stats.sqnsClicks },
    { label: 'Записались', count: stats.bookings },
    { label: 'Пришли в клинику', count: stats.visits },
    { label: 'Погасили сертификат', count: stats.cohortRedeemed },
  ]
}

export function modeName(mode: JourneyCohort['mode']) {
  return mode === 'form_first' ? 'Сначала телефон' : 'Сначала колесо'
}

export const modeMeasures = [
  { label: 'Получили подарок', count: 'issued', base: 'entries' },
  { label: 'Второй прокрут', count: 'respins', base: 'spins' },
  { label: 'Визит за 30 дней', count: 'visits30', base: 'mature' },
] as const

export function share(count: number, base: number) {
  return base ? formatRuPercent((count * 100) / base) : '—'
}

export function reportPeriod({ fromMs, toMs, asOfMs }: AnalyticsResponse['window']) {
  const to = toMs ?? asOfMs
  if (fromMs === null) return toMs === null ? 'Всё время' : 'По ' + formatMskDateRu(to)
  const start = formatMskDateRu(fromMs)
  const end = formatMskDateRu(to)
  return start === end || fromMs > to ? start : start + ' – ' + end
}

// Build from the same counts as the on-screen comparison. Never include people,
// prize codes, search terms or free-form attribution in a message for the team.
export function teamReport(data: AnalyticsResponse, scope: string) {
  const rows = ['Re’Me Clinic · ' + scope, reportPeriod(data.window) + ' · МСК']
  if (data.kpis.views) {
    rows.push('', 'По входам за период')
    for (const step of participationSteps(data.kpis)) {
      rows.push(step.label + ' — ' + formatRuNumber(step.count))
    }
  }
  if (data.untrackedEntries)
    rows.push('Открытия вне расчёта — ' + formatRuNumber(data.untrackedEntries))
  for (const c of data.cohorts) {
    rows.push('', modeName(c.mode))
    for (const m of modeMeasures) {
      if (c[m.base])
        rows.push(
          m.label +
            ' — ' +
            share(c[m.count], c[m.base]) +
            ' (' +
            formatRuNumber(c[m.count]) +
            ' из ' +
            formatRuNumber(c[m.base]) +
            ')'
        )
    }
    if (!c.mature) rows.push('Для оценки визитов ещё не прошло 30 дней.')
  }
  rows.push(
    '',
    'Выдано за период — ' +
      formatRuNumber(data.kpis.issued) +
      ', из них погашено — ' +
      formatRuNumber(data.kpis.redeemed),
    'Данные на ' + formatMskDateTimeRu(data.window.asOfMs)
  )
  return rows.join('\n')
}
