// in-memory fakes for supabase-js (just the query-builder surface account-recovery uses) and nodemailer
export const DB = (globalThis.__DB ||= { tables: {}, seq: 1, authUsers: {}, passwordUpdates: [] });
export const MAIL = (globalThis.__MAIL ||= { sent: [], failNext: 0, rejectNext: 0 });
const tbl = (n) => (DB.tables[n] ||= []);
class Q {
  constructor(t) { this.t = t; this.op = 'select'; this.f = []; this.ord = null; this.lim = null; this.payload = null; this.head = false; this.countMode = false; this.ret = false; }
  select(_c, o) { if (this.op === 'insert' || this.op === 'update') { this.ret = true; return this; } this.op = 'select'; if (o?.count) this.countMode = true; if (o?.head) this.head = true; return this; }
  insert(p) { this.op = 'insert'; this.payload = p; return this; }
  upsert(p) { this.op = 'upsert'; this.payload = p; return this; }
  update(p) { this.op = 'update'; this.payload = p; return this; }
  delete() { this.op = 'delete'; return this; }
  eq(k, v) { this.f.push((r) => r[k] === v); return this; }
  gt(k, v) { this.f.push((r) => r[k] > v); return this; }
  gte(k, v) { this.f.push((r) => r[k] >= v); return this; }
  lt(k, v) { this.f.push((r) => r[k] < v); return this; }
  order(k, o) { this.ord = [k, o?.ascending !== false]; return this; }
  limit(n) { this.lim = n; return this; }
  maybeSingle() { this.one = 'maybe'; return this.then ? this._run() : this; }
  single() { this.one = 'single'; return this._run(); }
  then(res, rej) { return this._run().then(res, rej); }
  async _run() {
    const rows = tbl(this.t); const m = rows.filter((r) => this.f.every((fn) => fn(r)));
    const T = DB.fail?.[this.t + ':' + this.op];
    if (T) return { data: null, error: new Error(T) };
    if (this.op === 'insert') { const row = { id: this.t === 'recovery_codes' ? DB.seq++ : crypto.randomUUID(), attempts: 0, used: false, created_at: new Date().toISOString(), ...this.payload }; if (this.t === 'recovery_codes' && !['verify', 'reset', 'login'].includes(row.purpose)) return { data: null, error: new Error('violates check constraint') }; rows.push(row); return { data: this.ret ? (this.one ? row : [row]) : null, error: null }; }
    if (this.op === 'upsert') { const k = this.payload.user_id; const i = rows.findIndex((r) => r.user_id === k); if (i >= 0) Object.assign(rows[i], this.payload); else rows.push({ ...this.payload }); return { data: null, error: null }; }
    if (this.op === 'update') { m.forEach((r) => Object.assign(r, this.payload)); const d = this.ret ? (this.one ? (m[0] ?? null) : m) : null; return { data: d, error: null }; }
    if (this.op === 'delete') { for (const r of m) rows.splice(rows.indexOf(r), 1); return { data: null, error: null }; }
    let out = m.slice(); if (this.ord) out.sort((a, b) => (a[this.ord[0]] > b[this.ord[0]] ? 1 : -1) * (this.ord[1] ? 1 : -1)); if (this.lim) out = out.slice(0, this.lim);
    if (this.head) return { count: m.length, data: null, error: null };
    out = structuredClone(out); return { data: this.one ? (out[0] ?? null) : out, error: null, count: this.countMode ? m.length : undefined };
  }
}
export const createClient = () => ({
  from: (t) => new Q(t),
  auth: { getUser: async (tok) => ({ data: { user: DB.authUsers[tok] ?? null } }), admin: { updateUserById: async (id, p) => { DB.passwordUpdates.push({ id, p }); return { error: null }; } } },
});
export default { createTransport: (o) => ({ sendMail: async (m) => { if (MAIL.failNext > 0) { MAIL.failNext--; throw new Error('Invalid login: 535 simulated'); } MAIL.sent.push({ opts: o, ...m }); if (MAIL.rejectNext > 0) { MAIL.rejectNext--; return { accepted: [], rejected: [m.to], response: '550 simulated', messageId: '<x@test>' }; } return { accepted: [m.to], rejected: [], response: '250 2.0.0 OK simulated', messageId: '<x@test>' }; } }) };
