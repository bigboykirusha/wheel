import { randomUUID } from 'node:crypto'
import type { H3Event } from 'h3'
import { ZodError } from 'zod'

export interface ApiErrorOptions {
  statusCode: number
  code: string
  message: string
  details?: unknown
}

export function getRequestId(event: H3Event): string {
  const existing = event.context.requestId
  if (typeof existing === 'string' && existing) return existing
  const id = randomUUID()
  event.context.requestId = id
  return id
}

/**
 * Throws a uniform Nitro HTTP error with shape `{ error: { code, message, details?, requestId } }`.
 * Never leaks stack traces or raw SQL errors.
 */
export function throwApiError(event: H3Event, opts: ApiErrorOptions): never {
  const requestId = getRequestId(event)
  throw createError({
    statusCode: opts.statusCode,
    statusMessage: opts.code,
    message: opts.message,
    data: {
      error: {
        code: opts.code,
        message: opts.message,
        ...(opts.details !== undefined ? { details: opts.details } : {}),
        requestId,
      },
    },
  })
}

const RAW_ZOD_ENGLISH_RE =
  /^(Too small|Too big|Invalid input|Invalid string|Invalid format|Invalid option)/i

export function formatZodErrorRu(err: ZodError): string {
  const first = err.issues[0]
  if (!first) return 'Проверьте корректность заполненных данных.'

  const prefix =
    first.path[0] === 'sectors' && typeof first.path[1] === 'number'
      ? `Приз №${first.path[1] + 1}: `
      : ''

  if (first.message && !RAW_ZOD_ENGLISH_RE.test(first.message)) {
    return `${prefix}${first.message}`
  }

  const field = String(first.path[first.path.length - 1] ?? '')
  const fieldNames: Record<string, string> = {
    name: 'название акции',
    slug: 'короткий адрес страницы',
    shortLabel: 'короткую надпись сектора',
    fullTitle: 'полное название подарка',
    prizeValue: 'размер скидки или название подарка',
    headline: 'заголовок страницы',
    ctaLabel: 'текст кнопки запуска колеса',
    resultHeadline: 'заголовок сертификата',
    label: 'название поля формы',
    codePrefix: 'префикс промокода',
    pdnConsentUrl: 'ссылку на согласие ПДн',
    privacyPolicyUrl: 'ссылку на политику конфиденциальности',
    advertisingConsentUrl: 'ссылку на рекламное согласие',
    rulesUrl: 'ссылку на правила акции',
  }
  const humanField = fieldNames[field]
  if (first.code === 'too_small') {
    return humanField
      ? `${prefix}Заполните поле «${humanField}».`
      : `${prefix}Заполните обязательное поле.`
  }
  if (first.code === 'too_big') {
    return humanField
      ? `${prefix}Сократите текст в поле «${humanField}».`
      : `${prefix}Превышена допустимая длина значения.`
  }
  return humanField
    ? `${prefix}Проверьте поле «${humanField}».`
    : 'Проверьте корректность заполненных данных.'
}

export async function parseBodyOrThrow<T>(
  event: H3Event,
  schema: { parse: (input: unknown) => T }
): Promise<T> {
  const raw = await readBody(event)
  try {
    return schema.parse(raw)
  } catch (err) {
    if (err instanceof ZodError) {
      throwApiError(event, {
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: formatZodErrorRu(err),
        details: err.issues.map((i) => ({
          path: i.path.join('.'),
          message: i.message,
        })),
      })
    }
    throwApiError(event, {
      statusCode: 400,
      code: 'INVALID_BODY',
      message: 'Некорректный формат запроса.',
    })
  }
}
