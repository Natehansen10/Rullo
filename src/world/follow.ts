/**
 * Turns the ride's position, which moves about once a second when the trainer
 * reports, into smooth motion for the world.
 *
 * It plays the readings back a moment late, so there is always a next reading
 * to ride toward. It never goes past the last one: when readings stop (a
 * pause, a dropout, a lost trainer) the world eases to the last place the
 * rider really was and stands still. Nothing is extrapolated.
 */
import { clamp } from './noise'

interface Reading {
  /** When it arrived, ms. */
  t: number
  /** Meters along the road. */
  m: number
  /** Speed that led up to it, meters per ms. It never changes, so the line drawn so far never moves. */
  v: number
}

/** A move bigger than this is another place, not riding. */
const JUMP_M = 150
/** Between readings longer than this the rider stood still, or the data was lost. */
const GAP_MS = 3200
/** How late the world runs: this many readings, within limits. */
const DELAY_READINGS = 1.6
const DELAY_MIN_MS = 500
const DELAY_MAX_MS = 2600
/** The last stretch to the newest reading is eased into over about this long. */
const EASE_MS = 260

export class Follower {
  private readings: Reading[] = []
  private playhead = 0
  private gapMs = 1000
  /** An auto-pause takes the ride back to where pedaling stopped. The world never rolls backward: it holds this lead and gives it back as the rider goes on. */
  private lead = 0
  private last = 0

  /** Start over at a place, standing still. */
  reset(m: number, now: number): void {
    this.readings = [{ t: now, m, v: 0 }]
    this.playhead = now
    this.lead = 0
    this.last = m
    this.gapMs = 1000
  }

  /** The newest place the ride reported. */
  get latest(): number {
    return this.last
  }

  /** Whether a place is a short way from there: the land around it is already drawn. */
  near(m: number): boolean {
    return Math.abs(m - this.last) <= JUMP_M
  }

  /** The ride is at `m` now. Call on every snapshot; false means it is somewhere else entirely and the world must be drawn again there. */
  push(m: number, now: number): boolean {
    const r = this.readings
    const p = r[r.length - 1]
    if (!p) return false
    const moved = m - this.last
    if (moved === 0) return true
    if (Math.abs(moved) > JUMP_M) return false
    this.last = m
    if (moved < 0) {
      this.lead -= moved
      return true
    }
    this.lead = Math.max(0, this.lead - moved * 0.3)
    const at = Math.max(p.m, m + this.lead)
    let from = p
    const gap = now - p.t
    if (gap > GAP_MS) {
      // Standing still until a moment ago: do not spread this move over the whole wait.
      from = { t: now - this.gapMs, m: p.m, v: 0 }
      r.push(from)
    } else {
      this.gapMs += (clamp(gap, 100, 2000) - this.gapMs) * 0.2
    }
    if (now - from.t < 1) return true
    r.push({ t: now, m: at, v: (at - from.m) / (now - from.t) })
    return true
  }

  /** Where the world is `dtMs` after the last call. */
  step(now: number, dtMs: number): number {
    const r = this.readings
    const newest = r[r.length - 1]
    if (!newest) return 0
    const delay = clamp(this.gapMs * DELAY_READINGS, DELAY_MIN_MS, DELAY_MAX_MS)
    const want = Math.min(newest.t, now - delay)
    const behind = want - this.playhead
    if (behind > 4000) this.playhead = want
    else {
      const rate = clamp(1 + behind / 1500, 0.6, 1.5)
      // Close to the newest reading with nothing after it: ease, never overshoot.
      const left = newest.t - this.playhead
      this.playhead += Math.min(dtMs * rate, left * (1 - Math.exp(-dtMs / EASE_MS)))
    }
    while (r.length > 2 && r[1].t <= this.playhead) r.shift()
    const a = r[0]
    const b = r[1]
    if (!b || this.playhead <= a.t) return a.m
    const span = b.t - a.t
    const u = clamp((this.playhead - a.t) / span, 0, 1)
    // A smooth curve through both readings with the speed of each, kept from ever running backward.
    const rise = b.m - a.m
    const top = 3 * rise
    const v0 = Math.min(a.v * span, top)
    const v1 = Math.min(b.v * span, top)
    const u2 = u * u
    const u3 = u2 * u
    return a.m + (u3 - 2 * u2 + u) * v0 + (3 * u2 - 2 * u3) * rise + (u3 - u2) * v1
  }
}
