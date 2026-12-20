import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/auth';
import { supabase, q } from '../lib/supabase';
import { Page, Loader, useLoad, Table, Modal, Field, useRun, Search, ConfirmButton, Badge, Stat } from '../components/ui';
import { PROJECT_STATUS, DOC_TYPES, DOC_STATUS, money, uiDate } from '../lib/format';

export function ClientForm({ client, onClose, onSaved }) {
  const [f, setF] = useState(client || { name: '', organization: '', contact_person: '', phone: '', email: '', country: 'Bahrain', city: 'Manama', notes: '' });
  const [run, busy] = useRun();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = () => run(async () => {
    if (!f.name.trim()) throw new Error('أدخل اسم العميل أو الجهة.');
    const row = { name: f.name.trim(), organization: f.organization, contact_person: f.contact_person, phone: f.phone, email: f.email, country: f.country, city: f.city, notes: f.notes };
    const r = f.id ? await q(supabase.from('clients').update(row).eq('id', f.id).select().single())
      : await q(supabase.from('clients').insert(row).select().single());
    onSaved(r);
  }, 'تم حفظ العميل.');
  return (
    <Modal title={f.id ? 'تعديل عميل' : 'عميل جديد'} onClose={onClose} footer={<><button className="btn pri" onClick={save} disabled={busy}>حفظ</button><button className="btn" onClick={onClose}>إلغاء</button></>}>
      <div className="grid">
        <Field label="اسم العميل / الجهة *" full><input value={f.name} onChange={set('name')} autoFocus placeholder="مثال: Southern Governorate" /></Field>
        <Field label="الجهة التابعة / القسم"><input value={f.organization || ''} onChange={set('organization')} /></Field>
        <Field label="الشخص المسؤول"><input value={f.contact_person || ''} onChange={set('contact_person')} /></Field>
        <Field label="الهاتف"><input value={f.phone || ''} onChange={set('phone')} dir="ltr" inputMode="tel" /></Field>
        <Field label="البريد الإلكتروني"><input value={f.email || ''} onChange={set('email')} dir="ltr" type="email" /></Field>
        <Field label="الدولة (تظهر في المستندات)"><input value={f.country || ''} onChange={set('country')} /></Field>
        <Field label="المدينة (تظهر في المستندات)"><input value={f.city || ''} onChange={set('city')} /></Field>
        <Field label="ملاحظات" full><textarea value={f.notes || ''} onChange={set('notes')} /></Field>
      </div>
    </Modal>
  );
}

export default function Clients() {
  const { canEdit } = useApp();
  const [sp, setSp] = useSearchParams();
  const [t, setT] = useState('');
  const [edit, setEdit] = useState(sp.get('new') ? {} : null);
  const nav = useNavigate();
  const st = useLoad(() => q(supabase.from('clients').select('*').order('name')), []);
  const rows = (st.data || []).filter((c) => !t || `${c.name} ${c.organization || ''} ${c.phone || ''} ${c.contact_person || ''}`.toLowerCase().includes(t.toLowerCase()));
  const close = () => { setEdit(null); if (sp.get('new')) setSp({}); };
  return (
    <Page title="العملاء" actions={canEdit('clients') && <button className="btn pri" onClick={() => setEdit({})}>+ عميل جديد</button>}>
      <div className="toolbar"><Search value={t} onChange={setT} placeholder="بحث بالاسم أو الهاتف" /></div>
      <Loader state={st} empty="لا يوجد عملاء بعد.">
        <Table rows={rows} onRow={(c) => nav(`/clients/${c.id}`)} cols={[
          { k: 'name', l: 'العميل / الجهة', r: (c) => <b>{c.name}</b> },
          { k: 'contact_person', l: 'المسؤول' },
          { k: 'phone', l: 'الهاتف', r: (c) => <span className="num">{c.phone || '—'}</span> },
          { k: 'city', l: 'المدينة', r: (c) => [c.city, c.country].filter(Boolean).join('، ') },
        ]} />
      </Loader>
      {edit && <ClientForm client={edit.id ? edit : null} onClose={close} onSaved={(c) => { close(); st.reload(); if (!edit.id) nav(`/clients/${c.id}`); }} />}
    </Page>
  );
}

