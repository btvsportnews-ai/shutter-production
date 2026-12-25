import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/auth';
import { supabase, q, uploadFile, openFile, removeFile } from '../lib/supabase';
import { Page, Field, useRun, useLoad, Badge, ConfirmButton, useToast, Modal, Loader } from '../components/ui';
import { ExpenseForm } from './Receipts';
import { DOC_TYPES, DOC_STATUS, PAY_METHODS, PAY_TYPES, PAYMENT_STATUS, EXPENSE_CATS, EXPENSE_STATUS, money, num, today, uiDate, safeFileName } from '../lib/format';
import { buildDocument, docTotal } from '../docs/render';
import { documentPdf, downloadBlob, printDocument } from '../docs/pdf';
import { docTone } from './Documents';

const emptyItem = () => ({ title: '', details: '', note: '', qty: '1', unit_price: '' });
const blankItems = (items) => !items || items.every((i) => !i.title.trim() && !i.details.trim() && !i.note.trim() && !String(i.unit_price).trim());

// بنود مستند جديد من مشروع: تُنسخ كاملة (العنوان والتفاصيل والملاحظة والكمية والسعر) من آخر مستند مناسب في المشروع،
// وإن لم يوجد تُبنى من اسم المشروع ووصفه وقيمته
async function itemsFromProject(p, type, withValue) {
  const prefer = { PQ: [['PQ', ['cancelled']], ['INV', ['cancelled']]], INV: [['PQ', ['rejected', 'cancelled', 'expired']], ['INV', ['cancelled']], ['PQ', ['cancelled']]], DN: [['INV', ['cancelled']], ['PQ', ['rejected', 'cancelled', 'expired']], ['DN', ['cancelled']]] }[type] || [];
  const docs = prefer.length ? await q(supabase.from('documents').select('id,type,status,created_at').eq('project_id', p.id).order('created_at', { ascending: false })) : [];
  for (const [t, bad] of prefer) {
    const src = docs.find((x) => x.type === t && !bad.includes(x.status));
    if (!src) continue;
    const items = await q(supabase.from('document_items').select('*').eq('document_id', src.id).order('position'));
    if (!items.length) continue;
    return { items: items.map((i) => ({ title: i.title || '', details: i.details || '', note: i.note || '', qty: String(i.qty ?? '1'), qty_label: i.qty_label, unit_price: i.unit_price === null ? '' : String(i.unit_price) })), source: src };
  }
  let price = '';
  if (withValue && (type === 'PQ' || type === 'INV')) {
    const v = await q(supabase.from('project_values').select('agreed_value').eq('project_id', p.id).maybeSingle());
    if (v && Number(v.agreed_value) > 0) price = String(Number(v.agreed_value));
  }
  return { items: [{ ...emptyItem(), title: p.name || '', details: p.description || '', unit_price: price }], source: null };
}

function blankDoc(type, settings) {
  return {
    type, number: '', doc_date: today(), status: 'draft', client_id: null, client_name: '', client_country: 'Bahrain', client_city: 'Manama', project_id: null,
    source_document_id: null, invoice_id: null, terms: type === 'PQ' ? [...(settings?.default_terms || [])] : [],
    show_stamp: type !== 'INV', show_signature: type !== 'INV', show_prices: true, show_bank: type === 'INV',
    items: type === 'RV' ? [] : [emptyItem()],
    amount: '', payment_method: 'bank_transfer', payment_type: 'advance', cheque_no: '', bank_name: '', description: '', received_by: '', attachment_path: null, locked: false, invoice_ref: '',
  };
}

