import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApp } from '../lib/auth';
import { supabase, q } from '../lib/supabase';
import { Page, Loader, useLoad, Table, Modal, Field, useRun, Search, Badge, Stat, Tabs, ConfirmButton } from '../components/ui';
import { money, uiDate, num, PAY_METHODS, EXPENSE_STATUS, today } from '../lib/format';
import { ExpenseForm } from './Receipts';

function CollabForm({ c, onClose, onSaved }) {
  const [f, setF] = useState(c || { kind: 'collaborator', name: '', phone: '', specialty: '', job_title: '', default_fee: '', notes: '', active: true });
  const [run, busy] = useRun();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const save = () => run(async () => {
    if (!f.name.trim()) throw new Error('أدخل الاسم.');
    const row = { kind: f.kind, name: f.name.trim(), phone: f.phone, specialty: f.specialty, job_title: f.job_title, default_fee: num(f.default_fee), notes: f.notes, active: f.active };
    const r = f.id ? await q(supabase.from('collaborators').update(row).eq('id', f.id).select().single()) : await q(supabase.from('collaborators').insert(row).select().single());
    onSaved(r);
  }, 'تم الحفظ.');
  return (
    <Modal title={f.id ? 'تعديل' : 'إضافة متعاون أو عضو طاقم'} onClose={onClose} footer={<><button className="btn pri" onClick={save} disabled={busy}>حفظ</button><button className="btn" onClick={onClose}>إلغاء</button></>}>
      <div className="grid">
        <Field label="النوع"><select value={f.kind} onChange={set('kind')}><option value="collaborator">متعاون</option><option value="staff">عضو في طاقم الشركة</option></select></Field>
        <Field label="الاسم *"><input value={f.name} onChange={set('name')} autoFocus /></Field>
        <Field label="رقم الهاتف"><input value={f.phone || ''} onChange={set('phone')} dir="ltr" inputMode="tel" /></Field>
        <Field label="التخصص"><input value={f.specialty || ''} onChange={set('specialty')} placeholder="تصوير فيديو، مونتاج…" /></Field>
        <Field label="الوظيفة"><input value={f.job_title || ''} onChange={set('job_title')} /></Field>
        <Field label="الأجر المتفق عليه عادةً (د.ب)" hint="يُقترح تلقائياً عند إضافته لمشروع"><input value={f.default_fee ?? ''} onChange={set('default_fee')} inputMode="decimal" dir="ltr" /></Field>
        <Field label="ملاحظات" full><textarea value={f.notes || ''} onChange={set('notes')} /></Field>
        <label className="chk"><input type="checkbox" checked={f.active} onChange={set('active')} /> نشط</label>
      </div>
    </Modal>
  );
}

export default function Collaborators() {
  const { canEdit, canView } = useApp();
  const [t, setT] = useState('');
  const [kind, setKind] = useState('all');
  const [edit, setEdit] = useState(null);
  const nav = useNavigate();
  const fin = canView('finance') || canView('expenses');
  const st = useLoad(() => q(supabase.from('collaborator_balances').select('*').order('name')), []);
  const rows = (st.data || []).filter((c) => (kind === 'all' || c.kind === kind) && (!t || `${c.name} ${c.specialty || ''} ${c.phone || ''}`.toLowerCase().includes(t.toLowerCase())));
  const tot = (k) => money(rows.reduce((a, r) => a + Number(r[k]), 0));
  return (
    <Page title="المتعاونون والطاقم" actions={canEdit('collaborators') && <button className="btn pri" onClick={() => setEdit({})}>+ إضافة</button>}>
      <Tabs value={kind} onChange={setKind} tabs={[['all', 'الكل'], ['collaborator', 'المتعاونون'], ['staff', 'طاقم الشركة']]} />
      <div className="toolbar"><Search value={t} onChange={setT} placeholder="بحث بالاسم أو التخصص" /></div>
      <Loader state={st} empty="لا يوجد متعاونون بعد.">
        <Table rows={rows} onRow={(c) => nav(`/collaborators/${c.id}`)} cols={[
          { k: 'name', l: 'الاسم', r: (c) => <><b>{c.name}</b> {!c.active && <Badge>غير نشط</Badge>}</> },
          { k: 'kind', l: 'النوع', r: (c) => (c.kind === 'staff' ? 'طاقم' : 'متعاون') },
          { k: 'specialty', l: 'التخصص' },
          { k: 'phone', l: 'الهاتف', r: (c) => <span className="num">{c.phone || '—'}</span> },
          { k: 'projects_count', l: 'المشاريع', num: true },
          { k: 'total_due', l: 'إجمالي المستحقات', num: true, r: (c) => money(c.total_due) },
          fin && { k: 'total_paid', l: 'المدفوع', num: true, r: (c) => money(c.total_paid) },
          fin && { k: 'total_pending', l: 'قيد الدفع', num: true, r: (c) => (Number(c.total_pending) ? <Badge tone="warn">{money(c.total_pending)}</Badge> : '0') },
          fin && { k: 'remaining', l: 'المتبقي', num: true, r: (c) => <b className="num">{money(c.remaining)}</b> },
        ].filter(Boolean)} foot={{ total_due: tot('total_due'), total_paid: fin ? tot('total_paid') : '', total_pending: fin ? tot('total_pending') : '', remaining: fin ? tot('remaining') : '' }} />
      </Loader>
      {edit && <CollabForm c={edit.id ? edit : null} onClose={() => setEdit(null)} onSaved={(c) => { setEdit(null); st.reload(); if (!edit.id) nav(`/collaborators/${c.id}`); }} />}
    </Page>
  );
}

