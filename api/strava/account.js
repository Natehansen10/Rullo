/**
 * /api/strava/account: the Strava connection kept with a Rullo account.
 * The rider's Rullo sign-in comes in the x-rullo-account header.
 *
 * GET: is Strava connected, and as whom?
 * POST { code }: finish a Strava sign-in and save it with the account.
 * POST { refresh_token }: move a connection this browser made before into the account.
 * DELETE: remove Rullo's access at Strava and the saved connection.
 *
 * Tokens stay on the server. The one exception: a connection this browser sent
 * that could not be saved goes back to it, so it is not lost.
 */
import { accountOf, dropConnection, readConnection, saveConnection } from '../../server/connections.js'
import { ensureSubscription } from '../../server/webhook.js'
import { fail, guard, isToken, json, readJson, revokeRequest, smallJson, tokenError, tokenReply, tokenRequest } from '../../server/strava.js'

export async function GET(request) {
  const { stop } = guard(request)
  if (stop) return stop
  const who = await accountOf(request)
  if (who.stop) return who.stop
  const saved = await readConnection(who.userId)
  if (saved.stop) return saved.stop
  return json(200, saved.row ? { connected: true, athlete: saved.row.athlete } : { connected: false })
}

export async function POST(request) {
  const { stop, app } = guard(request)
  if (stop) return stop
  const who = await accountOf(request)
  if (who.stop) return who.stop
  const body = await smallJson(request)
  const grant = isToken(body?.code)
    ? { grant_type: 'authorization_code', code: body.code }
    : isToken(body?.refresh_token)
      ? { grant_type: 'refresh_token', refresh_token: body.refresh_token }
      : null
  if (!grant) return fail(400, 'bad_request')

  const res = await tokenRequest(app, grant)
  if (!res?.ok) return tokenError(res)
  const tokens = tokenReply(await readJson(res))
  if (!tokens) return fail(502, 'strava_down')
  // A refresh reply has no athlete: the browser knows the name from its own sign-in. It is only ever shown back to them.
  const name = tokens.athlete ?? (typeof body.athlete === 'string' ? body.athlete.trim().slice(0, 80) : '')
  const athleteId = tokens.athlete_id ?? (Number.isSafeInteger(body.athlete_id) && body.athlete_id > 0 ? body.athlete_id : null)
  if (await saveConnection(who.userId, { ...tokens, athlete: name, athlete_id: athleteId })) {
    await ensureSubscription(app)
    return json(200, { connected: true, athlete: name })
  }
  // Not saved. A sign-in can be done again; a moved connection must go back, or its new tokens would be lost.
  return grant.code ? fail(502, 'account_down') : json(200, { connected: false, ...tokens })
}

export async function DELETE(request) {
  const { stop, app } = guard(request)
  if (stop) return stop
  const who = await accountOf(request)
  if (who.stop) return who.stop
  const saved = await readConnection(who.userId)
  if (saved.stop) return saved.stop
  if (!saved.row) return json(200, { revoked: true })
  const res = await revokeRequest(app, saved.row.refresh_token)
  // The saved tokens go whatever Strava said.
  if (!(await dropConnection(who.userId))) return fail(502, 'account_down')
  return json(200, { revoked: !!res?.ok })
}
