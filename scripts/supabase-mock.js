// In-memory stand-in for @supabase/supabase-js, for `npm run dev:mock` only (vite.mock.config.ts). Never in a real build.
// Server state lives in localStorage['__mock_server'] so a test can carry it to another browser context.
const S_KEY = '__mock_server'
const load = () => JSON.parse(localStorage.getItem(S_KEY) || '{"tables":{"rides":[],"items":[],"settings":[]},"files":{}}')
const save = (s) => localStorage.setItem(S_KEY, JSON.stringify(s))
const keys = { rides: ['user_id', 'started_at'], items: ['user_id', 'kind', 'id'], settings: ['user_id'] }
const b64 = async (blob) => { const a = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (const x of a) s += String.fromCharCode(x); return btoa(s) }
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
window.__mockLog = []

class Query {
  constructor(table) { this.table = table; this.filters = []; this.op = 'select'; this.lo = 0; this.hi = 1e9; this.single = false }
  select(cols) { this.cols = cols; return this }
  eq(c, v) { this.filters.push([c, v]); return this }
  order() { return this }
  range(a, b) { this.lo = a; this.hi = b; return this }
  maybeSingle() { this.single = true; return this }
  upsert(row) { this.op = 'upsert'; this.row = row; return this }
  then(res, rej) { return Promise.resolve(this.exec()).then(res, rej) }
  exec() {
    const s = load()
    const rows = s.tables[this.table]
    window.__mockLog.push(this.op + ' ' + this.table)
    if (this.op === 'upsert') {
      const k = keys[this.table]
      const i = rows.findIndex((r) => k.every((c) => r[c] === this.row[c]))
      if (i >= 0) rows[i] = { ...rows[i], ...this.row }
      else rows.push({ ...this.row })
      save(s)
      return { data: null, error: null }
    }
    let out = rows.filter((r) => this.filters.every(([c, v]) => r[c] === v))
    if (this.single) return { data: out[0] ?? null, error: null }
    out = out.slice(this.lo, this.hi + 1)
    return { data: out, error: null }
  }
}

export function createClient(url, key, opts) {
  const sk = opts.auth.storageKey
  const listeners = []
  const uid = (email) => Array.from(email).reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(16).padStart(8, '0') + '-0000-0000-0000-000000000000'
  const setS = (email, ev) => {
    const session = { access_token: `mock.${uid(email)}.mock`, user: { id: uid(email), email } }
    localStorage.setItem(sk, JSON.stringify(session))
    listeners.forEach((f) => f(ev, session))
  }
  return {
    auth: {
      signInWithOtp: async ({ email }) => { window.__lastEmail = email; return { error: null } },
      // Passwords (Dec 28, 2026): users live in the mock server. A new account is unconfirmed until its code (123456) is typed.
      signInWithPassword: async ({ email, password }) => {
        const u = (load().users || {})[email]
        if (!u || u.password !== password) return { data: {}, error: { status: 400, code: 'invalid_credentials' } }
        if (!u.confirmed) return { data: {}, error: { status: 400, code: 'email_not_confirmed' } }
        setS(email, 'SIGNED_IN'); return { data: {}, error: null }
      },
      signUp: async ({ email, password }) => {
        const s = load(); s.users = s.users || {}
        if (s.users[email]) return { data: { user: { id: 'x', identities: [] }, session: null }, error: null }
        s.users[email] = { password, confirmed: false }; save(s); window.__lastEmail = email
        return { data: { user: { id: uid(email), identities: [{}] }, session: null }, error: null }
      },
      resend: async ({ email }) => { window.__lastEmail = email; return { error: null } },
      resetPasswordForEmail: async (email) => { window.__lastEmail = email; window.__lastReset = email; return { error: null } },
      updateUser: async ({ password }) => {
        const me = JSON.parse(localStorage.getItem(sk) || 'null'); if (!me) return { error: { status: 401 } }
        const s = load(); s.users = s.users || {}; const u = s.users[me.user.email] || { confirmed: true }
        if (u.password === password) return { error: { status: 422, code: 'same_password' } }
        s.users[me.user.email] = { ...u, password, confirmed: true }; save(s); return { data: {}, error: null }
      },
      verifyOtp: async (p) => {
        if (p.token && p.token !== '123456') return { error: { status: 403 } }
        const email = p.email ?? 'link@example.com'
        const s = load(); if (s.users && s.users[email]) { s.users[email].confirmed = true; save(s) }
        setS(email, 'SIGNED_IN'); if (p.type === 'recovery') listeners.forEach((f) => f('PASSWORD_RECOVERY', JSON.parse(localStorage.getItem(sk))))
        return { error: null }
      },
      setSession: async () => { setS('hash@example.com', 'SIGNED_IN'); return { error: null } },
      getSession: async () => ({ data: { session: JSON.parse(localStorage.getItem(sk) || 'null') } }),
      onAuthStateChange: (f) => { listeners.push(f); return { data: { subscription: { unsubscribe() {} } } } },
      signOut: async () => { localStorage.removeItem(sk); listeners.forEach((f) => f('SIGNED_OUT', null)); return { error: null } },
    },
    // Two tabs of one browser are two riders. `window.__cut = true` is lost internet.
    channel: (topic) => {
      const bc = new BroadcastChannel(topic)
      let hear = () => {}
      const ch = {
        on: (_t, { event }, fn) => { hear = (d) => d.event === event && fn(d); return ch },
        subscribe: (fn) => { setTimeout(() => fn('SUBSCRIBED'), 20); return ch },
        send: async (m) => { if (!window.__cut) bc.postMessage(JSON.parse(JSON.stringify(m))); return 'ok' },
        unsubscribe: async () => { bc.close(); return 'ok' },
      }
      bc.onmessage = (e) => { if (!window.__cut) setTimeout(() => hear(e.data), window.__lag ?? 80) }
      return ch
    },
    from: (t) => new Query(t),
    rpc: async (name) => {
      const me = JSON.parse(localStorage.getItem(sk)).user.id
      const s = load()
      if (Object.keys(s.files).some((p) => p.startsWith(me + '/'))) return { error: { message: 'owns files' } }
      for (const t of Object.keys(s.tables)) s.tables[t] = s.tables[t].filter((r) => r.user_id !== me)
      save(s)
      return { error: null }
    },
    storage: {
      from: () => ({
        upload: async (path, blob) => { const s = load(); s.files[path] = await b64(blob); save(s); window.__mockLog.push('upload ' + path); return { error: null } },
        download: async (path) => { const s = load(); return s.files[path] ? { data: new Blob([unb64(s.files[path])]), error: null } : { data: null, error: { message: 'nf' } } },
        list: async (prefix) => { const s = load(); return { data: Object.keys(s.files).filter((p) => p.startsWith(prefix + '/')).map((p) => ({ name: p.slice(prefix.length + 1) })), error: null } },
        remove: async (paths) => { const s = load(); for (const p of paths) delete s.files[p]; save(s); return { error: null } },
      }),
    },
  }
}