export default function DocumentEditor() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const { settings, brand, canView, canEdit, profile } = useApp();
  const nav = useNavigate();
  const toast = useToast();
  const [run, busy] = useRun();
  const [doc, setDoc] = useState(null);
  const [lists, setLists] = useState({ clients: [], projects: [], invoices: [] });
  const [versions, setVersions] = useState([]);
  const [invBal, setInvBal] = useState(null);
  const [linked, setLinked] = useState({ project: null, invoice: null });
  const [rvFile, setRvFile] = useState(null);
  const [err, setErr] = useState(null);
  const [pages, setPages] = useState(1);
  const itemsBox = useRef(null);
  const [drag, setDrag] = useState(null);

  // ---------- التحميل ----------
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        setErr(null);
        let d;
        if (id) {
          d = await q(supabase.from('documents').select('*').eq('id', id).single());
          const items = await q(supabase.from('document_items').select('*').eq('document_id', id).order('position'));
          d.items = items.map((i) => ({ ...i, qty: String(i.qty ?? ''), unit_price: i.unit_price === null ? '' : String(i.unit_price) }));
          d.amount = d.amount === null ? '' : String(d.amount);
          setVersions(await q(supabase.from('document_versions').select('id,version,pdf_path,issued_at').eq('document_id', id).order('version', { ascending: false })));
        } else {
          const type = ['PQ', 'INV', 'DN', 'RV'].includes(sp.get('type')) ? sp.get('type') : 'PQ';
          d = blankDoc(type, settings);
          const from = sp.get('from'), proj = sp.get('project'), inv = sp.get('invoice');
          if (from) {
            const src = await q(supabase.from('documents').select('*').eq('id', from).single());
            const items = await q(supabase.from('document_items').select('*').eq('document_id', from).order('position'));
            Object.assign(d, { client_id: src.client_id, client_name: src.client_name, client_country: src.client_country, client_city: src.client_city, project_id: src.project_id });
            if (type !== 'RV') d.items = items.length ? items.map((i) => ({ title: i.title, details: i.details, note: i.note, qty: String(i.qty), qty_label: i.qty_label, unit_price: i.unit_price === null ? '' : String(i.unit_price) })) : d.items;
            if (src.type === type) Object.assign(d, { terms: src.terms, show_stamp: src.show_stamp, show_signature: src.show_signature, show_prices: src.show_prices, show_bank: src.show_bank });
            if ((src.type === 'PQ' && type === 'INV') || (type === 'DN' && src.type !== 'DN')) d.source_document_id = src.id;
            if (src.type === 'INV' && type === 'RV') { d.invoice_id = src.id; }
          }
          if (proj) {
            const p = await q(supabase.from('projects').select('*').eq('id', proj).single());
            d.project_id = p.id;
            // مستند جديد من المشروع: ينسخ بنود آخر مستند في المشروع بتفاصيلها، أو اسم المشروع ووصفه وقيمته
            if (!from && type !== 'RV') {
              const r = await itemsFromProject(p, type, canView('finance'));
              d.items = r.items;
              if (r.source && r.source.type === 'PQ' && type === 'INV') d.source_document_id = r.source.id;
            }
            if (p.client_id) {
              const c = await q(supabase.from('clients').select('*').eq('id', p.client_id).maybeSingle());
              if (c) Object.assign(d, { client_id: c.id, client_name: c.name, client_country: c.country || '', client_city: c.city || '' });
            }
          }
          if (inv) {
            const i = await q(supabase.from('documents').select('*').eq('id', inv).single());
            Object.assign(d, { invoice_id: i.id, client_id: i.client_id, client_name: i.client_name, client_country: i.client_country, client_city: i.client_city, project_id: i.project_id });
          }
          if (d.invoice_id) {
            const b = await q(supabase.from('invoice_balances').select('*').eq('id', d.invoice_id).maybeSingle());
            if (b) { d.amount = String(Math.max(0, b.balance)); d.payment_type = Number(b.paid) > 0 ? (Number(b.balance) > 0 ? 'final' : 'partial') : 'advance'; }
          }
          if (type === 'RV') d.received_by = profile.full_name || '';
        }
        if (!alive) return;
        const [clients, projects] = await Promise.all([
          canView('clients') || canView('projects') ? q(supabase.from('clients').select('id,name,country,city').order('name')) : [],
          canView('projects') ? q(supabase.from('projects').select('id,number,name,client_id').order('created_at', { ascending: false })) : [],
        ]);
        const invoices = d.type === 'RV' && canView('doc_INV') ? await q(supabase.from('invoice_balances').select('*').order('doc_date', { ascending: false })) : [];
        if (!alive) return;
        setLists({ clients, projects, invoices });
        setDoc(d);
      } catch (e) { if (alive) setErr(e.message); }
    })();
    return () => { alive = false; };
  }, [id, sp.toString()]); // eslint-disable-line

  // أرقام المشروع والفاتورة لعرضها في سند القبض
  useEffect(() => {
    if (!doc) return;
    const project = lists.projects.find((p) => p.id === doc.project_id) || null;
    const invoice = lists.invoices.find((i) => i.id === doc.invoice_id) || null;
    setLinked({ project, invoice });
    setInvBal(invoice);
  }, [doc?.project_id, doc?.invoice_id, lists]); // eslint-disable-line

  const type = doc?.type;
  const editable = doc && canEdit('doc_' + type) && (!doc.locked || profile.role === 'admin');
  const renderDoc = useMemo(() => doc && ({ ...doc, project_number: linked.project?.number, invoice_number: linked.invoice?.number || doc.invoice_ref }), [doc, linked]);

  // ---------- المعاينة ----------
  const pv = useRef(), pvw = useRef();
  useEffect(() => {
    if (!renderDoc || !settings || !pv.current) return;
    const h = setTimeout(() => {
      setPages(buildDocument(pv.current, renderDoc, settings, brand));
      fit();
    }, 80);
    return () => clearTimeout(h);
  }, [renderDoc, settings, brand]); // eslint-disable-line
  const fit = () => {
    if (!pv.current || !pvw.current) return;
    const s = Math.min(1, pvw.current.clientWidth / 794);
    pv.current.style.transform = `scale(${s})`;
    pvw.current.style.height = `${pv.current.scrollHeight * s}px`;
  };
  useEffect(() => {
    if (!pvw.current) return;
    const ro = new ResizeObserver(fit); ro.observe(pvw.current);
    return () => ro.disconnect();
  }, [doc !== null]); // eslint-disable-line

  // رقم تلقائي للمستند الجديد (يُعرض دون حجز، ويُثبَّت عند الحفظ) ويمكن تعديله يدوياً
  const [autoNum, setAutoNum] = useState('');
  const docYear = doc?.doc_date ? String(doc.doc_date).slice(0, 4) : '';
  useEffect(() => {
    if (!doc || doc.id || !type) return;
    let live = true;
    supabase.rpc('peek_doc_number', { p_type: type, p_date: doc.doc_date || today() }).then(({ data }) => {
      if (!live || !data) return;
      setAutoNum(data);
      setDoc((d) => (d && !d.id && (!d.number.trim() || d.number === autoNum) ? { ...d, number: data } : d));
    });
    return () => { live = false; };
  }, [type, doc?.id, docYear]); // eslint-disable-line
  if (err) return <div className="error-box">{err}</div>;
  if (!doc) return <div className="loading">جارٍ التحميل…</div>;
  if (!canView('doc_' + type)) return <div className="empty">لا تملك صلاحية عرض {DOC_TYPES[type].plural}.</div>;

  const set = (k, v) => setDoc((d) => ({ ...d, [k]: v }));
  const setItem = (i, k, v) => setDoc((d) => ({ ...d, items: d.items.map((x, j) => (j === i ? { ...x, [k]: v } : x)) }));
  const startDrag = (i, e) => {
    e.preventDefault();
    const g = e.currentTarget; try { g.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    let sc = document.scrollingElement;
    for (let p = itemsBox.current?.parentElement; p; p = p.parentElement) { const s = getComputedStyle(p).overflowY; if ((s === 'auto' || s === 'scroll') && p.scrollHeight > p.clientHeight) { sc = p; break; } }
    let to = i; setDrag({ from: i, to: i });
    const mv = (ev) => {
      const its = [...itemsBox.current.querySelectorAll(':scope > .item')];
      let t = its.length;
      for (let j = 0; j < its.length; j++) { const r = its[j].getBoundingClientRect(); if (ev.clientY < r.top + r.height / 2) { t = j; break; } }
      to = t; setDrag({ from: i, to: t });
      const r = sc === document.scrollingElement ? { top: 0, bottom: window.innerHeight } : sc.getBoundingClientRect();
      if (ev.clientY < r.top + 60) sc.scrollTop -= 14; else if (ev.clientY > r.bottom - 60) sc.scrollTop += 14;
    };
    const up = () => {
      g.removeEventListener('pointermove', mv); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up);
      setDrag(null);
      const t = to > i ? to - 1 : to;
      if (t !== i) setDoc((d) => { const L = [...d.items]; const [x] = L.splice(i, 1); L.splice(t, 0, x); return { ...d, items: L }; });
    };
    g.addEventListener('pointermove', mv); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
  };
  const moveItem = (i, dir) => setDoc((d) => { const L = [...d.items]; const j = i + dir; if (j < 0 || j >= L.length) return d; [L[i], L[j]] = [L[j], L[i]]; return { ...d, items: L }; });
  const pickClient = (cid) => {
    const c = lists.clients.find((x) => x.id === cid);
    setDoc((d) => ({ ...d, client_id: cid || null, ...(c ? { client_name: c.name, client_country: c.country || '', client_city: c.city || '' } : {}), project_id: c && d.project_id && lists.projects.find((p) => p.id === d.project_id)?.client_id !== cid ? null : d.project_id }));
  };
  const pickInvoice = (iid) => {
    const i = lists.invoices.find((x) => x.id === iid);
    setDoc((d) => ({ ...d, invoice_id: iid || null, ...(i ? { client_id: i.client_id, client_name: i.client_name, project_id: i.project_id, amount: String(Math.max(0, i.balance)) } : {}) }));
  };

  // ---------- الحفظ ----------
  function validate() {
    if (!doc.client_name.trim()) return 'أدخل اسم العميل أو الجهة.';
    if (!doc.doc_date) return 'أدخل التاريخ.';
    if (type === 'RV') {
      if (num(doc.amount) <= 0) return 'أدخل المبلغ المستلم.';
      if (invBal && num(doc.amount) > Number(invBal.balance) + (doc.id && doc.invoice_id === invBal.id ? num(doc.total) : 0) + 0.0005 && profile.role !== 'admin') return `المبلغ أكبر من المتبقي على الفاتورة (${money(invBal.balance)} د.ب).`;
    } else if (!doc.items.some((i) => i.title.trim() || i.details.trim())) return 'أضف بنداً واحداً على الأقل.';
    return null;
  }
  async function save() {
    const v = validate(); if (v) throw new Error(v);
    let attachment = doc.attachment_path;
    if (rvFile) {
      attachment = `receipts/rv/${crypto.randomUUID?.() || Date.now()}-${rvFile.name.replace(/[^\w.\-]+/g, '_')}`;
      await uploadFile(attachment, rvFile);
      if (doc.attachment_path) await removeFile(doc.attachment_path);
    }
    const row = {
      type, doc_date: doc.doc_date, client_id: doc.client_id || null, client_name: doc.client_name.trim(), client_country: doc.client_country, client_city: doc.client_city,
      project_id: doc.project_id || null, source_document_id: doc.source_document_id || null, invoice_id: doc.invoice_id || null,
      terms: (doc.terms || []).map((x) => String(x).trim()).filter(Boolean),
      show_stamp: doc.show_stamp, show_signature: doc.show_signature, show_prices: doc.show_prices, show_bank: doc.show_bank,
      amount: type === 'RV' ? num(doc.amount) : null, payment_method: type === 'RV' ? doc.payment_method : null, payment_type: type === 'RV' ? doc.payment_type : null,
      cheque_no: type === 'RV' ? doc.cheque_no : null, bank_name: type === 'RV' ? doc.bank_name : null, invoice_ref: type === 'RV' && !doc.invoice_id ? (doc.invoice_ref || '').trim() || null : null, description: doc.description || null, received_by: doc.received_by || null, attachment_path: attachment,
    };
    if (doc.number.trim() && (doc.id || doc.number.trim() !== autoNum)) row.number = doc.number.trim();
    const saved = doc.id ? await q(supabase.from('documents').update(row).eq('id', doc.id).select().single())
      : await q(supabase.from('documents').insert(row).select().single());
    if (type !== 'RV') {
      if (doc.id) await q(supabase.from('document_items').delete().eq('document_id', saved.id));
      const items = doc.items.filter((i) => i.title.trim() || i.details.trim() || i.note.trim()).map((i, k) => ({ document_id: saved.id, position: k, title: i.title, details: i.details, note: i.note, qty: num(i.qty), qty_label: i.qty_label || null, unit_price: i.unit_price === '' ? null : num(i.unit_price) }));
      if (items.length) await q(supabase.from('document_items').insert(items));
    }
    setRvFile(null);
    const full = { ...doc, ...saved, amount: saved.amount === null ? '' : String(saved.amount), attachment_path: attachment };
    setDoc(full);
    if (!doc.id) nav(`/documents/${saved.id}`, { replace: true });
    return full;
  }

  async function issue() {
    const d = await save();
    const rd = { ...d, project_number: linked.project?.number, invoice_number: linked.invoice?.number || d.invoice_ref };
    const blob = await documentPdf(rd, settings, brand);
    const n = (versions[0]?.version || 0) + 1;
    const path = `documents/${type}/${d.number}-v${n}.pdf`;
    await uploadFile(path, blob, 'application/pdf');
    const { items, ...snap } = rd;
    await q(supabase.from('document_versions').insert({ document_id: d.id, version: n, pdf_path: path, snapshot: { ...snap, items, settings } }));
    const status = d.status === 'draft' ? (type === 'PQ' ? 'sent' : 'issued') : d.status;
    const upd = await q(supabase.from('documents').update({ pdf_path: path, issued_at: new Date().toISOString(), status }).eq('id', d.id).select().single());
    setDoc((x) => ({ ...x, ...upd, amount: x.amount }));
    setVersions((v) => [{ id: Math.random(), version: n, pdf_path: path, issued_at: new Date().toISOString() }, ...v]);
    downloadBlob(blob, `${safeFileName(`${d.number} ${d.client_name}`)}.pdf`);
  }
  const pickProject = (pid) => {
    set('project_id', pid);
    if (!pid || doc.id || type === 'RV' || !blankItems(doc.items)) return;
    run(async () => {
      const p = await q(supabase.from('projects').select('*').eq('id', pid).single());
      const r = await itemsFromProject(p, type, canView('finance'));
      setDoc((d) => (d.project_id === pid && blankItems(d.items) ? { ...d, items: r.items, source_document_id: r.source && r.source.type === 'PQ' && type === 'INV' ? r.source.id : d.source_document_id } : d));
    });
  };
  const removeDoc = () => run(async () => {
    if (type === 'INV') {
      const rv = await q(supabase.from('documents').select('id').eq('type', 'RV').eq('invoice_id', doc.id).neq('status', 'cancelled'));
      if (rv.length) throw new Error(`لا يمكن حذف هذه الفاتورة لأن عليها ${rv.length === 1 ? 'سند قبض' : rv.length + ' سندات قبض'}. احذف السندات أو ألغِها أولاً.`);
    }
    await q(supabase.from('documents').delete().eq('id', doc.id));
    for (const p of new Set([doc.attachment_path, doc.pdf_path, ...versions.map((v) => v.pdf_path)].filter(Boolean))) { try { await removeFile(p); } catch { /* يبقى الملف إن تعذّر حذفه */ } }
    nav(`/documents?type=${type}`);
  }, 'تم حذف المستند.');
  const setStatus = (s) => run(async () => { const u = await q(supabase.from('documents').update({ status: s }).eq('id', doc.id).select().single()); setDoc((x) => ({ ...x, ...u, amount: x.amount })); }, 'تم تحديث الحالة.');
  const setLock = (l) => run(async () => { const u = await q(supabase.from('documents').update({ locked: l }).eq('id', doc.id).select().single()); setDoc((x) => ({ ...x, ...u, amount: x.amount })); }, l ? 'تم قفل المستند.' : 'تم فتح المستند للتعديل.');

  const clientProjects = lists.projects.filter((p) => !doc.client_id || p.client_id === doc.client_id);
  const T = DOC_TYPES[type];
  const dis = !editable;
  const total = docTotal(doc);

  return (
    <Page title={doc.id ? `${T.ar} ${doc.number}` : `${T.ar} جديد`}
      sub={doc.id ? <span className="row"><Badge tone={docTone[doc.status]}>{DOC_STATUS[doc.status]}</Badge>{doc.locked && <Badge>مقفل</Badge>}{invBal && type === 'INV' ? null : null}</span> : 'المعاينة على اليسار تتحدث مع كل تعديل'}
      actions={<Link className="btn" to={`/documents?type=${type}`}>كل {T.plural}</Link>}>
      {type === 'INV' && doc.id && <InvoicePay id={doc.id} canRV={canEdit('doc_RV')} />}
      <div className="editor">
        <div className="editor-form">
          {type === 'PQ' && <ApprovalCard doc={doc} can={canEdit('doc_PQ') && editable} setStatus={setStatus} busy={busy} />}
          <div className="card">
            <h2>البيانات الأساسية</h2>
            <div className="g2">
              <Field label={`رقم ${T.ar} (يُعدَّل يدوياً)`} hint={doc.id ? 'غيّره ثم اضغط حفظ أو إصدار' : autoNum && doc.number === autoNum ? 'رقم تلقائي — يمكنك تغييره' : 'اكتب الرقم الذي تريده، أو اتركه فارغاً للترقيم التلقائي'}><input value={doc.number} onChange={(e) => set('number', e.target.value)} dir="ltr" disabled={dis} placeholder={`${today().slice(0, 4)}-${type}0001`} /></Field>
              <Field label="التاريخ"><input type="date" value={doc.doc_date} onChange={(e) => set('doc_date', e.target.value)} disabled={dis} /></Field>
            </div>
            {type === 'RV' && lists.invoices.length > 0 && (
              <Field label="الفاتورة المرتبطة (اختياري)">
                <select value={doc.invoice_id || ''} onChange={(e) => pickInvoice(e.target.value)} disabled={dis}>
                  <option value="">— بدون فاتورة —</option>
                  {lists.invoices.filter((i) => i.payment_status !== 'paid' || i.id === doc.invoice_id).map((i) => <option key={i.id} value={i.id}>{i.number} — {i.client_name} — متبقي {money(i.balance)}</option>)}
                </select>
              </Field>
            )}
            {type === 'RV' && !doc.invoice_id && (
              <Field label="رقم الفاتورة (يدوي)" hint="لفاتورة غير مسجلة في النظام. يظهر في السند كما تكتبه"><input value={doc.invoice_ref || ''} onChange={(e) => set('invoice_ref', e.target.value)} dir="ltr" disabled={dis} placeholder="2025-INV0205" /></Field>
            )}
            {lists.clients.length > 0 && (
              <Field label="العميل من القائمة"><select value={doc.client_id || ''} onChange={(e) => pickClient(e.target.value)} disabled={dis}><option value="">— كتابة يدوية —</option>{lists.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            )}
            <Field label={type === 'RV' ? 'اسم العميل / الجهة الدافعة *' : 'اسم العميل / الجهة كما يظهر في المستند *'}><input value={doc.client_name} onChange={(e) => set('client_name', e.target.value)} disabled={dis} /></Field>
            <div className="g2">
              <Field label="الدولة"><input value={doc.client_country || ''} onChange={(e) => set('client_country', e.target.value)} disabled={dis} /></Field>
              <Field label="المدينة"><input value={doc.client_city || ''} onChange={(e) => set('client_city', e.target.value)} disabled={dis} /></Field>
            </div>
            {canView('projects') && (
              <Field label="المشروع المرتبط"><select value={doc.project_id || ''} onChange={(e) => pickProject(e.target.value || null)} disabled={dis}><option value="">— بدون مشروع —</option>{clientProjects.map((p) => <option key={p.id} value={p.id}>{p.number} — {p.name}</option>)}</select></Field>
            )}
            {type === 'INV' && <QuoteLink doc={doc} disabled={dis} onPick={(x) => setDoc((d) => ({ ...d, source_document_id: x?.id || null, project_id: d.project_id || x?.project_id || null }))} />}
            {type === 'INV' && doc.source_document_id && <QuoteHasInvoice doc={doc} />}
          </div>

          {type === 'RV' ? (
            <div className="card">
              <h2>بيانات الدفعة</h2>
              <div className="g2">
                <Field label="المبلغ المستلم (د.ب) *"><input value={doc.amount} onChange={(e) => set('amount', e.target.value)} inputMode="decimal" dir="ltr" disabled={dis} /></Field>
                <Field label="نوع الدفعة"><select value={doc.payment_type} onChange={(e) => set('payment_type', e.target.value)} disabled={dis}>{Object.entries(PAY_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
                <Field label="طريقة الدفع"><select value={doc.payment_method} onChange={(e) => set('payment_method', e.target.value)} disabled={dis}>{Object.entries(PAY_METHODS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
                {doc.payment_method === 'cheque' && <Field label="رقم الشيك"><input value={doc.cheque_no || ''} onChange={(e) => set('cheque_no', e.target.value)} dir="ltr" disabled={dis} /></Field>}
                {['cheque', 'bank_transfer'].includes(doc.payment_method) && <Field label="البنك"><input value={doc.bank_name || ''} onChange={(e) => set('bank_name', e.target.value)} disabled={dis} /></Field>}
              </div>
              <Field label="سبب الدفع / الوصف"><textarea value={doc.description || ''} onChange={(e) => set('description', e.target.value)} disabled={dis} placeholder="مثال: Down payment for National Day video production" /></Field>
              <Field label="اسم مستلم المبلغ"><input value={doc.received_by || ''} onChange={(e) => set('received_by', e.target.value)} disabled={dis} /></Field>
              <Field label="صورة أو PDF للإيصال الأصلي (اختياري)"><input type="file" accept="image/*,application/pdf" onChange={(e) => setRvFile(e.target.files[0] || null)} disabled={dis} /></Field>
              {doc.attachment_path && <button className="btn sm" onClick={() => run(() => openFile(doc.attachment_path))}>عرض الإيصال المرفق</button>}
              {invBal && <p className="note" style={{ marginBottom: 0 }}>الفاتورة {invBal.number}: الإجمالي {money(invBal.total)} — المحصّل {money(invBal.paid)} — المتبقي {money(invBal.balance)} د.ب</p>}
            </div>
          ) : (
            <div className="card">
              <h2>البنود</h2>
              {!dis && doc.items.length > 1 && <p className="note" style={{ marginTop: 0 }}>لتغيير الترتيب: اسحب البند من زر ⠿ لأعلى أو لأسفل، أو استخدم الأسهم.</p>}
              <div ref={itemsBox}>
              {doc.items.map((it, i) => (
                <div className={'item' + (drag && drag.from === i ? ' drag' : '') + (drag && drag.to === i && drag.from !== i ? ' dropb' : '') + (drag && drag.to === doc.items.length && i === doc.items.length - 1 && drag.from !== i ? ' dropa' : '')} key={i}>
                  <div className="item-head">{!dis && doc.items.length > 1 && <button type="button" className="grip" onPointerDown={(e) => startDrag(i, e)} aria-label="اسحب لتغيير ترتيب البند" title="اسحب لأعلى أو لأسفل">⠿</button>}<span>البند {String(i + 1).padStart(3, '0')}{it.title ? ' — ' + it.title : ''}</span>
                    {!dis && <><button onClick={() => moveItem(i, -1)} aria-label="للأعلى">↑</button><button onClick={() => moveItem(i, 1)} aria-label="للأسفل">↓</button><button onClick={() => setDoc((d) => ({ ...d, items: d.items.length > 1 ? d.items.filter((_, j) => j !== i) : [emptyItem()] }))} aria-label="حذف">✕</button></>}
                  </div>
                  <Field label="عنوان الخدمة"><input value={it.title} onChange={(e) => setItem(i, 'title', e.target.value)} disabled={dis} placeholder="Short Video" /></Field>
                  <Field label="التفاصيل (سطر لكل تفصيل)"><textarea value={it.details} onChange={(e) => setItem(i, 'details', e.target.value)} disabled={dis} rows={3} placeholder={'Editing\nMusic\nColor Correction'} /></Field>
                  <Field label="ملاحظة (اختياري)"><input value={it.note} onChange={(e) => setItem(i, 'note', e.target.value)} disabled={dis} /></Field>
                  <div className="g2">
                    <Field label="الكمية / الوحدة"><input value={it.qty} onChange={(e) => setItem(i, 'qty', e.target.value)} inputMode="decimal" dir="ltr" disabled={dis} /></Field>
                    <Field label="سعر الوحدة (د.ب)"><input value={it.unit_price} onChange={(e) => setItem(i, 'unit_price', e.target.value)} inputMode="decimal" dir="ltr" disabled={dis} /></Field>
                  </div>
                </div>
              ))}
              </div>
              {!dis && <button className="btn" style={{ width: '100%', borderStyle: 'dashed' }} onClick={() => setDoc((d) => ({ ...d, items: [...d.items, emptyItem()] }))}>+ إضافة بند</button>}
              <p style={{ margin: '10px 0 0', fontWeight: 800 }}>الإجمالي: <span className="num">{money(total)} د.ب</span></p>
            </div>
          )}

          {type === 'PQ' && (
            <div className="card">
              <h2>الشروط والأحكام</h2>
              <textarea dir="ltr" rows={6} value={(doc.terms || []).join('\n')} onChange={(e) => set('terms', e.target.value.split('\n'))} disabled={dis} />
              <p className="muted" style={{ fontSize: 13, margin: '6px 0 0' }}>كل سطر شرط مستقل. التعديل هنا لهذا العرض فقط، والشروط الافتراضية في الإعدادات. مدة الصلاحية ضمن الشروط (افتراضياً ثلاثة أسابيع).</p>
            </div>
          )}

          <div className="card">
            <h2>الإظهار في المستند</h2>
            <label className="chk"><input type="checkbox" checked={doc.show_stamp} onChange={(e) => set('show_stamp', e.target.checked)} disabled={dis} /> الختم</label>
            <label className="chk"><input type="checkbox" checked={doc.show_signature} onChange={(e) => set('show_signature', e.target.checked)} disabled={dis} /> التوقيع</label>
            {type === 'DN' && <label className="chk"><input type="checkbox" checked={doc.show_prices} onChange={(e) => set('show_prices', e.target.checked)} disabled={dis} /> الأسعار والإجماليات</label>}
            {type === 'INV' && <label className="chk"><input type="checkbox" checked={doc.show_bank} onChange={(e) => set('show_bank', e.target.checked)} disabled={dis} /> بيانات الحساب البنكي</label>}
          </div>

          {doc.id && (
            <div className="card">
              <h2>إجراءات</h2>
              <div className="row">
                {type === 'PQ' && canEdit('doc_PQ') && <>
                  {doc.status !== 'expired' && <button className="btn sm" onClick={() => setStatus('expired')}>منتهي الصلاحية</button>}
                </>}
                {type === 'PQ' && canView('doc_INV') && <QuoteInvoice doc={doc} canLink={canEdit('doc_INV')} />}
                {['PQ', 'INV'].includes(type) && canEdit('doc_DN') && <Link className="btn sm" to={`/documents/new?type=DN&from=${doc.id}`}>إنشاء إشعار تسليم</Link>}
                {type === 'INV' && canEdit('doc_RV') && <Link className="btn sm dark" to={`/documents/new?type=RV&invoice=${doc.id}`}>تسجيل دفعة (سند قبض)</Link>}
                {canEdit('doc_' + type) && <Link className="btn sm" to={`/documents/new?type=${type}&from=${doc.id}`}>نسخ كمستند جديد</Link>}
                {editable && doc.status !== 'cancelled' && <ConfirmButton className="btn sm danger" confirmText="تأكيد الإلغاء؟" onConfirm={() => setStatus('cancelled')}>إلغاء المستند</ConfirmButton>}
                {editable && doc.status === 'cancelled' && <ConfirmButton className="btn sm dark" confirmText="تأكيد إرجاع المستند؟" onConfirm={() => setStatus(doc.status_before_cancel || (doc.issued_at ? (type === 'PQ' ? 'sent' : 'issued') : 'draft'))}>إرجاع الإلغاء</ConfirmButton>}
                {profile.role === 'admin' && <button className="btn sm" onClick={() => setLock(!doc.locked)}>{doc.locked ? 'فتح القفل' : 'قفل المستند'}</button>}
                {editable && <ConfirmButton confirmText="تأكيد الحذف النهائي؟" onConfirm={removeDoc}>حذف المستند</ConfirmButton>}
              </div>
              {versions.length > 0 && <>
                <h3>النسخ الصادرة</h3>
                <ul className="list-plain">{versions.map((v) => <li key={v.id}><span>النسخة {v.version} — {uiDate(v.issued_at?.slice(0, 10))}</span>{v.pdf_path && <button className="btn sm" onClick={() => run(() => openFile(v.pdf_path))}>فتح PDF</button>}</li>)}</ul>
              </>}
            </div>
          )}

          {type === 'PQ' && doc.id && canView('finance') && <QuoteFinance doc={doc} />}

          <div className="editor-acts">
            {editable && <button className="btn pri" disabled={busy} onClick={() => run(issue, 'تم الإصدار وحفظ نسخة PDF في النظام.')}>{busy ? 'لحظة…' : 'حفظ وإصدار PDF'}</button>}
            {editable && <button className="btn dark" disabled={busy} onClick={() => run(save, 'تم الحفظ.')}>حفظ</button>}
            <button className="btn" disabled={busy} onClick={() => run(async () => { const d = editable ? await save() : doc; await printDocument({ ...d, project_number: linked.project?.number, invoice_number: linked.invoice?.number || d.invoice_ref }, settings, brand); })}>طباعة A4</button>
            {!editable && doc.pdf_path && <button className="btn" onClick={() => run(() => openFile(doc.pdf_path))}>فتح آخر PDF</button>}
          </div>
          {!editable && <p className="note warn">{doc.locked ? 'هذا المستند مقفل، ولا يعدّله إلا مدير النظام.' : 'لديك صلاحية العرض فقط.'}</p>}
        </div>

        <div className="preview-wrap">
          <div className="pages-info">{pages === 1 ? 'صفحة واحدة A4' : `${pages} صفحات A4`}</div>
          <div className="preview" ref={pvw} aria-label="معاينة المستند"><div className="preview-inner" ref={pv} /></div>
        </div>
      </div>
    </Page>
  );
}

function InvoicePay({ id, canRV }) {
  const [b, setB] = useState(null);
  useEffect(() => { supabase.from('invoice_balances').select('*').eq('id', id).maybeSingle().then(({ data }) => setB(data)); }, [id]);
  if (!b) return null;
  return (
    <div className="note" style={{ marginBottom: 14, display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
      <b>{PAYMENT_STATUS[b.payment_status]}</b>
      <span>الإجمالي <span className="num">{money(b.total)}</span></span>
      <span>المحصّل <span className="num">{money(b.paid)}</span></span>
      <span>المتبقي <span className="num">{money(b.balance)}</span> د.ب</span>
      {canRV && Number(b.balance) > 0 && <Link className="btn sm" to={`/documents/new?type=RV&invoice=${id}`}>تسجيل دفعة</Link>}
    </div>
  );
}

// ربط الفاتورة بعرض السعر الذي صدرت عنه (لحساب مالية العرض)
function QuoteLink({ doc, disabled, onPick }) {
  const st = useLoad(() => q(supabase.from('documents').select('id,number,client_id,client_name,status,project_id,total').eq('type', 'PQ').order('created_at', { ascending: false })), []);
  const list = (st.data || [])
    .filter((x) => x.id === doc.source_document_id || (!['cancelled', 'rejected'].includes(x.status) && (!doc.client_id || !x.client_id || x.client_id === doc.client_id)))
    .sort((a, b) => (b.status === 'approved') - (a.status === 'approved'));
  return (
    <Field label="عرض السعر المرتبط" hint="تُحسب الفاتورة وتحصيلها ضمن مالية هذا العرض">
      <select value={doc.source_document_id || ''} onChange={(e) => onPick(list.find((x) => x.id === e.target.value) || null)} disabled={disabled}>
        <option value="">— بدون عرض سعر —</option>
        {list.map((x) => <option key={x.id} value={x.id}>{x.number} — {x.client_name} — {money(x.total)} د.ب{x.status === 'approved' ? ' (معتمد)' : ''}</option>)}
      </select>
    </Field>
  );
}

// مالية عرض السعر: القيمة والفواتير والتحصيل والمصروفات والربح (يُحتسب فقط إذا كان العرض معتمداً)
function QuoteFinance({ doc }) {
  const { canEdit } = useApp();
  const [exp, setExp] = useState(null);
  const st = useLoad(async () => {
    const [f, ex, inv] = await Promise.all([
      q(supabase.from('quotation_finance').select('*').eq('quotation_id', doc.id)),
      q(supabase.from('expenses').select('*').eq('quotation_id', doc.id).order('expense_date', { ascending: false })),
      q(supabase.from('documents').select('id,number,total,status').eq('type', 'INV').eq('source_document_id', doc.id)),
    ]);
    return { f: f[0], ex, inv: inv.filter((x) => x.status !== 'cancelled') };
  }, [doc.id, doc.status, doc.total]);
  const d = st.data, f = d?.f;
  const Row = ({ l, v, b, tone }) => <li><span>{l}</span><b className="num" style={{ fontWeight: b ? 700 : 500, color: tone }}>{money(v)} د.ب</b></li>;
  return (
    <div className="card">
      <div className="card-head"><h2>مالية عرض السعر</h2>{canEdit('finance') && <button className="btn sm" onClick={() => setExp({})}>+ مصروف لهذا العرض</button>}</div>
      {doc.status === 'approved'
        ? <p className="note" style={{ marginTop: 0 }}>العرض معتمد، ويُحتسب في أرقام المالية.</p>
        : <p className="note warn" style={{ marginTop: 0 }}>العرض غير معتمد ({DOC_STATUS[doc.status]})، فلا يُحتسب في أرقام المالية. اضغط «اعتماد العرض» عند موافقة العميل.</p>}
      {f && (
        <ul className="list-plain">
          <Row l="قيمة العرض" v={f.value} />
          <Row l={`الفواتير الصادرة منه (${f.invoices})`} v={f.invoiced} />
          <Row l="المحصّل" v={f.collected} tone="var(--ok)" />
          <Row l="المتبقي على العميل" v={f.receivable} />
          <Row l={`المصروفات${Number(f.pending_costs) ? ` (منها ${money(f.pending_costs)} قيد الدفع)` : ''}`} v={f.costs} tone="var(--bad)" />
          <Row l="صافي الربح (المحصّل − المصروفات)" v={f.profit} b />
          <Row l="الربح المتوقع (القيمة − المصروفات)" v={f.expected_profit} />
        </ul>
      )}
      {d?.inv.length > 0 && <><h3>الفواتير</h3><ul className="list-plain">{d.inv.map((x) => <li key={x.id}><Link to={`/documents/${x.id}`}><span className="num">{x.number}</span></Link><span className="num">{money(x.total)}</span></li>)}</ul></>}
      {d?.ex.length > 0 && <><h3>المصروفات</h3><ul className="list-plain">{d.ex.map((e) => (
        <li key={e.id} style={{ cursor: canEdit('finance') ? 'pointer' : 'default' }} onClick={() => canEdit('finance') && setExp(e)}>
          <span><span className="num">{e.number}</span> — {e.payee || EXPENSE_CATS[e.category]}{e.status === 'pending' && <Badge tone="gold"> {EXPENSE_STATUS.pending}</Badge>}</span><span className="num">{money(e.amount)}</span>
        </li>))}</ul></>}
      {exp && <ExpenseForm expense={exp.id ? exp : null} defaults={{ quotation_id: doc.id, project_id: doc.project_id || '' }} onClose={() => setExp(null)} onSaved={() => { setExp(null); st.reload(); }} />}
    </div>
  );
}

// اعتماد عرض السعر بشكل واضح: العرض المعتمد فقط يُحتسب في المالية
const APPROVAL = [
  ['approved', '✓ معتمد', 'ok'],
  ['sent', 'بانتظار رد العميل', 'info'],
  ['rejected', '✗ مرفوض', 'bad'],
  ['expired', 'منتهي الصلاحية', 'warn'],
];
function ApprovalCard({ doc, can, setStatus, busy }) {
  const s = doc.status;
  const tone = { approved: 'ok', rejected: 'bad', cancelled: 'bad', expired: 'warn', sent: 'info' }[s] || '';
  return (
    <div className={`card approval ${tone}`}>
      <div className="approval-head">
        <div>
          <h2 style={{ margin: 0 }}>اعتماد العرض</h2>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>العرض <b>المعتمد</b> فقط يُحتسب في المالية. المرفوض والمنتهي والملغى لا يُحتسب.</p>
        </div>
        <span className={`approval-state ${tone}`}>{s === 'approved' ? '✓ ' : ''}{DOC_STATUS[s]}</span>
      </div>
      {!doc.id ? <p className="note" style={{ margin: '12px 0 0' }}>احفظ العرض أولاً، ثم اعتمده من هنا.</p>
        : s === 'cancelled' ? <p className="note warn" style={{ margin: '12px 0 0' }}>العرض ملغى. لإرجاعه استخدم «إرجاع الإلغاء» من قسم الإجراءات.</p>
          : (
            <div className="approval-btns" role="radiogroup" aria-label="حالة اعتماد العرض">
              {APPROVAL.map(([k, l, t]) => (
                <button key={k} type="button" role="radio" aria-checked={s === k} className={`ap-btn ${t}${s === k ? ' on' : ''}`} disabled={!can || busy || s === k} onClick={() => setStatus(k)}>{l}</button>
              ))}
            </div>
          )}
    </div>
  );
}

// فاتورة واحدة لكل عرض سعر: يعرض الفاتورة المرتبطة، أو يحوّل العرض إلى فاتورة، أو يربط فاتورة موجودة (تحلّ محل القديمة)
function QuoteInvoice({ doc, canLink }) {
  const [open, setOpen] = useState(false);
  const st = useLoad(() => q(supabase.from('documents').select('id,number,total,status').eq('type', 'INV').eq('source_document_id', doc.id)).then((r) => r.filter((x) => x.status !== 'cancelled')), [doc.id, open]);
  const inv = st.data?.[0];
  return (
    <>
      {inv
        ? <Link className="btn sm dark" to={`/documents/${inv.id}`}>الفاتورة المرتبطة: <span className="num">{inv.number}</span></Link>
        : canLink && <Link className="btn sm dark" to={`/documents/new?type=INV&from=${doc.id}`}>تحويل إلى فاتورة</Link>}
      {canLink && <button className="btn sm" onClick={() => setOpen(true)}>{inv ? 'استبدال بفاتورة أخرى' : 'ربط فاتورة موجودة'}</button>}
      {open && <LinkInvoice doc={doc} current={inv} onClose={() => setOpen(false)} />}
    </>
  );
}

function LinkInvoice({ doc, current, onClose }) {
  const [run, busy] = useRun();
  const [search, setSearch] = useState('');
  const st = useLoad(async () => {
    const [inv, pqs] = await Promise.all([
      q(supabase.from('documents').select('id,number,doc_date,client_id,client_name,total,status,source_document_id,project_id').eq('type', 'INV').order('doc_date', { ascending: false })),
      q(supabase.from('documents').select('id,number').eq('type', 'PQ')),
    ]);
    const pm = Object.fromEntries(pqs.map((x) => [x.id, x.number]));
    return inv.filter((x) => x.status !== 'cancelled' && x.id !== current?.id).map((x) => ({ ...x, pq: pm[x.source_document_id] }));
  }, []);
  const same = (x) => (doc.client_id && x.client_id === doc.client_id) || (x.client_name || '').trim() === (doc.client_name || '').trim();
  const match = (x) => Math.abs(Number(x.total) - Number(doc.total)) < 0.0005;
  const s = search.trim().toLowerCase();
  const rows = (st.data || []).filter((x) => !s || `${x.number} ${x.client_name}`.toLowerCase().includes(s))
    .sort((a, b) => (same(b) + match(b)) - (same(a) + match(a)));
  const link = (x) => run(async () => {
    const upd = { source_document_id: doc.id };
    if (!x.project_id && doc.project_id) upd.project_id = doc.project_id;
    if (!x.client_id && doc.client_id) upd.client_id = doc.client_id;
    await q(supabase.from('documents').update(upd).eq('id', x.id));
    onClose();
  }, current ? `تم ربط ${x.number} بدلاً من ${current.number}.` : `تم ربط الفاتورة ${x.number} بالعرض.`);
  return (
    <Modal wide title={`ربط فاتورة بالعرض ${doc.number}`} onClose={onClose} footer={<button className="btn" onClick={onClose}>إغلاق</button>}>
      <p className="note" style={{ marginTop: 0 }}>لكل عرض سعر فاتورة واحدة فقط.{current ? <> الفاتورة المرتبطة حالياً <b className="num">{current.number}</b> سيُفك ربطها (ولا تُحذف) وتحلّ الفاتورة التي تختارها مكانها.</> : ' اختر الفاتورة التي صدرت لهذا العرض بدلاً من إنشاء فاتورة جديدة.'}</p>
      <Field label="بحث"><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="رقم الفاتورة أو اسم العميل" /></Field>
      <Loader state={st}>
        {rows.length ? (
          <div className="table-wrap" style={{ marginTop: 10 }}>
            <table className="tbl">
              <thead><tr><th>الفاتورة</th><th>التاريخ</th><th>العميل</th><th className="n">المبلغ</th><th>مرتبطة حالياً بـ</th><th /></tr></thead>
              <tbody>{rows.map((x) => (
                <tr key={x.id}>
                  <td data-l="الفاتورة"><span className="num">{x.number}</span>{same(x) && match(x) && <> <Badge tone="ok">مطابقة</Badge></>}</td>
                  <td data-l="التاريخ">{uiDate(x.doc_date)}</td>
                  <td data-l="العميل">{x.client_name}</td>
                  <td className="n" data-l="المبلغ">{money(x.total)}</td>
                  <td data-l="مرتبطة بـ">{x.pq ? <span className="num">{x.pq}</span> : '—'}</td>
                  <td><button className="btn sm pri" disabled={busy} onClick={() => link(x)}>ربط</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <p className="muted">لا توجد فواتير أخرى.</p>}
      </Loader>
    </Modal>
  );
}

// تنبيه في الفاتورة: العرض المختار له فاتورة أخرى، وحفظ هذه سيستبدلها
function QuoteHasInvoice({ doc }) {
  const st = useLoad(() => q(supabase.from('documents').select('id,number,status').eq('type', 'INV').eq('source_document_id', doc.source_document_id)).then((r) => r.filter((x) => x.status !== 'cancelled' && x.id !== doc.id)), [doc.source_document_id, doc.id]);
  const other = st.data?.[0];
  if (!other) return null;
  return <p className="note warn" style={{ margin: '0 0 12px' }}>هذا العرض مرتبط بالفاتورة <Link to={`/documents/${other.id}`}><b className="num">{other.number}</b></Link>. لكل عرض فاتورة واحدة، فإذا حفظت هذه الفاتورة ستحلّ محلها في الربط (ولا تُحذف القديمة). إن كانت القديمة هي الصحيحة فافتحها بدلاً من إنشاء فاتورة جديدة.</p>;
}