export function ClientDetail() {
  const { id } = useParams();
  const { canEdit, canView } = useApp();
  const nav = useNavigate();
  const [edit, setEdit] = useState(false);
  const [run] = useRun();
  const st = useLoad(async () => {
    const c = await q(supabase.from('clients').select('*').eq('id', id).single());
    const projects = canView('projects') ? await q(supabase.from('projects').select('*').eq('client_id', id).order('request_date', { ascending: false })) : [];
    const docs = await q(supabase.from('documents').select('id,type,number,doc_date,total,status').eq('client_id', id).order('doc_date', { ascending: false }));
    const fin = canView('finance') && projects.length ? await q(supabase.from('project_finance').select('*').eq('client_id', id)) : [];
    return { c, projects, docs, fin };
  }, [id]);
  const d = st.data;
  const sum = (k) => (d?.fin || []).reduce((a, r) => a + Number(r[k] || 0), 0);
  return (
    <Loader state={st}>
      {d && (
        <Page title={d.c.name} sub={[d.c.organization, d.c.contact_person, d.c.phone].filter(Boolean).join(' · ')}
          actions={<>
            {canEdit('projects') && <Link className="btn pri" to={`/projects?new=1&client=${id}`}>+ مشروع لهذا العميل</Link>}
            {canView('doc_INV') && <Link className="btn" to={`/statement?client=${id}`}>طلب مستحقات</Link>}
            {canEdit('clients') && <button className="btn" onClick={() => setEdit(true)}>تعديل</button>}
            {canEdit('clients') && <ConfirmButton onConfirm={() => run(async () => { await q(supabase.from('clients').delete().eq('id', id)); nav('/clients'); }, 'تم حذف العميل.')} />}
          </>}>
          {canView('finance') && d.fin.length > 0 && (
            <div className="stats">
              <Stat label="قيمة المشاريع المتفق عليها" value={sum('agreed_value')} money tone="dark" />
              <Stat label="المحصّل" value={sum('collected')} money tone="ok" />
              <Stat label="المتبقي على العميل" value={sum('receivable')} money tone="bad" />
            </div>
          )}
          <div className="card">
            <div className="kv">
              <div><span>البريد</span><b dir="ltr">{d.c.email || '—'}</b></div>
              <div><span>الهاتف</span><b className="num">{d.c.phone || '—'}</b></div>
              <div><span>العنوان في المستندات</span><b>{[d.c.country, d.c.city].filter(Boolean).join(', ') || '—'}</b></div>
              {d.c.notes && <div style={{ gridColumn: '1/-1' }}><span>ملاحظات</span><b style={{ fontWeight: 400, whiteSpace: 'pre-line' }}>{d.c.notes}</b></div>}
            </div>
          </div>
          {canView('projects') && (
            <div className="card"><h2>المشاريع ({d.projects.length})</h2>
              {d.projects.length ? <Table rows={d.projects} onRow={(p) => nav(`/projects/${p.id}`)} cols={[
                { k: 'number', l: 'الرقم', r: (p) => <span className="num">{p.number}</span> },
                { k: 'name', l: 'المشروع' },
                { k: 'request_date', l: 'تاريخ الطلب', r: (p) => uiDate(p.request_date) },
                { k: 'status', l: 'الحالة', r: (p) => <Badge>{PROJECT_STATUS[p.status]}</Badge> },
              ]} /> : <p className="muted">لا توجد مشاريع.</p>}
            </div>
          )}
          <div className="card"><h2>المستندات ({d.docs.length})</h2>
            {d.docs.length ? <Table rows={d.docs} onRow={(x) => nav(`/documents/${x.id}`)} cols={[
              { k: 'type', l: 'النوع', r: (x) => DOC_TYPES[x.type].ar },
              { k: 'number', l: 'الرقم', r: (x) => <span className="num">{x.number}</span> },
              { k: 'doc_date', l: 'التاريخ', r: (x) => uiDate(x.doc_date) },
              { k: 'total', l: 'المبلغ', num: true, r: (x) => money(x.total) },
              { k: 'status', l: 'الحالة', r: (x) => <Badge>{DOC_STATUS[x.status]}</Badge> },
            ]} /> : <p className="muted">لا توجد مستندات.</p>}
          </div>
          {edit && <ClientForm client={d.c} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); st.reload(); }} />}
        </Page>
      )}
    </Loader>
  );
}
