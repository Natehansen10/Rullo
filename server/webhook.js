/**
 * The subscription that makes Strava tell Rullo when a rider removes it.
 * Strava allows one per application. It is checked, and made if missing, each
 * time a rider connects, so there is nothing to set up by hand. Server only.
 */
import { createHmac } from 'node:crypto'
import { readJson, strava } from './strava.js'

const PATH = '/api/v3/push_subscriptions'
/** A rider is waiting for the connect to finish: never hold it up for long. */
const TIMEOUT_MS = 8000

/** Proves the address check comes from our own request. Made from the client secret, which it does not reveal. */
export const verifyToken = (app) => createHmac('sha256', app.secret).update('rullo strava webhook').digest('hex').slice(0, 40)

/** Only the live site may hold the subscription: a preview would take it away. */
function callbackUrl() {
  const host = process.env.VERCEL_ENV === 'production' ? process.env.VERCEL_PROJECT_PRODUCTION_URL : null
  return host ? `https://${host}/api/strava/webhook` : null
}

/** Never throws, and never fails a connect. Returns whether the subscription is in place. */
export async function ensureSubscription(app) {
  const callback = callbackUrl()
  if (!callback) return false
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  const keys = new URLSearchParams({ client_id: app.id, client_secret: app.secret }).toString()
  const res = await strava(`${PATH}?${keys}`, { signal })
  const list = res?.ok ? await readJson(res) : null
  if (!Array.isArray(list)) return false
  if (list.some((s) => s?.callback_url === callback)) return true
  // The one place is taken by an address this application used before.
  for (const s of list) if (Number.isSafeInteger(s?.id)) await strava(`${PATH}/${s.id}?${keys}`, { method: 'DELETE', signal })
  const made = await strava(PATH, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: `${keys}&${new URLSearchParams({ callback_url: callback, verify_token: verifyToken(app) })}`,
    signal,
  })
  return !!made?.ok
}
