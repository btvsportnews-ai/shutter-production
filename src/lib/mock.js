// خادم وهمي في الذاكرة لاختبار الواجهة محلياً فقط (VITE_MOCK=1) — لا يدخل نسخة النشر
const KEY = 'sp_mock_db_v1';
const uid = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const ADMIN = '00000000-0000-0000-0000-00000000000a';
const DEF_SETTINGS = { id: 1, company_name: 'Shutter Production', email: 'Shutterpto.bh@gmail.com', mobile: '+973 39450120', cr: '126271-2', acc_name: 'SHUTTER PRODUCTION', acc_no: '100001353740', iban: 'BH29BIBB00100001353740', default_terms: ['This quotation calculated by Bahrain Dinars.', 'The price is subject to change if there is any change in Description and Quantity.', 'Quotation validity only Three weeks from the date of the quotation.', 'Production will start after receiving the Down payment or LPO.', 'Client to arrange fixing permission if required.'], quotation_validity_days: 21, start_pq: 1024, start_inv: 206, start_dn: 1, start_rv: 1, logo_path: null, stamp_path: null, signature_path: null };

let db = (() => { try { return JSON.parse(sessionStorage.getItem(KEY)); } catch { return null; } })() || {
  profiles: [{ id: ADMIN, full_name: 'مدير النظام', email: 'admin@shutter.bh', role: 'admin', active: true, permissions: {}, created_at: now() }],
  company_settings: [DEF_SETTINGS], clients: [], projects: [], project_values: [], project_attachments: [], collaborators: [], project_collaborators: [],
  expenses: [], documents: [], document_items: [], document_versions: [], counters: {},
};
const files = {};
const persist = () => sessionStorage.setItem(KEY, JSON.stringify(db));

