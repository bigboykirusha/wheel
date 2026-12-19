import { test, type APIRequestContext } from '@playwright/test'

export const ADMIN = { email: 'admin@reme-clinic.ru', password: 'RemeAdmin!2026#' }
export const RECEPTION = { email: 'reception@reme-clinic.ru', password: 'RemeReception!2026#' }

/**
 * The sign-in limit (15 a minute per address) is production behaviour, and a full run across
 * three projects signs in more often than that. Wait out the server's cooldown instead of
 * weakening the limit for tests.
 */
export async function signIn(
  request: APIRequestContext,
  origin: string,
  account: { email: string; password: string } = ADMIN
) {
  for (let attempt = 0; ; attempt++) {
    const response = await request.post('/api/auth/sign-in/email', {
      timeout: 30_000,
      headers: { origin },
      data: account,
    })
    if (response.status() !== 429 || attempt === 2) return response
    const waitSec = Math.min(60, Number(response.headers()['x-retry-after']) || 10)
    test.info().setTimeout(test.info().timeout + waitSec * 1000 + 5_000)
    await new Promise((resolve) => setTimeout(resolve, waitSec * 1000 + 250))
  }
}
