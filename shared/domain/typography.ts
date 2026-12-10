/**
 * Russian display typography: binds short words to the next word, numbers to their units and
 * the clinic name to itself, so a line never ends on «в», «к» or a lone «МСК».
 *
 * Display only. Never apply it to strings that are compared, parsed or measured (sector labels
 * used for wheel fitting or spin matching, view models, payloads, codes).
 */

const NBSP = ' '

/** Prepositions, conjunctions and particles that must not end a line. */
const SHORT_WORDS = [
  'а',
  'в',
  'во',
  'и',
  'к',
  'ко',
  'о',
  'об',
  'обо',
  'с',
  'со',
  'у',
  'я',
  'на',
  'по',
  'за',
  'до',
  'из',
  'от',
  'не',
  'ни',
  'но',
  'да',
  'же',
  'ли',
  'бы',
  'для',
  'при',
  'без',
  'под',
  'над',
  'про',
  'это',
  'или',
  'как',
  'что',
  'вы',
  'мы',
]

const SHORT_WORD_PATTERN = new RegExp(`(^|[\\s(«„"])(${SHORT_WORDS.join('|')}) (?=\\S)`, 'giu')

const UNITS = '₽|%|МСК|мин|ч|дн(?:я|ей|ь)?|день|дня|дней|лет|года?|раз'

export function typo(text: string | null | undefined): string {
  if (!text) return ''
  let out = text
  // Thousands groups: «6 000» never splits.
  out = out.replace(/(\d) (?=\d{3}(?!\d))/g, `$1${NBSP}`)
  // A number keeps its unit and «№» keeps its number.
  out = out.replace(new RegExp(`(\\d) (?=(?:${UNITS})(?![\\p{L}]))`, 'gu'), `$1${NBSP}`)
  out = out.replace(/№ (?=\d)/g, `№${NBSP}`)
  // A time keeps its zone; a date keeps its day and month.
  out = out.replace(/(\d{1,2}:\d{2}) (?=МСК)/g, `$1${NBSP}`)
  out = out.replace(
    /(\d{1,2}) (?=(?:января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)(?!\p{L}))/gu,
    `$1${NBSP}`
  )
  // A law number («152-ФЗ») and a Russian phone never break.
  out = out.replace(/(\d)-(ФЗ)(?!\p{L})/gu, '$1\u2011$2')
  // A Latin prefix and its Russian word («RF-лифтинг», «PRP-терапия») stay one word.
  out = out.replace(/(\b[A-Za-z0-9]{1,6})-(?=[а-яё])/giu, '$1\u2011')
  out = out.replace(/\+7 \(\d{3}\) \d{3}-\d{2}-\d{2}/g, (phone) =>
    phone.replaceAll(' ', NBSP).replaceAll('-', '\u2011')
  )
  // «включительно» never hangs alone after a date.
  out = out.replace(/(\d{4}) (?=включительно)/g, `$1${NBSP}`)
  // The clinic name never breaks.
  out = out.replace(/Re[’']Me Clinic/g, (match) => match.replace(' ', NBSP))
  // A dash stays at the end of its line, never at the start of the next.
  out = out.replace(/ (—|–) /g, `${NBSP}$1 `)
  // Short words bind forward. Run twice so «и в клинике» binds both words.
  out = out.replace(SHORT_WORD_PATTERN, `$1$2${NBSP}`)
  out = out.replace(SHORT_WORD_PATTERN, `$1$2${NBSP}`)
  return out
}