const fmt = (k, y, n) => `${y}-${k}${String(n).padStart(4, '0')}`;
function nextSeq(kind, year) {
  const k = `${kind}:${year}`, s = db.company_settings[0];
  const start = { PQ: s.start_pq, INV: s.start_inv, DN: s.start_dn, RV: s.start_rv }[kind] || 1;
  db.counters[k] = db.counters[k] ? db.counters[k] + 1 : start;
  return db.counters[k];
}
function bump(kind, number) {
  const m = new RegExp(`^(\\d{4})-${kind}(\\d+)$`).exec(number || '');
  if (m) { const k = `${kind}:${m[1]}`; db.counters[k] = Math.max(db.counters[k] || 0, +m[2]); }
}
const D = {
  clients: () => ({ country: 'Bahrain', city: 'Manama' }),
  projects: () => ({ request_date: now().slice(0, 10), service_type: 'other', status: 'new' }),
  collaborators: () => ({ kind: 'collaborator', default_fee: 0, active: true }),
  project_collaborators: () => ({ fee: 0 }),
  expenses: () => ({ expense_date: now().slice(0, 10), payment_method: 'cash' }),
  documents: () => ({ doc_date: now().slice(0, 10), status: 'draft', terms: [], show_stamp: true, show_signature: true, show_prices: true, show_bank: false, subtotal: 0, total: 0, locked: false, client_country: 'Bahrain', client_city: 'Manama', updated_at: now() }),
  document_items: () => ({ position: 0, title: '', details: '', note: '', qty: 1 }),
};
function recalc(docId) {
  const d = db.documents.find((x) => x.id === docId);
  if (!d || d.type === 'RV') return;
  const t = db.document_items.filter((i) => i.document_id === docId).reduce((a, i) => a + Math.round(Number(i.qty) * Number(i.unit_price || 0) * 1000) / 1000, 0);
  d.subtotal = d.total = t;
}
function beforeWrite(table, row, old) {
  if (table === 'projects' && !old && !row.number) { const y = +String(row.request_date).slice(0, 4); row.number = fmt('PRJ', y, nextSeq('PRJ', y)); }
  if (table === 'expenses' && !old && !row.number) { const y = +String(row.expense_date).slice(0, 4); row.number = fmt('PV', y, nextSeq('PV', y)); }
  if (table === 'documents') {
    if (old && old.locked && row.locked !== false && JSON.stringify({ ...old, locked: 0 }) !== JSON.stringify({ ...row, locked: 0 }) && false) throw new Error('locked');
    const y = +String(row.doc_date).slice(0, 4);
    if (!row.number) row.number = fmt(row.type, y, nextSeq(row.type, y)); else bump(row.type, row.number);
    if (db.documents.some((d) => d.number === row.number && d.id !== row.id)) throw new Error('duplicate key value violates unique constraint "documents_number_key"');
    if (row.type === 'RV') {
      row.subtotal = row.total = Number(row.amount || 0);
      if (row.invoice_id) {
        const inv = db.documents.find((d) => d.id === row.invoice_id);
        const paid = db.documents.filter((d) => d.type === 'RV' && d.invoice_id === row.invoice_id && d.status !== 'cancelled' && d.id !== row.id).reduce((a, d) => a + Number(d.amount), 0);
        if (paid + Number(row.amount) > Number(inv.total) + 0.0005) throw new Error(`مبلغ السند (${row.amount}) يتجاوز المتبقي على الفاتورة (${inv.total - paid})`);
        if (!row.project_id) row.project_id = inv.project_id;
      }
    }
    row.updated_at = now();
  }
}
// العروض المحسوبة (نفس منطق SQL)
const sumBy = (arr, f) => arr.reduce((a, x) => a + Number(f(x) || 0), 0);
const VIEWS = {
  invoice_balances: () => db.documents.filter((d) => d.type === 'INV').map((i) => {
    const paid = sumBy(db.documents.filter((r) => r.type === 'RV' && r.status !== 'cancelled' && r.invoice_id === i.id), (r) => r.amount);
    return { id: i.id, number: i.number, doc_date: i.doc_date, client_id: i.client_id, client_name: i.client_name, project_id: i.project_id, total: i.total, paid, balance: i.total - paid, payment_status: i.status === 'cancelled' ? 'cancelled' : paid <= 0 ? 'unpaid' : paid + 0.0005 < i.total ? 'partial' : 'paid' };
  }),
  project_finance: () => db.projects.map((p) => {
    const v = Number(db.project_values.find((x) => x.project_id === p.id)?.agreed_value || 0);
    const inv = sumBy(db.documents.filter((d) => d.type === 'INV' && d.status !== 'cancelled' && d.project_id === p.id), (d) => d.total);
    const rvs = db.documents.filter((d) => d.type === 'RV' && d.status !== 'cancelled' && d.project_id === p.id);
    const col = sumBy(rvs, (d) => d.amount);
    const ex = db.expenses.filter((e) => e.project_id === p.id);
    const cat = (c) => sumBy(ex.filter((e) => e.category === c), (e) => e.amount);
    const other = sumBy(ex.filter((e) => e.category !== 'collaborator_fee'), (e) => e.amount);
    const fees = sumBy(db.project_collaborators.filter((x) => x.project_id === p.id), (x) => x.fee);
    const all = sumBy(ex, (e) => e.amount);
    return { project_id: p.id, number: p.number, name: p.name, client_id: p.client_id, status: p.status, request_date: p.request_date, execution_date: p.execution_date, agreed_value: v, invoiced: inv, collected: col, receivable: v - col,
      advance_collected: sumBy(rvs.filter((r) => r.payment_type === 'advance'), (r) => r.amount), partial_collected: sumBy(rvs.filter((r) => r.payment_type === 'partial'), (r) => r.amount), final_collected: sumBy(rvs.filter((r) => r.payment_type === 'final'), (r) => r.amount),
      other_expenses: other, equipment_expenses: cat('equipment_rental'), transport_expenses: cat('transport'), operational_expenses: cat('operational'), misc_expenses: cat('other'),
      collaborator_fees: fees, collaborator_paid: cat('collaborator_fee'), collaborator_due: fees - cat('collaborator_fee'), total_costs: other + fees, expected_profit: v - (other + fees), actual_profit: inv - (other + fees), cash_out: all, net_cash_flow: col - all };
  }),
  collaborator_balances: () => db.collaborators.map((c) => {
    const pcs = db.project_collaborators.filter((x) => x.collaborator_id === c.id);
    const due = sumBy(pcs, (x) => x.fee), paid = sumBy(db.expenses.filter((e) => e.category === 'collaborator_fee' && e.collaborator_id === c.id), (e) => e.amount);
    return { id: c.id, kind: c.kind, name: c.name, phone: c.phone, specialty: c.specialty, job_title: c.job_title, default_fee: c.default_fee, active: c.active, projects_count: new Set(pcs.map((x) => x.project_id)).size, total_due: due, total_paid: paid, remaining: due - paid };
  }),
};
const NUMERIC = ['agreed_value', 'fee', 'default_fee', 'amount', 'qty', 'unit_price', 'total', 'subtotal'];
const norm = (r) => { for (const k of NUMERIC) if (k in r && r[k] !== null && r[k] !== undefined) r[k] = Number(r[k]); return r; };