export function CollaboratorDetail() {
  const { id } = useParams();
  const { canEdit, canView } = useApp();
  const nav = useNavigate();
  const [edit, setEdit] = useState(false);
  const [pay, setPay] = useState(false);
  const [editPay, setEditPay] = useState(null);
  const [run] = useRun();
  const fin = canView('finance') || canView('expenses');
  const st = useLoad(async () => {
    const c = await q(supabase.from('collaborators').select('*').eq('id', id).single());
    const bal = await q(supabase.from('collaborator_balances').select('*').eq('id', id).maybeSingle());
    const pcs = await q(supabase.from('project_collaborators').select('*').eq('collaborator_id', id));
    const ids = [...new Set(pcs.map((x) => x.project_id))];
    const projects = ids.length && canView('projects') ? await q(supabase.from('projects').select('id,number,name,status').in('id', ids)) : [];
    const pm = Object.fromEntries(projects.map((p) => [p.id, p]));
    const payments = fin ? await q(supabase.from('expenses').select('*').eq('collaborator_id', id).order('expense_date', { ascending: false })) : [];
    return { c, bal, pcs: pcs.map((x) => ({ ...x, p: pm[x.project_id] })), payments };
  }, [id]);
  const d = st.data;
  return (
    <Loader state={st}>
      {d && (
        <Page title={d.c.name} sub={[d.c.kind === 'staff' ? 'طاقم الشركة' : 'متعاون', d.c.specialty, d.c.job_title, d.c.phone].filter(Boolean).join(' · ')}
          actions={<>
            {canEdit('expenses') && <button className="btn pri" onClick={() => setPay(true)}>+ تسجيل دفعة له</button>}
            {canEdit('collaborators') && <button className="btn" onClick={() => setEdit(true)}>تعديل</button>}
            {canEdit('collaborators') && <ConfirmButton onConfirm={() => run(async () => { await q(supabase.from('collaborators').delete().eq('id', id)); nav('/collaborators'); }, 'تم الحذف.')} />}
          </>}>
          <div className="stats">
            <Stat label="عدد المشاريع" value={d.bal?.projects_count || 0} tone="dark" />
            <Stat label="إجمالي المستحقات" value={d.bal?.total_due || 0} money tone="gold" />
            {fin && <Stat label="إجمالي المدفوع" value={d.bal?.total_paid || 0} money tone="ok" />}
            {fin && <Stat label="قيد الدفع" value={d.bal?.total_pending || 0} money tone="gold" hint="مسجّل ولم يُصرف بعد" />}
            {fin && <Stat label="المتبقي غير المدفوع" value={d.bal?.remaining || 0} money tone="bad" hint="يشمل المبالغ قيد الدفع" />}
          </div>
          <div className="card"><h2>المشاريع التي شارك فيها</h2>
            {d.pcs.length ? <Table rows={d.pcs} cols={[
              { k: 'p', l: 'المشروع', r: (x) => (x.p ? <Link to={`/projects/${x.p.id}`}>{x.p.number} — {x.p.name}</Link> : '—') },
              { k: 'role', l: 'الدور' },
              { k: 'fee', l: 'الأجر', num: true, r: (x) => money(x.fee) },
            ]} /> : <p className="muted">لم يشارك في مشاريع بعد.</p>}
          </div>
          {fin && (
            <div className="card"><h2>الدفعات</h2>
              {d.payments.length ? <Table rows={d.payments} onRow={canEdit('expenses') ? (x) => setEditPay(x) : undefined} cols={[
                { k: 'number', l: 'رقم الإيصال', r: (x) => <span className="num">{x.number}</span> },
                { k: 'expense_date', l: 'التاريخ', r: (x) => uiDate(x.paid_at || x.expense_date) },
                { k: 'payment_method', l: 'الطريقة', r: (x) => PAY_METHODS[x.payment_method] },
                { k: 'description', l: 'الوصف' },
                { k: 'status', l: 'الحالة', r: (x) => <Badge tone={x.status === 'pending' ? 'warn' : 'ok'}>{EXPENSE_STATUS[x.status || 'paid']}{x.status === 'pending' && x.due_date ? ` — ${uiDate(x.due_date)}` : ''}</Badge> },
                { k: 'amount', l: 'المبلغ', num: true, r: (x) => money(x.amount) },
                canEdit('expenses') && { k: 'a', l: '', r: (x) => (x.status === 'pending' ? <button className="btn sm dark" onClick={(e) => { e.stopPropagation(); run(async () => { await q(supabase.from('expenses').update({ status: 'paid', paid_at: today() }).eq('id', x.id)); st.reload(); }, 'تم تسجيل الدفع.'); }}>تم الدفع</button> : '') },
              ].filter(Boolean)} /> : <p className="muted">لا توجد دفعات.</p>}
            </div>
          )}
          {edit && <CollabForm c={d.c} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); st.reload(); }} />}
          {pay && <ExpenseForm defaults={{ category: 'collaborator_fee', collaborator_id: id, payee: d.c.name, status: 'pending', amount: Number(d.bal?.remaining) - Number(d.bal?.total_pending) > 0 ? String(Number(d.bal.remaining) - Number(d.bal.total_pending)) : '' }} onClose={() => setPay(false)} onSaved={() => { setPay(false); st.reload(); }} />}
          {editPay && <ExpenseForm expense={editPay} onClose={() => setEditPay(null)} onSaved={() => { setEditPay(null); st.reload(); }} />}
        </Page>
      )}
    </Loader>
  );
}
