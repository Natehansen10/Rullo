import { parseGpx, buildPath } from './course.js';
import { World } from './world.js';
import { Ride, WORKOUT, WORKOUT_S, FTP, zoneOf, MPH, MILE, FT } from './ride.js';

const $ = (id) => document.getElementById(id), root = document.documentElement, body = document.body;
const css = (n) => getComputedStyle(root).getPropertyValue(n).trim();
const Z = [1, 2, 3, 4, 5, 6, 7].map((i) => css(`--z${i}`)), ZN = ['Recovery', 'Endurance', 'Tempo', 'Threshold', 'VO2 max', 'Anaerobic', 'Sprint'];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clock = (t) => { t = Math.floor(t); const m = Math.floor(t / 60) % 60, h = Math.floor(t / 3600), s = String(t % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`; };
const set = (id, v) => { const e = $(id); if (e.textContent !== String(v)) e.textContent = v; };

let world, ride, path, ready = false, ratio = Math.min(devicePixelRatio || 1, 2), quality = 1;
const fail = (m) => { $('msg').textContent = m; $('load').classList.remove('off'); };

async function start(file, opts) {
  ready = false; $('load').classList.remove('off'); $('msg').textContent = 'Building the world from the course'; $('bar').style.transform = 'scaleX(0)';
  await new Promise((r) => setTimeout(r, 30));
  path = buildPath(file, opts); world?.dispose();
  const light = world?.light ?? 'golden', old = $('world'), cv = old.cloneNode(); old.replaceWith(cv);
  world = new World(cv, path, { quality }); world.setLight(light); window.__w = world;
  const mode = ride?.workout, adj = ride?.adjust ?? 0; ride = new Ride(path); ride.workout = !!mode; ride.adjust = adj; window.__r = ride;
  $('cname').textContent = file.name; $('route').setAttribute('aria-valuemax', (path.len / MILE).toFixed(1));
  size(); await jump(opts.start ?? 0, true);
}
let jumping = false;
async function jump(s, first) {
  if (jumping) return; jumping = true; ready = false;
  $('load').classList.remove('off'); if (!first) $('msg').textContent = `Moving to mile ${(s / MILE).toFixed(1)}`;
  ride.reset(s); ride.makeGhosts(); zone = -1;
  await world.fill(s, (p) => ($('bar').style.transform = `scaleX(${p})`));
  board(true); hud(); last = performance.now(); ready = true; jumping = false; $('load').classList.add('off');
}

function size() { world?.resize(innerWidth, innerHeight, ratio); const c = $('route'), b = c.getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, 2); c.width = b.width * k; c.height = b.height * k; shape = null; }
addEventListener('resize', size);

// The course profile: the whole route, the ridden part in Olive, and the rider's dot.
let shape = null, hover = null;
function route() {
  const c = $('route'), x = c.getContext('2d'), W = c.width, H = c.height, k = Math.min(devicePixelRatio || 1, 2), pad = 6 * k;
  if (!W) return;
  if (!shape) { let lo = 1e9, hi = -1e9; const pts = []; for (let i = 0; i <= 260; i++) { const e = path.ele((i / 260) * (path.len - 1)); pts.push(e); lo = Math.min(lo, e); hi = Math.max(hi, e); } shape = { pts, lo, span: Math.max(40, hi - lo) }; }
  const y = (e) => H - 3 * k - ((e - shape.lo) / shape.span) * (H - pad - 8 * k), X = (i) => (i / 260) * W;
  const fill = () => { x.beginPath(); x.moveTo(0, H); shape.pts.forEach((e, i) => x.lineTo(X(i), y(e))); x.lineTo(W, H); x.closePath(); };
  const line = () => { x.beginPath(); shape.pts.forEach((e, i) => (i ? x.lineTo(X(i), y(e)) : x.moveTo(X(i), y(e)))); };
  x.clearRect(0, 0, W, H); x.lineJoin = 'round';
  fill(); x.fillStyle = 'rgb(240 236 228 / .22)'; x.fill(); line(); x.strokeStyle = 'rgb(240 236 228 / .8)'; x.lineWidth = 1.5 * k; x.stroke();
  const px = (ride.s / path.len) * W, py = y(path.ele(ride.s));
  x.save(); x.beginPath(); x.rect(0, 0, px, H); x.clip(); fill(); x.fillStyle = css('--accent') + 'b0'; x.fill(); line(); x.strokeStyle = css('--accent'); x.lineWidth = 2.5 * k; x.stroke(); x.restore();
  if (hover !== null) { x.fillStyle = css('--fg'); x.fillRect(hover * W - k / 2, 0, k, H); }
  x.beginPath(); x.arc(px, py, 5.5 * k, 0, 7); x.fillStyle = css('--fg'); x.fill(); x.lineWidth = 2 * k; x.strokeStyle = css('--bg'); x.stroke();
}
{
  const c = $('route'), f = (e) => { const b = c.getBoundingClientRect(); return Math.min(0.995, Math.max(0, (e.clientX - b.left) / b.width)); };
  c.onpointermove = (e) => (hover = f(e)); c.onpointerleave = () => (hover = null); c.onclick = (e) => jump(f(e) * path.len);
  c.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); jump(Math.min(path.len * 0.995, Math.max(0, ride.s + d * MILE * 0.5))); } };
}

// Output zone bar.
$('zones').innerHTML = `<p><b id="zn"></b><span id="zt"></span></p>${'<i></i>'.repeat(7)}`;
$('seg').innerHTML = WORKOUT.map(([, s, p]) => `<i style="flex:${s};height:${20 + p * 0.68}%;background:${Z[zoneOf((p / 100) * FTP)]}"></i>`).join('');

function board(rebuild) {
  const el = $('board'); if (rebuild) el.innerHTML = [...ride.ghosts.map((g) => `<li><div><b>${g.name}</b><span>${g.note}</span></div><em></em></li>`), '<li class="me"><div><b>You</b><span></span></div><em></em></li>'].join('');
  const gaps = ride.ghosts.map((g, i) => ride.t - (g.at(ride.s) - ride.gt0[i])), rows = [...gaps.map((g, i) => [g, i]), [0, 3]].sort((a, b) => b[0] - a[0]);
  rows.forEach(([g, i], r) => {
    const li = el.children[i]; li.style.transform = `translateY(calc(${r} * 5.7 * var(--u)))`;
    const a = Math.abs(Math.round(g)); li.querySelector('em').textContent = i === 3 ? '' : a === 0 ? 'Level' : `${g > 0 ? '-' : '+'}${clock(a)}`;
    if (i === 3) li.querySelector('span').textContent = rows.every((q) => Math.abs(q[0]) < 1) ? 'Everyone starts level' : r === 0 ? 'In front' : `Behind ${ride.ghosts[rows[r - 1][1]].name.toLowerCase()}`;
  });
  el.style.height = 'calc(22.8 * var(--u))';
}

let zone = -1, zoneT = 0;
function hud() {
  const g = path.grade(ride.s) * 100, w = Math.round(ride.w);
  set('w', w); set('w2', w); set('cad', Math.round(ride.cad)); set('gr', Math.abs(g) < 0.05 ? '0.0' : g.toFixed(1)); set('mph', (ride.v * MPH).toFixed(1)); set('mi', ((ride.s - ride.s0) / MILE).toFixed(2)); set('hr', Math.round(ride.hr)); set('cal', Math.round(ride.kj * 1.05));
  set('wA', Math.round(ride.avgSum / (ride.avgN || 1))); set('wB', ride.best); set('cadA', Math.round(ride.cadSum / (ride.avgN || 1))); set('cadB', Math.round(ride.cadBest)); set('up', `${Math.round(ride.up * FT)} ft`);
  set('clock', clock(ride.t)); set('cpos', `${(ride.s / MILE).toFixed(1)} of ${(path.len / MILE).toFixed(1)} mi`);
  const z = zoneOf(w); if (z !== zone && (zone < 0 || ++zoneT > 6)) { zone = z; zoneT = 0; [...$('zones').querySelectorAll('i')].forEach((e, i) => (e.style.background = i === z ? Z[z] : '')); $('w').style.color = Z[z]; $('zn').textContent = `Z${z + 1} ${ZN[z]}`; } else if (z === zone) zoneT = 0;
  if (ride.workout) {
    const v = ride.interval; set('zt', `Target ${v.w - 8} to ${v.w + 8} W`); set('tnote', `${v.label}, ${clock(Math.ceil(v.left))} left`);
    [...$('seg').children].forEach((e, i) => { e.className = i === v.i ? 'now' : i < v.i ? 'done' : ''; });
  } else {
    // What is coming up on the road.
    let next = '', here = path.grade(ride.s);
    for (let d = 40; d < 3200; d += 40) { const q = path.grade(ride.s + d); if (here < 0.025 && q >= 0.03) { let e = d; while (e < d + 4000 && path.grade(ride.s + e) > 0.02) e += 40; if (e - d < 150) continue; next = `Climb in ${(d / MILE).toFixed(1)} mi, ${((e - d) / MILE).toFixed(1)} mi at ${(((path.ele(ride.s + e) - path.ele(ride.s + d)) / (e - d)) * 100).toFixed(0)}%`; break; } if (here >= 0.025 && q < 0.015) { next = `${(d / MILE).toFixed(1)} mi to the top`; break; } }
    set('tnote', hover !== null ? `Jump to mile ${((hover * path.len) / MILE).toFixed(1)}` : next || `${((path.len - ride.s) / MILE).toFixed(1)} mi to go`); set('zt', '');
  }
  $('route').setAttribute('aria-valuenow', (ride.s / MILE).toFixed(1)); route();
}

// Drops the drawing size when the computer cannot keep up, so the ride stays smooth.
let last = 0, tick = 0, slow = 0, frames = 0, fpsT = 0;
function loop(now) {
  requestAnimationFrame(loop); if (!ready) return;
  const real = (now - last) / 1000, dt = Math.min(0.1, Math.max(0, real)); last = now;
  ride.step(dt); const phase = (ride.t * ride.cad * Math.PI * 2) / 60;
  world.frame(ride.s, ride.v, dt, now / 1000, calm ? 0 : Math.sin(phase) * Math.min(1, ride.v / 4));
  if ((tick += dt) > 0.25) { tick = 0; hud(); board(); }
  if (real < 0.5) { frames++; fpsT += real; }
  if (fpsT > 2) {
    const fps = frames / fpsT; $('fps').textContent = `${Math.round(fps)} frames a second at ${world.renderer.domElement.width} x ${world.renderer.domElement.height}`; frames = fpsT = 0;
    if (fps < 42 && !window.__fixed) { if (++slow >= 2) { slow = 0; if (ratio > 0.8) { ratio = Math.max(0.75, ratio * 0.8); size(); } else if (world.quality > 0.45) world.quality -= 0.25; } } else slow = 0;
  }
}
requestAnimationFrame(loop);

const pick = (id, fn) => ($(id).onclick = (e) => { const b = e.target.closest('button'); if (!b) return; for (const o of $(id).children) o.setAttribute('aria-pressed', o === b); fn(b.dataset.v); });
pick('light', (v) => world.setLight(v)); pick('mode', (v) => { ride.workout = v === 'workout'; body.classList.toggle('workout', ride.workout); zone = -1; });
$('push').oninput = (e) => { ride.adjust = +e.target.value; $('pushV').textContent = `${ride.adjust < 0 ? '' : '+'}${ride.adjust} W`; };
const hide = () => { const h = body.classList.toggle('hide'); $('hideB').setAttribute('aria-pressed', h); $('hideB').firstChild.innerHTML = `<path d="${h ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'}"/>`; $('hideB').setAttribute('aria-label', h ? 'Show numbers' : 'Hide numbers'); };
const full = () => (document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen?.()?.catch(() => {}));
const tray = (on = $('tray').hidden) => { $('tray').hidden = !on; $('trayB').setAttribute('aria-expanded', on); };
$('hideB').onclick = hide; $('fullB').onclick = full; $('trayB').onclick = () => tray();
addEventListener('keydown', (e) => { if (e.metaKey || e.ctrlKey || e.altKey || e.target.tagName === 'INPUT') return; const k = e.key.toLowerCase(); if (k === 'h') hide(); if (k === 'f') full(); if (k === 's' && ride) ride.pedaling = !ride.pedaling; if (k === 'escape') tray(false); });
$('gpx').onchange = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; tray(false); try { await start(parseGpx(await f.text()), {}); } catch (err) { console.error(err); ready = !!ride; $('load').classList.add('off'); tray(true); $('fps').textContent = err.message; } };

try { await start(parseGpx(await (await fetch('test-hills.xml')).text()), { winding: true, start: 480 }); }
catch (err) { console.error(err); fail(/webgl/i.test(err.message) ? 'This browser has 3D graphics turned off, so the world cannot be drawn. Try Chrome or Edge on a computer.' : `The world did not load: ${err.message}`); }