class B {
  constructor(t) { this.t = t; this.op = 'select'; this.f = []; this.o = []; }
  select() { if (this.op === 'select') this.op = 'select'; this.ret = true; return this; }
  insert(rows) { this.op = 'insert'; this.p = Array.isArray(rows) ? rows : [rows]; return this; }
  update(v) { this.op = 'update'; this.p = v; return this; }
  upsert(v, o) { this.op = 'upsert'; this.p = Array.isArray(v) ? v : [v]; this.key = o?.onConflict || 'id'; return this; }
  delete() { this.op = 'delete'; return this; }
  eq(k, v) { this.f.push((r) => r[k] === v || String(r[k]) === String(v)); return this; }
  neq(k, v) { this.f.push((r) => r[k] !== v); return this; }
  in(k, a) { this.f.push((r) => a.includes(r[k])); return this; }
  gte(k, v) { this.f.push((r) => r[k] >= v); return this; }
  lte(k, v) { this.f.push((r) => r[k] <= v); return this; }
  ilike(k, p) { const re = new RegExp('^' + p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*') + '$', 'i'); this.f.push((r) => re.test(r[k] || '')); return this; }
  or(s) { const parts = s.split(',').map((x) => { const [k, , ...v] = x.split('.'); const re = new RegExp('^' + v.join('.').replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*') + '$', 'i'); return (r) => re.test(r[k] || ''); }); this.f.push((r) => parts.some((p) => p(r))); return this; }
  order(k, o) { this.o.push([k, o?.ascending !== false]); return this; }
  limit(n) { this.l = n; return this; }
  single() { this.one = 'single'; return this; }
  maybeSingle() { this.one = 'maybe'; return this; }
  then(res, rej) { return Promise.resolve().then(() => this.exec()).then(res, rej); }
  rows() { return VIEWS[this.t] ? VIEWS[this.t]() : db[this.t]; }
  exec() {
    try {
      let out;
      const match = (r) => this.f.every((f) => f(r));
      if (this.op === 'select') {
        out = this.rows().filter(match);
        for (const [k, asc] of [...this.o].reverse()) out = [...out].sort((a, b) => ((a[k] ?? '') > (b[k] ?? '') ? 1 : (a[k] ?? '') < (b[k] ?? '') ? -1 : 0) * (asc ? 1 : -1));
        if (this.l) out = out.slice(0, this.l);
        out = out.map((r) => ({ ...r }));
      } else if (this.op === 'insert' || this.op === 'upsert') {
        out = this.p.map((r0) => {
          if (this.op === 'upsert') { const ex = db[this.t].find((x) => x[this.key] === r0[this.key]); if (ex) { Object.assign(ex, norm({ ...r0 })); return { ...ex }; } }
          const r = norm({ id: uid(), created_at: now(), ...(D[this.t]?.() || {}), ...r0 });
          if (this.t === 'project_values') delete r.id;
          beforeWrite(this.t, r, null);
          db[this.t].push(r);
          if (this.t === 'document_items') recalc(r.document_id);
          return { ...r };
        });
      } else if (this.op === 'update') {
        out = db[this.t].filter(match).map((r) => { const n = norm({ ...r, ...this.p }); beforeWrite(this.t, n, r); Object.assign(r, n); if (this.t === 'document_items') recalc(r.document_id); return { ...r }; });
      } else if (this.op === 'delete') {
        const del = db[this.t].filter(match);
        db[this.t] = db[this.t].filter((r) => !match(r));
        if (this.t === 'document_items') del.forEach((r) => recalc(r.document_id));
        if (this.t === 'documents') db.document_items = db.document_items.filter((i) => !del.some((d) => d.id === i.document_id));
        if (this.t === 'projects') { db.project_values = db.project_values.filter((v) => !del.some((d) => d.id === v.project_id)); db.project_collaborators = db.project_collaborators.filter((v) => !del.some((d) => d.id === v.project_id)); }
        out = del;
      }
      persist();
      if (this.one) { if (!out.length && this.one === 'single') return { data: null, error: { message: 'not found' } }; return { data: out[0] || null, error: null }; }
      return { data: out, error: null };
    } catch (e) { return { data: null, error: { message: e.message } }; }
  }
}

let session = { user: { id: ADMIN, email: 'admin@shutter.bh' }, access_token: 'mock' };
const listeners = new Set();
const mock = {
  from: (t) => new B(t),
  auth: {
    getSession: async () => ({ data: { session } }),
    onAuthStateChange: (cb) => { listeners.add(cb); return { data: { subscription: { unsubscribe: () => listeners.delete(cb) } } }; },
    signOut: async () => { session = null; listeners.forEach((l) => l('SIGNED_OUT', null)); return { error: null }; },
    signInWithPassword: async ({ email }) => { session = { user: { id: ADMIN, email }, access_token: 'mock' }; listeners.forEach((l) => l('SIGNED_IN', session)); return { data: { session }, error: null }; },
    signUp: async () => ({ data: { session: null }, error: null }),
    resetPasswordForEmail: async () => ({ error: null }),
    updateUser: async () => ({ data: {}, error: null }),
  },
  storage: {
    from: () => ({
      upload: async (path, file) => { files[path] = file; window.__uploads = (window.__uploads || []).concat(path); return { data: { path }, error: null }; },
      download: async (path) => (files[path] ? { data: files[path], error: null } : { data: null, error: { message: 'not found' } }),
      createSignedUrl: async (path) => (files[path] ? { data: { signedUrl: URL.createObjectURL(files[path]) }, error: null } : { data: null, error: { message: 'not found' } }),
      remove: async (paths) => { paths.forEach((p) => delete files[p]); return { error: null }; },
    }),
  },
};
window.__mockdb = () => db;
export default mock;
