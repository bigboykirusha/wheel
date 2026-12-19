import type { FollowUpStatus } from '../constants/domain'
import type { FollowUpOutcome } from '../schemas/admin'
import { formatMskDateYmd, mskDateEndInclusiveMs, mskDateStartMs } from './msk'

/** Certificates that burn within this many days go to reception's reminder queue. */
export const EXPIRING_WINDOW_DAYS = 7

/** Leads that are already booked, converted or declined leave the queue. */
export const FOLLOW_UP_CLOSED_STATUSES: readonly FollowUpStatus[] = ['BOOKED', 'WON', 'LOST']

/** One name per stage of work with a lead, in the list, its filter and the lead card. */
export const FOLLOW_UP_STATUS_LABELS: Record<FollowUpStatus, string> = {
  NEW: 'Новая',
  CONTACTED: 'Связались',
  BOOKED: 'Записан на приём',
  WON: 'Визит состоялся',
  LOST: 'Отказ',
}

export const FOLLOW_UP_OUTCOME_LABELS: Record<FollowUpOutcome, string> = {
  NO_ANSWER: 'Не дозвонились',
  CONTACTED: 'Поговорили, думает',
  BOOKED: 'Записан',
  LOST: 'Отказ',
}

/** A missed call keeps the lead where it is; every other outcome moves it. */
export function followUpStatusAfter(
  outcome: FollowUpOutcome,
  current: FollowUpStatus
): FollowUpStatus {
  return outcome === 'NO_ANSWER' ? current : outcome
}

const NOTE_LIMIT = 1000
const DAY_MS = 86_400_000

/** Calendar days from today to the expiry day, both in Moscow time: 0 = burns today. */
export function mskDaysUntil(expiresAtMs: number, nowMs: number): number {
  const day = (ms: number) => Math.floor(mskDateStartMs(formatMskDateYmd(ms)) / DAY_MS)
  return Math.max(0, Math.round(day(expiresAtMs) - day(nowMs)))
}

/** End of the last Moscow calendar day the queue covers (today + the window, inclusive). */
export function expiringWindowEndMs(nowMs: number, days: number = EXPIRING_WINDOW_DAYS): number {
  return mskDateEndInclusiveMs(formatMskDateYmd(nowMs + days * DAY_MS))
}

/**
 * Puts one dated line on top of the clinic's note, newest first, so the history of calls stays in
 * the existing note field. Past the 1000 limit the oldest characters give way, never the whole note.
 */
export function appendFollowUpNote(
  previous: string | null,
  line: string,
  limit: number = NOTE_LIMIT
): string {
  const note = previous ? `${line}\n${previous}` : line
  return note.length > limit ? note.slice(0, limit).trimEnd() : note
}
