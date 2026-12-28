/**
 * /api/strava/webhook: Strava's notices. Rullo uses one: a rider removed
 * Rullo on Strava's site, so their saved connection must be deleted.
 *
 * GET: Strava checks this address when the subscription is made (server/webhook.js).
 * POST: a notice. Anyone can send one, so it is only a hint: the connection
 * is deleted when Strava itself then refuses it, never on the notice's word.
 */
import { checkAthlete } from '../../server/connections.js'
import { credentials, fail, isId, json, smallJson } from '../../server/strava.js'
import { verifyToken } from '../../server/webhook.js'

export function GET(request) {
  const app = credentials()
  if (!app) return fail(503, 'not_configured')
  const q = new URL(request.url).searchParams
  const challenge = q.get('hub.challenge') ?? ''
  if (q.get('hub.mode') !== 'subscribe' || q.get('hub.verify_token') !== verifyToken(app) || !/^[\w-]{1,200}$/.test(challenge)) return fail(403, 'forbidden')
  return json(200, { 'hub.challenge': challenge })
}

export async function POST(request) {
  const app = credentials()
  if (!app) return fail(503, 'not_configured')
  const event = await smallJson(request)
  const id = String(event?.object_id ?? '')
  const removed = event?.object_type === 'athlete' && String(event.updates?.authorized) === 'false' && isId(id)
  // Every other notice (an activity was added or edited) is of no use here.
  if (removed && !(await checkAthlete(app, id))) return fail(503, 'try_again')
  return json(200, { ok: true })
}
