import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../lib/auth';
import { supabase, q, uploadFile, openFile, removeFile } from '../lib/supabase';
import { Page, Loader, useLoad, Table, Modal, Field, useRun, Search, Tabs, ConfirmButton, Badge } from '../components/ui';
import { EXPENSE_CATS, PAY_METHODS, PAY_TYPES, DOC_STATUS, money, uiDate, today, num } from '../lib/format';

export function ExpenseForm({ expense, defaults = {}, onClose, onSaved }) {
  const [f, setF] = useState(expense || { project_id: '', category: 'operational', collaborator_id: '', amount: '', expense_date: today(), payee: '', payment_method: 'cash', description: '', attachment_path: null, ...defaults });
  const [file, setFile] = useState(null);
  const [run, busy] = useRun();
  const lists = useLoad(async () => {
    const [p, c] = await Promise.all([q(supabase.from('projects').select('id,number,name').order('created_at', { ascending: false })), q(supabase.from('collaborators').select('id,name,specialty').order('name'))]);
    return { p, c };
  }, []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = () => run(async () => {
    if (num(f.amount) <= 0) throw new Error('أدخل مبلغاً صحيحاً.');
    if (f.category === 'collaborator_fee' && !f.collaborator_id) throw new Error('اختر المتعاون.');
    let path = f.attachment_path;
    if (file) {
      path = `receipts/expenses/${crypto.randomUUID?.() || Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`;
      await uploadFile(path, file);
      if (f.attachment_path) await removeFile(f.attachment_path);
    }
    const row = { project_id: f.project_id || null, category: f.category, collaborator_id: f.category === 'collaborator_fee' ? f.collaborator_id : f.collaborator_id || null, amount: num(f.amount), expense_date: f.expense_date, payee: f.payee, payment_method: f.payment_method, description: f.description, attachment_path: path };
    const r = f.id ? await q(supabase.from('expenses').update(row).eq('id', f.id).select().single()) : await q(supabase.from('expenses').insert(row).select().single());
    onSaved(r);
  }, 'تم حفظ إيصال الصرف.');
  const del = () => run(async () => { await q(supabase.from('expenses').delete().eq('id', f.id)); if (f.attachment_path) await removeFile(f.attachment_path); onSaved(null); }, 'تم الحذف.');
  return (
    <Modal title={f.id ? `إيصال صرف ${f.number}` : 'إيصال صرف / مصروف جديد'} onClose={onClose}
      footer={<><button className="btn pri" onClick={save} disabled={busy}>حفظ</button><button className="btn" onClick={onClose}>إلغاء</button>{f.id && <ConfirmButton onConfirm={del} />}</>}>
      <div className="grid">
        <Field label="البند"><select value={f.category} onChange={set('category')}>{Object.entries(EXPENSE_CATS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label="المشروع المرتبط"><select value={f.project_id || ''} onChange={set('project_id')}><option value="">— مصروف عام —</option>{(lists.data?.p || []).map((p) => <option key={p.id} value={p.id}>{p.number} — {p.name}</option>)}</select></Field>
        {f.category === 'collaborator_fee' && (
          <Field label="المتعاون *"><select value={f.collaborator_id || ''} onChange={(e) => { const c = lists.data?.c.find((x) => x.id === e.target.value); setF({ ...f, collaborator_id: e.target.value, payee: f.payee || c?.name || '' }); }}><option value="">— اختر —</option>{(lists.data?.c || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        )}
        <Field label="المبلغ (د.ب) *"><input value={f.amount} onChange={set('amount')} inputMode="decimal" dir="ltr" /></Field>
        <Field label="التاريخ"><input type="date" value={f.expense_date} onChange={set('expense_date')} /></Field>
        <Field label="اسم المستفيد"><input value={f.payee || ''} onChange={set('payee')} /></Field>
        <Field label="طريقة الدفع"><select value={f.payment_method} onChange={set('payment_method')}>{Object.entries(PAY_METHODS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label="وصف العملية" full><textarea value={f.description || ''} onChange={set('description')} /></Field>
        <Field label="صورة أو PDF للإيصال الأصلي" full hint={f.attachment_path && !file ? 'يوجد ملف مرفق. اختر ملفاً جديداً لاستبداله.' : ''}>
          <input type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files[0] || null)} />
        </Field>
        {f.attachment_path && <div><button type="button" className="btn sm" onClick={() => run(() => openFile(f.attachment_path))}>عرض الإيصال المرفق</button></div>}
      </div>
      {!f.id && <p className="muted" style={{ fontSize: 14 }}>رقم الإيصال (مثل 2026-PV0001) يُعطى تلقائياً.</p>}
    </Modal>
  );
}

export default function Receipts() {
  const { canView, canEdit } = useApp();
  const [tab, setTab] = useState(canView('doc_RV') ? 'in' : 'out');
  const [t, setT] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [exp, setExp] = useState(null);
  const [run] = useRun();
  const nav = useNavigate();
  const projects = useLoad(() => (canView('projects') ? q(supabase.from('projects').select('id,number,name')) : []), []);
  const pm = Object.fromEntries((projects.data || []).map((p) => [p.id, p]));
  const rv = useLoad(() => (canView('doc_RV') ? q(supabase.from('documents').select('*').eq('type', 'RV').order('doc_date', { ascending: false })) : []), []);
  const ex = useLoad(() => (canView('expenses') || canView('finance') ? q(supabase.from('expenses').select('*').order('expense_date', { ascending: false })) : []), []);
  const inRange = (d) => (!from || d >= from) && (!to || d <= to);
  const rvRows = (rv.data || []).filter((x) => inRange(x.doc_date) && (!t || `${x.number} ${x.client_name} ${x.description || ''}`.toLowerCase().includes(t.toLowerCase())));
  const exRows = (ex.data || []).filter((x) => inRange(x.expense_date) && (!t || `${x.number} ${x.payee || ''} ${x.description || ''}`.toLowerCase().includes(t.toLowerCase())));
  const sum = (rows, k) => money(rows.filter((r) => r.status !== 'cancelled').reduce((a, r) => a + Number(r[k]), 0));
  return (
    <Page title="الإيصالات" actions={<>
      {tab === 'in' && canEdit('doc_RV') && <Link className="btn pri" to="/documents/new?type=RV">+ سند قبض</Link>}
      {tab === 'out' && canEdit('expenses') && <button className="btn pri" onClick={() => setExp({})}>+ إيصال صرف</button>}
    </>}>
      <Tabs value={tab} onChange={setTab} tabs={[canView('doc_RV') && ['in', 'إيصالات القبض'], (canView('expenses') || canView('finance')) && ['out', 'إيصالات الصرف والمصروفات']]} />
      <div className="toolbar">
        <Search value={t} onChange={setT} placeholder="بحث بالرقم أو الاسم أو الوصف" />
        <label className="row muted">من <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="row muted">إلى <input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
      </div>
      {tab === 'in' && (
        <Loader state={rv} empty="لا توجد سندات قبض بعد.">
          <Table rows={rvRows} onRow={(x) => nav(`/documents/${x.id}`)} cols={[
            { k: 'number', l: 'رقم السند', r: (x) => <span className="num">{x.number}</span> },
            { k: 'doc_date', l: 'التاريخ', r: (x) => uiDate(x.doc_date) },
            { k: 'client_name', l: 'الدافع' },
            { k: 'p', l: 'المشروع', r: (x) => pm[x.project_id]?.number || '—' },
            { k: 'payment_type', l: 'نوع الدفعة', r: (x) => PAY_TYPES[x.payment_type] || '—' },
            { k: 'payment_method', l: 'الطريقة', r: (x) => PAY_METHODS[x.payment_method] || '—' },
            { k: 'status', l: 'الحالة', r: (x) => <Badge tone={x.status === 'cancelled' ? 'bad' : 'ok'}>{DOC_STATUS[x.status]}</Badge> },
            { k: 'f', l: 'الأصل', r: (x) => (x.attachment_path ? <button className="btn sm" onClick={(e) => { e.stopPropagation(); run(() => openFile(x.attachment_path)); }}>عرض</button> : '—') },
            { k: 'amount', l: 'المبلغ', num: true, r: (x) => money(x.amount) },
          ]} foot={{ amount: sum(rvRows, 'amount') }} />
        </Loader>
      )}
      {tab === 'out' && (
        <Loader state={ex} empty="لا توجد إيصالات صرف بعد.">
          <Table rows={exRows} onRow={canEdit('expenses') ? (x) => setExp(x) : undefined} cols={[
            { k: 'number', l: 'رقم الإيصال', r: (x) => <span className="num">{x.number}</span> },
            { k: 'expense_date', l: 'التاريخ', r: (x) => uiDate(x.expense_date) },
            { k: 'category', l: 'البند', r: (x) => EXPENSE_CATS[x.category] },
            { k: 'payee', l: 'المستفيد' },
            { k: 'p', l: 'المشروع', r: (x) => pm[x.project_id]?.number || 'عام' },
            { k: 'payment_method', l: 'الطريقة', r: (x) => PAY_METHODS[x.payment_method] },
            { k: 'f', l: 'الأصل', r: (x) => (x.attachment_path ? <button className="btn sm" onClick={(e) => { e.stopPropagation(); run(() => openFile(x.attachment_path)); }}>عرض</button> : '—') },
            { k: 'amount', l: 'المبلغ', num: true, r: (x) => money(x.amount) },
          ]} foot={{ amount: sum(exRows, 'amount') }} />
        </Loader>
      )}
      {exp && <ExpenseForm expense={exp.id ? exp : null} onClose={() => setExp(null)} onSaved={() => { setExp(null); ex.reload(); }} />}
    </Page>
  );
}
