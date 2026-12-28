/**
 * The Strava connection a rider keeps with their Rullo account. Server only.
 *
 * The one place the server touches the database: the `strava_connections`
 * table (supabase/migrations), which no browser role can read. Rules:
 * - Who is asking comes only from their Rullo sign-in, checked with Supabase
 *   on every call. A user id is never taken from the request.
 * - The secret key is read from the environment here and only here. It is
 *   never put in a response, an error or a log.
 * - Tokens never go to the browser, and nothing is logged.
 *
 * Without SUPABASE_SECRET_KEY this is off, and a Strava connection stays in
 * the browser that made it, as before. Plain Node, no dependencies.
 */
import { bearer, fail, readJson, tokenError, tokenReply, tokenRequest } from './strava.js'

const TIMEOUT_MS = 10000
/** Refresh when the access token has less than this left. */
const REFRESH_MARGIN_S = 300
/** The rider's Rullo sign-in (a JWT) comes in this header. Authorization is taken by the browser's own Strava token. */
const ACCOUNT_HEADER = 'x-rullo-account'
const JWT = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

/** The database this deployment uses, or null when it is not set up. */
function database() {
  const url = (process.env.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '')
  const key = (process.env.SUPABASE_SECRET_KEY ?? '').trim()
  return url.startsWith('https://') && key ? { url, key } : null
}

export const accountsOn = () => database() !== null

/** Call Supabase. Never throws: a network failure or timeout comes back as null. The key goes on `apikey` only. */
async function supabase(path, init = {}) {
  const db = database()
  if (!db) return null
  try {
    return await fetch(db.url + path, { ...init, headers: { ...init.headers, apikey: db.key }, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) })
  } catch {
    return null
  }
}

const row = (userId) => `/rest/v1/strava_connections?user_id=eq.${userId}`

/** Whose request is this? Returns { userId }, or { stop } with the reply to send. */
export async function accountOf(request) {
  if (!accountsOn()) return { stop: fail(503, 'not_configured') }
  const jwt = request.headers.get(ACCOUNT_HEADER) ?? ''
  if (jwt.length > 8000 || !JWT.test(jwt)) return { stop: fail(401, 'signed_out') }
  const res = await supabase('/auth/v1/user', { headers: { authorization: `Bearer ${jwt}` } })
  if (!res || res.status >= 500) return { stop: fail(502, 'account_down') }
  const user = res.ok ? await readJson(res) : null
  return user && typeof user.id === 'string' && UUID.test(user.id) ? { userId: user.id } : { stop: fail(401, 'signed_out') }
}

/** The rider's saved connection. { row: null } when there is none, { stop } when the database did not answer. */
export async function readConnection(userId) {
  const res = await supabase(`${row(userId)}&select=athlete,access_token,refresh_token,expires_at`)
  const rows = res?.ok ? await readJson(res) : null
  return Array.isArray(rows) ? { row: rows[0] ?? null } : { stop: fail(502, 'account_down') }
}

const columns = (tokens) => ({
  access_token: tokens.access_token,
  refresh_token: tokens.refresh_token,
  expires_at: tokens.expires_at,
  updated_at: new Date().toISOString(),
})

/** Save a new connection, in place of any before it. */
export async function saveConnection(userId, tokens) {
  const res = await supabase('/rest/v1/strava_connections?on_conflict=user_id', {
    method: 'POST',
    headers: { 'content-type': 'application/json', prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ user_id: userId, athlete: tokens.athlete ?? '', athlete_id: tokens.athlete_id ?? null, ...columns(tokens) }),
  })
  return !!res?.ok
}

/** Remove the connection. With `refreshToken`, only if it is still that one. */
export async function dropConnection(userId, refreshToken) {
  const only = refreshToken ? `&refresh_token=eq.${encodeURIComponent(refreshToken)}` : ''
  const res = await supabase(row(userId) + only, { method: 'DELETE', headers: { prefer: 'return=minimal' } })
  return !!res?.ok
}

/**
 * A Strava access token for this rider, refreshed when it is about to expire
 * (`refused`: Strava just turned this one down). Two browsers can get here at
 * once, and Strava may end the old refresh token at each refresh, so a save
 * only replaces the row it started from, and a refusal is checked against
 * the row again before the connection is given up.
 */
async function accessToken(app, userId, refused) {
  for (let i = 0; i < 2; i++) {
    const saved = await readConnection(userId)
    if (saved.stop) return saved
    const c = saved.row
    if (!c) return { stop: fail(401, 'unauthorized') }
    if (c.access_token !== refused && c.expires_at - Date.now() / 1000 > REFRESH_MARGIN_S) return { token: c.access_token }

    const res = await tokenRequest(app, { grant_type: 'refresh_token', refresh_token: c.refresh_token })
    if (!res?.ok) {
      const stop = await tokenError(res)
      // Only a refusal of the rider's own token (401) ends the connection. Strava down, a limit, or the app's keys do not.
      if (stop.status !== 401) return { stop }
      const again = await readConnection(userId)
      if (again.stop) return again
      // Another request refreshed it first: use what that one saved.
      if (again.row && again.row.refresh_token !== c.refresh_token) continue
      // Strava no longer accepts it: the rider removed Rullo there.
      await dropConnection(userId, c.refresh_token)
      return { stop }
    }
    const next = tokenReply(await readJson(res))
    if (!next) return { stop: fail(502, 'strava_down') }
    const save = () =>
      supabase(`${row(userId)}&refresh_token=eq.${encodeURIComponent(c.refresh_token)}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', prefer: 'return=minimal' },
        body: JSON.stringify(columns(next)),
      })
    // Losing a new refresh token would end the connection: try the save twice.
    if (!(await save())?.ok) await save()
    return { token: next.access_token }
  }
  return { stop: fail(502, 'strava_down') }
}

/**
 * Strava says this athlete removed Rullo: ask Strava to renew each connection
 * saved for them. A refusal deletes it (accessToken); one that still works is
 * kept. Returns false when that could not be found out, so Strava asks again.
 */
export async function checkAthlete(app, athleteId) {
  if (!accountsOn()) return true
  const res = await supabase(`/rest/v1/strava_connections?athlete_id=eq.${athleteId}&select=user_id,access_token`)
  const rows = res?.ok ? await readJson(res) : null
  if (!Array.isArray(rows)) return false
  const checks = await Promise.all(rows.map((r) => accessToken(app, r.user_id, r.access_token)))
  if (checks.some((c) => c.stop && c.stop.status !== 401)) return false
  // Refused, and so deleted: make sure of it.
  const left = await Promise.all(rows.map((r, i) => (checks[i].stop ? readConnection(r.user_id) : { row: null })))
  return left.every((l) => !l.stop && !l.row)
}

/**
 * Make one Strava call as the rider. The token is the browser's own (a rider
 * not signed in to Rullo) or the one saved with their account. Returns
 * { res }, or { stop } with the reply to send.
 */
export async function asRider(request, app, send) {
  const own = bearer(request)
  if (own) return { res: await send(own) }
  const who = await accountOf(request)
  if (who.stop) return who
  let refused = null
  for (;;) {
    const t = await accessToken(app, who.userId, refused)
    if (t.stop) return t
    const res = await send(t.token)
    if (res?.status !== 401 || refused) return { res }
    refused = t.token
  }
}
