// A stand-in for Rullo's ride engine: the same speed model as src/lib/physics.ts, a made-up rider, and two past rides to chase.
const G = 9.80665, MASS = 203 * 0.45359237, CDA = 0.34, CRR = 0.004, RHO = 1.204, EFF = 0.976, INERTIA = 0.15;
export const FTP = 220, MPH = 2.2369363, MILE = 1609.344, FT = 3.28084;
export const TOPS = [55, 75, 90, 105, 120, 150, Infinity];
export const zoneOf = (w) => TOPS.findIndex((t) => Math.round((w / FTP) * 100) <= t);

const force = (v, g) => { const a = Math.atan(g); return MASS * G * (CRR * Math.cos(a) + Math.sin(a)) + 0.5 * RHO * CDA * v * v; };
export function stepSpeed(v, w, g, dt) {
  const u = g < 0 ? Math.max(v, 0.1) : v;
  return Math.sqrt((2 * Math.max(0, 0.5 * MASS * INERTIA * u * u + (w * EFF - force(u, g) * u) * dt)) / (MASS * INERTIA));
}

/** [label, seconds, % FTP] */
export const WORKOUT = [['Warm up', 40, 55], ['Tempo', 60, 85], ['Sweet spot', 75, 92], ['Easy', 40, 50], ['Sweet spot', 75, 92], ['Easy', 40, 50], ['VO2', 40, 115], ['Easy', 40, 50], ['VO2', 40, 115], ['Cool down', 60, 48]];
export const WORKOUT_S = WORKOUT.reduce((a, x) => a + x[1], 0);

export class Ride {
  constructor(path) { this.path = path; this.adjust = 0; this.workout = false; this.pedaling = true; this.reset(0); }
  reset(s) {
    Object.assign(this, { s, s0: s, v: 0, t: 0, w: 150, avgSum: 0, avgN: 0, best: 0, cad: 84, cadSum: 0, cadBest: 0, hr: 118, kj: 0, up: 0, wt: 0 });
    this.v = 7; this.ghosts = null;
  }
  /** Seconds a past ride took to reach each 20 m of the course, from its power habits. */
  makeGhosts() {
    const plans = [['Best ride', 'Nov 24', 1.05], ['Last ride', 'Dec 6', 0.95], ['Race plan', '200 W', 1]], n = Math.ceil(this.path.len / 20) + 1;
    this.ghosts = plans.map(([name, note, k]) => {
      const T = new Float64Array(n); let v = 7;
      for (let i = 1; i < n; i++) { const g = this.path.grade(i * 20), w = (200 + Math.max(-60, Math.min(80, g * 1300))) * k; let t = 0; for (let d = 0; d < 20 && t < 30;) { v = Math.max(1, stepSpeed(v, w, g, 0.25)); d += v * 0.25; t += 0.25; } T[i] = T[i - 1] + t; }
      return { name, note, T, at: (s) => { const f = Math.min(n - 1.001, s / 20), i = Math.floor(f); return T[i] + (T[i + 1] - T[i]) * (f - i); } };
    });
    this.gt0 = this.ghosts.map((g) => g.at(this.s0));
  }
  get interval() { let t = this.wt % WORKOUT_S; for (let i = 0; i < WORKOUT.length; i++) { if (t < WORKOUT[i][1]) return { i, left: WORKOUT[i][1] - t, w: Math.round((WORKOUT[i][2] / 100) * FTP), label: WORKOUT[i][0] }; t -= WORKOUT[i][1]; } }
  step(dt) {
    const g = this.path.grade(this.s), T = this.t, wob = 7 * Math.sin(T / 5.3) + 5 * Math.sin(T / 1.9 + 1) + 3 * Math.sin(T * 1.7);
    let want = (this.workout ? this.interval.w + wob * 0.4 : 196 + Math.max(-75, Math.min(105, g * 1500)) + wob) + this.adjust;
    let cad = this.workout ? 90 + 2 * Math.sin(T / 9) : 88 - Math.max(0, g) * 160 + 3 * Math.sin(T / 11);
    if (!this.pedaling) want = cad = 0;
    this.w += (Math.max(0, want) - this.w) * Math.min(1, dt * (this.pedaling ? 1.1 : 3)); this.cad += (cad - this.cad) * Math.min(1, dt * 1.5);
    const w = Math.round(this.w), v0 = this.v;
    this.v = this.pedaling ? stepSpeed(this.v, w, g, dt) : Math.max(0, this.v - dt * 2.2);
    const ds = ((v0 + this.v) / 2) * dt;
    this.s += ds; if (this.path.loop) { if (this.s >= this.path.len) { this.s -= this.path.len; this.s0 = 0; this.t = 0; this.ghosts && (this.gt0 = this.ghosts.map(() => 0)); } } else this.s = Math.min(this.s, this.path.len - 1);
    if (this.v < 0.05) return;
    this.t += dt; if (this.workout) this.wt += dt; this.kj += (w * dt) / 1000; this.up += Math.max(0, g * ds);
    this.avgSum += w * dt; this.avgN += dt; this.cadSum += this.cad * dt; this.best = Math.max(this.best, w); this.cadBest = Math.max(this.cadBest, this.cad);
    this.hr += (92 + (w / FTP) * 62 - this.hr) * Math.min(1, dt / 26);
  }
}
