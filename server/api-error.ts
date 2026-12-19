import { getRequestId, isSqliteBusy, SERVICE_BUSY, type ApiErrorOptions } from './utils/errors'
import { logger } from './utils/logger'

export default defineNitroErrorHandler((err, event) => {
  if (!event.path.startsWith('/api/')) return
  const requestId = getRequestId(event)
  const known: ApiErrorOptions | undefined =
    event.context.apiError ?? (isSqliteBusy(err) ? SERVICE_BUSY : undefined)
  const status = known?.statusCode ?? (err.statusCode || 500)
  const issue = known ?? {
    code: status === 404 ? 'NOT_FOUND' : 'REQUEST_FAILED',
    message: status === 404 ? 'Ресурс не найден.' : 'Не удалось выполнить запрос. Повторите позже.',
  }
  if (status >= 500)
    logger.error({ requestId, status, errorCode: issue.code }, 'API request failed')
  setResponseStatus(event, status)
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  return send(
    event,
    JSON.stringify({
      error: {
        code: issue.code,
        message: issue.message,
        details: known?.details,
        requestId,
      },
    }),
    'application/json; charset=utf-8'
  )
})
