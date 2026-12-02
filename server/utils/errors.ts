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

export async function parseBodyOrThrow<T>(
  event: H3Event,
  schema: { parse: (input: unknown) => T }
): Promise<T> {
  const raw = await readBody(event)
  try {
    return schema.parse(raw)
  } catch (err) {
    if (err instanceof ZodError) {
      const first = err.issues[0]
      throwApiError(event, {
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: first?.message || 'Проверьте корректность заполненных данных.',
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
