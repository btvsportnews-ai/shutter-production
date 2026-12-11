import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/auth';
import { supabase, q } from '../lib/supabase';
import { Page, Loader, useLoad, Table, Modal, Field, useRun, Search, Badge } from '../components/ui';
import { PROJECT_STATUS, SERVICE_TYPES, money, uiDate, today, num } from '../lib/format';
import { ClientForm } from './Clients';

export const statusTone = { new: 'info', in_progress: 'gold', completed: 'ok', awaiting_payment: 'bad', closed: 'dark', cancelled: '' };

export function ProjectForm({ project, value, clientId, onClose, onSaved }) {
  const { canEdit, canView } = useApp();
  const [f, setF] = useState(project || { name: '', client_id: clientId || '', request_date: today(), execution_date: '', service_type: 'video', description: '', status: 'new', notes: '' });
  const [val, setVal] = useState(value ?? '');
  const [newClient, setNewClient] = useState(false);
  const clients = useLoad(() => q(supabase.from('clients').select('id,name').order('name')), []);
  const [run, busy] = useRun();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = () => run(async () => {
    if (!f.name.trim()) throw new Error('أدخل اسم المشروع.');
    if (!f.client_id) throw new Error('اختر العميل.');
    const row = { name: f.name.trim(), client_id: f.client_id, request_date: f.request_date, execution_date: f.execution_date || null, service_type: f.service_type, description: f.description, status: f.status, notes: f.notes };
    const r = f.id ? await q(supabase.from('projects').update(row).eq('id', f.id).select().single())
      : await q(supabase.from('projects').insert(row).select().single());
    if (canEdit('finance') && val !== '') await q(supabase.from('project_values').upsert({ project_id: r.id, agreed_value: num(val), updated_at: new Date().toISOString() }, { onConflict: 'project_id' }));
    onSaved(r);
  }, 'تم حفظ المشروع.');
  return (
    <Modal wide title={f.id ? `تعديل المشروع ${f.number}` : 'مشروع جديد'} onClose={onClose} footer={<><button className="btn pri" onClick={save} disabled={busy}>حفظ</button><button className="btn" onClick={onClose}>إلغاء</button></>}>
      <div className="grid">
        <Field label="اسم المشروع *" full><input value={f.name} onChange={set('name')} autoFocus /></Field>
        <Field label="العميل / الجهة *">
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <select value={f.client_id || ''} onChange={set('client_id')}><option value="">— اختر —</option>{(clients.data || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            {canEdit('clients') && <button type="button" className="btn sm" onClick={() => setNewClient(true)}>جديد</button>}
          </div>
        </Field>
        <Field label="نوع الخدمة / الإنتاج"><select value={f.service_type} onChange={set('service_type')}>{Object.entries(SERVICE_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label="تاريخ الطلب"><input type="date" value={f.request_date || ''} onChange={set('request_date')} /></Field>
        <Field label="تاريخ التنفيذ"><input type="date" value={f.execution_date || ''} onChange={set('execution_date')} /></Field>
        <Field label="الحالة"><select value={f.status} onChange={set('status')}>{Object.entries(PROJECT_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        {canView('finance') && <Field label="القيمة المتفق عليها (د.ب)" hint="تتحدّث تلقائياً لتطابق آخر عرض سعر وفواتير المشروع"><input value={val} onChange={(e) => setVal(e.target.value)} inputMode="decimal" dir="ltr" disabled={!canEdit('finance')} /></Field>}
        <Field label="وصف تفصيلي للعمل المطلوب" full><textarea value={f.description || ''} onChange={set('description')} rows={4} /></Field>
        <Field label="ملاحظات" full><textarea value={f.notes || ''} onChange={set('notes')} /></Field>
      </div>
      {!f.id && <p className="muted" style={{ fontSize: 14 }}>رقم المشروع يُعطى تلقائياً عند الحفظ. فريق العمل اختياري ويُضاف من صفحة المشروع حسب طبيعته.</p>}
      {newClient && <ClientForm onClose={() => setNewClient(false)} onSaved={(c) => { setNewClient(false); clients.reload(); setF((x) => ({ ...x, client_id: c.id })); }} />}
    </Modal>
  );
}

export default function Projects() {
  const { canEdit, canView } = useApp();
  const [sp, setSp] = useSearchParams();
  const [t, setT] = useState('');
  const [fs, setFs] = useState('');
  const [ft, setFt] = useState('');
  const [adding, setAdding] = useState(!!sp.get('new'));
  const nav = useNavigate();
  const st = useLoad(async () => {
    const [p, c] = await Promise.all([q(supabase.from('projects').select('*').order('request_date', { ascending: false })), q(supabase.from('clients').select('id,name'))]);
    const v = canView('finance') ? await q(supabase.from('project_finance').select('project_id,agreed_value,collected,receivable')) : [];
    const cm = Object.fromEntries(c.map((x) => [x.id, x.name])), vm = Object.fromEntries(v.map((x) => [x.project_id, x]));
    return p.map((x) => ({ ...x, client: cm[x.client_id] || '—', fin: vm[x.id] }));
  }, []);
  const rows = (st.data || []).filter((p) => (!fs || p.status === fs) && (!ft || p.service_type === ft) && (!t || `${p.name} ${p.number} ${p.client}`.toLowerCase().includes(t.toLowerCase())));
  const close = () => { setAdding(false); if (sp.get('new')) setSp({}); };
  return (
    <Page title="المشاريع وطلبات الإنتاج" actions={canEdit('projects') && <button className="btn pri" onClick={() => setAdding(true)}>+ مشروع جديد</button>}>
      <div className="toolbar">
        <Search value={t} onChange={setT} placeholder="بحث بالاسم أو الرقم أو العميل" />
        <select value={fs} onChange={(e) => setFs(e.target.value)} aria-label="الحالة"><option value="">كل الحالات</option>{Object.entries(PROJECT_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <select value={ft} onChange={(e) => setFt(e.target.value)} aria-label="نوع الخدمة"><option value="">كل الخدمات</option>{Object.entries(SERVICE_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      </div>
      <Loader state={st} empty="لا توجد مشاريع بعد.">
        <Table rows={rows} onRow={(p) => nav(`/projects/${p.id}`)} cols={[
          { k: 'number', l: 'الرقم', r: (p) => <span className="num">{p.number}</span> },
          { k: 'name', l: 'المشروع', r: (p) => <b>{p.name}</b> },
          { k: 'client', l: 'العميل' },
          { k: 'service_type', l: 'الخدمة', r: (p) => SERVICE_TYPES[p.service_type] },
          { k: 'execution_date', l: 'التنفيذ', r: (p) => uiDate(p.execution_date) },
          { k: 'status', l: 'الحالة', r: (p) => <Badge tone={statusTone[p.status]}>{PROJECT_STATUS[p.status]}</Badge> },
          canView('finance') && { k: 'v', l: 'القيمة', num: true, r: (p) => money(p.fin?.agreed_value) },
          canView('finance') && { k: 'r', l: 'المتبقي', num: true, r: (p) => money(p.fin?.receivable) },
        ].filter(Boolean)} />
      </Loader>
      {adding && <ProjectForm clientId={sp.get('client')} onClose={close} onSaved={(p) => { close(); nav(`/projects/${p.id}`); }} />}
    </Page>
  );
}
