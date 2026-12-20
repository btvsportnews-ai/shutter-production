import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApp } from '../lib/auth';
import { supabase, q, uploadFile, openFile, removeFile } from '../lib/supabase';
import { Page, Loader, useLoad, Table, Modal, Field, useRun, Badge, Tabs, ConfirmButton, Stat } from '../components/ui';
import { PROJECT_STATUS, SERVICE_TYPES, DOC_TYPES, DOC_STATUS, EXPENSE_CATS, EXPENSE_STATUS, PAY_TYPES, PAY_METHODS, money, uiDate, num } from '../lib/format';
import { ProjectForm, statusTone } from './Projects';
import { ExpenseForm } from './Receipts';

export default function ProjectDetail() {
  const { id } = useParams();
  const { canEdit, canView } = useApp();
  const nav = useNavigate();
  const [tab, setTab] = useState('overview');
  const [linking, setLinking] = useState(false);
  const [edit, setEdit] = useState(false);
  const [run] = useRun();
  const st = useLoad(async () => {
    const p = await q(supabase.from('projects').select('*').eq('id', id).single());
    const client = p.client_id ? await q(supabase.from('clients').select('*').eq('id', p.client_id).maybeSingle()) : null;
    const fin = canView('finance') ? await q(supabase.from('project_finance').select('*').eq('project_id', id).maybeSingle()) : null;
    const docs = await q(supabase.from('documents').select('id,type,number,doc_date,total,status,amount,payment_type,payment_method,invoice_id').eq('project_id', id).order('doc_date', { ascending: false }));
    return { p, client, fin, docs };
  }, [id]);
  const d = st.data;
  const setStatus = (s) => run(async () => { await q(supabase.from('projects').update({ status: s }).eq('id', id)); st.reload(); }, 'تم تحديث الحالة.');
  const docTypes = ['PQ', 'INV', 'DN', 'RV'].filter((t) => canEdit('doc_' + t));
  return (
    <Loader state={st}>
      {d && (
        <Page title={d.p.name} sub={<><span className="num">{d.p.number}</span> · {d.client ? <Link to={`/clients/${d.client.id}`}>{d.client.name}</Link> : '—'} · {SERVICE_TYPES[d.p.service_type]}</>}
          actions={<>
            {canEdit('projects') ? (
              <select value={d.p.status} onChange={(e) => setStatus(e.target.value)} style={{ width: 'auto' }} aria-label="حالة المشروع">
                {Object.entries(PROJECT_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            ) : <Badge tone={statusTone[d.p.status]}>{PROJECT_STATUS[d.p.status]}</Badge>}
            {canEdit('projects') && <button className="btn" onClick={() => setEdit(true)}>تعديل</button>}
            {canEdit('projects') && <ConfirmButton onConfirm={() => run(async () => { await q(supabase.from('projects').delete().eq('id', id)); nav('/projects'); }, 'تم حذف المشروع.')} />}
          </>}>
          <Tabs value={tab} onChange={(v) => { setTab(v); if (v === 'finance' || v === 'overview' || v === 'docs') st.reload(); }} tabs={[
            ['overview', 'نظرة عامة'],
            canView('collaborators') && ['team', 'فريق العمل'],
            canView('finance') && ['finance', 'المالية'],
            ['docs', `المستندات (${d.docs.length})`],
            ['files', 'المرفقات'],
          ]} />
          {tab === 'overview' && (
            <>
              {d.fin && (
                <div className="stats">
                  <Stat label="القيمة المتفق عليها" value={d.fin.agreed_value} money tone="dark" />
                  <Stat label="المحصّل" value={d.fin.collected} money tone="ok" />
                  <Stat label="المتبقي على العميل" value={d.fin.receivable} money tone="bad" />
                  <Stat label="صافي الربح المتوقع" value={d.fin.expected_profit} money tone="gold" />
                </div>
              )}
              <div className="card">
                <div className="kv">
                  <div><span>تاريخ الطلب</span><b>{uiDate(d.p.request_date)}</b></div>
                  <div><span>تاريخ التنفيذ</span><b>{uiDate(d.p.execution_date)}</b></div>
                  <div><span>نوع الخدمة</span><b>{SERVICE_TYPES[d.p.service_type]}</b></div>
                  <div><span>الحالة</span><b>{PROJECT_STATUS[d.p.status]}</b></div>
                </div>
                {d.p.description && <><h3>وصف العمل المطلوب</h3><p style={{ whiteSpace: 'pre-line', margin: 0 }}>{d.p.description}</p></>}
                {d.p.notes && <><h3>ملاحظات</h3><p style={{ whiteSpace: 'pre-line', margin: 0 }}>{d.p.notes}</p></>}
              </div>
              {docTypes.length > 0 && (
                <div className="card"><h2>إصدار مستند لهذا المشروع</h2>
                  <div className="row">{docTypes.map((t) => <Link key={t} className="btn" to={`/documents/new?type=${t}&project=${id}`}>+ {DOC_TYPES[t].ar}</Link>)}</div>
                </div>
              )}
            </>
          )}
          {tab === 'team' && <Team projectId={id} />}
          {tab === 'finance' && <ProjectFinance project={d.p} fin={d.fin} docs={d.docs} reload={st.reload} />}
          {tab === 'docs' && (
            <div className="card">
              <div className="card-head"><h2>مستندات المشروع</h2><div className="row">{docTypes.map((t) => <Link key={t} className="btn sm" to={`/documents/new?type=${t}&project=${id}`}>+ {DOC_TYPES[t].ar}</Link>)}{docTypes.length > 0 && <button className="btn sm dark" onClick={() => setLinking(true)}>ربط مستند موجود</button>}</div></div>
              {linking && <LinkDocs project={d.p} types={docTypes} onClose={() => setLinking(false)} onDone={() => { setLinking(false); st.reload(); }} />}
              {d.docs.length ? <Table rows={d.docs} onRow={(x) => nav(`/documents/${x.id}`)} cols={[
                { k: 'type', l: 'النوع', r: (x) => DOC_TYPES[x.type].ar },
                { k: 'number', l: 'الرقم', r: (x) => <span className="num">{x.number}</span> },
                { k: 'doc_date', l: 'التاريخ', r: (x) => uiDate(x.doc_date) },
                { k: 'total', l: 'المبلغ', num: true, r: (x) => money(x.total) },
                { k: 'status', l: 'الحالة', r: (x) => <Badge>{DOC_STATUS[x.status]}</Badge> },
                docTypes.length > 0 && { k: 'unlink', l: '', r: (x) => docTypes.includes(x.type) && <button className="btn sm" title="إزالة المستند من هذا المشروع دون حذفه" onClick={(e) => { e.stopPropagation(); run(async () => { await q(supabase.from('documents').update({ project_id: null }).eq('id', x.id)); st.reload(); }, 'تم فك ربط المستند.'); }}>فك الربط</button> },
              ].filter(Boolean)} /> : <p className="muted">لا توجد مستندات لهذا المشروع.</p>}
            </div>
          )}
          {tab === 'files' && <Attachments projectId={id} />}
          {edit && <ProjectForm project={d.p} value={d.fin?.agreed_value} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); st.reload(); }} />}
        </Page>
      )}
    </Loader>
  );
}

function Team({ projectId }) {
  const { canEdit, canView } = useApp();
  const [adding, setAdding] = useState(null);
  const [pay, setPay] = useState(null);
  const money_ = canView('expenses') || canView('finance');
  const [run, busy] = useRun();
  const st = useLoad(async () => {
    const [rows, cs] = await Promise.all([
      q(supabase.from('project_collaborators').select('*').eq('project_id', projectId).order('created_at')),
      q(supabase.from('collaborators').select('*').order('name')),
    ]);
    const ex = money_ ? await q(supabase.from('expenses').select('collaborator_id,amount,status').eq('project_id', projectId).eq('category', 'collaborator_fee')) : [];
    const cm = Object.fromEntries(cs.map((c) => [c.id, c]));
    // الدفعات توزّع على صفوف المتعاون بالترتيب (لو أُضيف المتعاون أكثر من مرة)
    const left = {};
    for (const e of ex) { const k = e.collaborator_id; left[k] = left[k] || { paid: 0, pending: 0 }; left[k][e.status === 'pending' ? 'pending' : 'paid'] += Number(e.amount); }
    const out = rows.map((r) => {
      const L = left[r.collaborator_id] || { paid: 0, pending: 0 };
      const paid = Math.min(Number(r.fee), L.paid); L.paid -= paid;
      const pending = Math.min(Number(r.fee) - paid, L.pending); L.pending -= pending;
      return { ...r, c: cm[r.collaborator_id], paid, pending, remaining: Number(r.fee) - paid - pending };
    });
    // أي دفعات زائدة تُضاف لآخر صف للمتعاون حتى لا تختفي
    for (const r of [...out].reverse()) { const L = left[r.collaborator_id]; if (L && (L.paid || L.pending)) { r.paid += L.paid; r.pending += L.pending; r.remaining -= L.paid + L.pending; L.paid = L.pending = 0; } }
    return { rows: out, cs };
  }, [projectId]);
  const save = () => run(async () => {
    if (!adding.collaborator_id) throw new Error('اختر المتعاون.');
    const row = { project_id: projectId, collaborator_id: adding.collaborator_id, role: adding.role, fee: num(adding.fee), notes: adding.notes };
    if (adding.id) await q(supabase.from('project_collaborators').update(row).eq('id', adding.id));
    else await q(supabase.from('project_collaborators').insert(row));
    setAdding(null); st.reload();
  }, 'تم الحفظ.');
  const total = (st.data?.rows || []).reduce((a, r) => a + Number(r.fee), 0);
  return (
    <div className="card">
      <div className="card-head"><h2>فريق العمل والمتعاونون</h2>{canEdit('collaborators') && <button className="btn pri sm" onClick={() => setAdding({ collaborator_id: '', role: '', fee: '', notes: '' })}>+ إضافة متعاون</button>}</div>
      <p className="muted" style={{ marginTop: 0, fontSize: 14 }}>اختيار الفريق اختياري حسب طبيعة المشروع، ويمكن إضافة أكثر من متعاون في التخصص نفسه.</p>
      <Loader state={st} empty="لم يُضف أحد لفريق هذا المشروع.">
        {st.data && <Table rows={st.data.rows} cols={[
          { k: 'n', l: 'الاسم', r: (r) => <Link to={`/collaborators/${r.collaborator_id}`}>{r.c?.name}</Link> },
          { k: 'k', l: 'النوع', r: (r) => (r.c?.kind === 'staff' ? 'طاقم' : 'متعاون') },
          { k: 'role', l: 'الدور في المشروع', r: (r) => r.role || r.c?.specialty || '—' },
          { k: 'fee', l: 'الأجر المتفق عليه', num: true, r: (r) => money(r.fee) },
          money_ && { k: 'paid', l: 'مدفوع', num: true, r: (r) => money(r.paid) },
          money_ && { k: 'pending', l: 'قيد الدفع', num: true, r: (r) => (r.pending ? <Badge tone="warn">{money(r.pending)}</Badge> : '0') },
          money_ && { k: 'remaining', l: 'المتبقي', num: true, r: (r) => <b className="num">{money(r.remaining)}</b> },
          canEdit('expenses') && { k: 'p', l: '', r: (r) => <button className="btn sm dark" onClick={() => setPay({ category: 'collaborator_fee', collaborator_id: r.collaborator_id, project_id: projectId, payee: r.c?.name || '', amount: r.remaining > 0 ? String(r.remaining) : '', status: 'pending', description: r.role ? `أجر ${r.role}` : '' })}>دفعة</button> },
          canEdit('collaborators') && { k: 'a', l: '', r: (r) => <span className="row"><button className="btn sm" onClick={() => setAdding(r)}>تعديل</button><ConfirmButton onConfirm={() => run(async () => { await q(supabase.from('project_collaborators').delete().eq('id', r.id)); st.reload(); })}>إزالة</ConfirmButton></span> },
        ].filter(Boolean)} foot={{ fee: money(total), paid: money((st.data?.rows || []).reduce((a, r) => a + r.paid, 0)), pending: money((st.data?.rows || []).reduce((a, r) => a + r.pending, 0)), remaining: money((st.data?.rows || []).reduce((a, r) => a + r.remaining, 0)) }} />}
      </Loader>
      {pay && <ExpenseForm defaults={pay} onClose={() => setPay(null)} onSaved={() => { setPay(null); st.reload(); }} />}
      {adding && (
        <Modal title={adding.id ? 'تعديل' : 'إضافة متعاون للمشروع'} onClose={() => setAdding(null)} footer={<><button className="btn pri" onClick={save} disabled={busy}>حفظ</button><button className="btn" onClick={() => setAdding(null)}>إلغاء</button></>}>
          <div className="grid">
            <Field label="المتعاون / عضو الطاقم" full>
              <select value={adding.collaborator_id} onChange={(e) => { const c = st.data.cs.find((x) => x.id === e.target.value); setAdding({ ...adding, collaborator_id: e.target.value, role: adding.role || c?.specialty || '', fee: adding.fee || c?.default_fee || '' }); }}>
                <option value="">— اختر —</option>
                {st.data.cs.filter((c) => c.active || c.id === adding.collaborator_id).map((c) => <option key={c.id} value={c.id}>{c.name} — {c.specialty || c.job_title || ''}</option>)}
              </select>
            </Field>
            <Field label="الدور في المشروع"><input value={adding.role || ''} onChange={(e) => setAdding({ ...adding, role: e.target.value })} placeholder="مصور، مونتير…" /></Field>
            <Field label="الأجر المتفق عليه (د.ب)"><input value={adding.fee ?? ''} onChange={(e) => setAdding({ ...adding, fee: e.target.value })} inputMode="decimal" dir="ltr" /></Field>
            <Field label="ملاحظات" full><input value={adding.notes || ''} onChange={(e) => setAdding({ ...adding, notes: e.target.value })} /></Field>
          </div>
          {!st.data.cs.length && <div className="note warn">لا يوجد متعاونون بعد. أضفهم من صفحة «المتعاونون والطاقم».</div>}
        </Modal>
      )}
    </div>
  );
}

function ProjectFinance({ project, fin, docs, reload }) {
  const { canEdit } = useApp();
  const [exp, setExp] = useState(null);
  const [run] = useRun();
  const ex = useLoad(() => q(supabase.from('expenses').select('*').eq('project_id', project.id).order('expense_date', { ascending: false })), [project.id]);
  const rvs = docs.filter((x) => x.type === 'RV' && x.status !== 'cancelled');
  const invs = docs.filter((x) => x.type === 'INV' && x.status !== 'cancelled');
  if (!fin) return null;
  const R = ({ l, v, tot }) => <tr className={tot ? 'tot' : ''}><td>{l}</td><td className="num">{money(v)} د.ب</td></tr>;
  return (
    <>
      <div className="fin">
        <div className="card"><h2>الإيرادات</h2>
          <table><tbody>
            <R l="قيمة المشروع المتفق عليها" v={fin.agreed_value} />
            <R l="إجمالي الفواتير الصادرة" v={fin.invoiced} />
            <R l="الدفعة المقدمة" v={fin.advance_collected} />
            <R l="الدفعات الجزئية" v={fin.partial_collected} />
            <R l="الدفعة النهائية" v={fin.final_collected} />
            <R l="إجمالي المبلغ المحصّل" v={fin.collected} tot />
            <R l="المبلغ المتبقي على العميل" v={fin.receivable} tot />
          </tbody></table>
        </div>
        <div className="card"><h2>المصروفات والتكاليف</h2>
          <table><tbody>
            <R l="أجور المتعاونين (المتفق عليها)" v={fin.collaborator_fees} />
            <R l="  منها مدفوع" v={fin.collaborator_paid} />
            <R l="  منها قيد الدفع" v={fin.collaborator_pending || 0} />
            <R l="  المتبقي غير المدفوع (يشمل قيد الدفع)" v={fin.collaborator_due} />
            <R l="إيجار المعدات" v={fin.equipment_expenses} />
            <R l="المواصلات" v={fin.transport_expenses} />
            <R l="المصروفات التشغيلية" v={fin.operational_expenses} />
            <R l="مصروفات أخرى" v={fin.misc_expenses} />
            {Number(fin.expenses_pending) > 0 && <R l="  منها مصروفات قيد الدفع" v={fin.expenses_pending} />}
            <R l="إجمالي التكاليف" v={fin.total_costs} tot />
          </tbody></table>
        </div>
        <div className="card"><h2>الأرباح والتدفق النقدي</h2>
          <table><tbody>
            <R l="إجمالي قيمة المشروع" v={fin.agreed_value} />
            <R l="إجمالي التكاليف" v={fin.total_costs} />
            <R l="صافي الربح المتوقع" v={fin.expected_profit} tot />
            <R l="صافي الربح الفعلي (المحصّل − التكاليف)" v={fin.actual_profit} tot />
            <R l="النقد المستلم" v={fin.collected} />
            <R l="النقد المدفوع" v={fin.cash_out} />
            <R l="صافي التدفق النقدي" v={fin.net_cash_flow} tot />
          </tbody></table>
          <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>الربح الفعلي لا يُحتسب إلا من المبالغ المحصّلة، حتى لو صدرت فاتورة. التكاليف تشمل أجور المتعاونين المتفق عليها كاملة. أما التدفق النقدي فيحسب ما دخل وخرج فعلاً.</p>
        </div>
      </div>

      <div className="card">
        <div className="card-head"><h2>الدفعات المستلمة (سندات القبض)</h2>
          {canEdit('doc_RV') && <Link className="btn pri sm" to={`/documents/new?type=RV&project=${project.id}`}>+ سند قبض</Link>}
        </div>
        {rvs.length ? <Table rows={rvs} cols={[
          { k: 'number', l: 'الرقم', r: (x) => <Link to={`/documents/${x.id}`} className="num">{x.number}</Link> },
          { k: 'doc_date', l: 'التاريخ', r: (x) => uiDate(x.doc_date) },
          { k: 'payment_type', l: 'نوع الدفعة', r: (x) => PAY_TYPES[x.payment_type] || '—' },
          { k: 'payment_method', l: 'الطريقة', r: (x) => PAY_METHODS[x.payment_method] || '—' },
          { k: 'amount', l: 'المبلغ', num: true, r: (x) => money(x.amount) },
        ]} /> : <p className="muted">لا توجد دفعات مستلمة.</p>}
        {invs.length > 0 && <p className="muted" style={{ fontSize: 14 }}>الفواتير: {invs.map((i) => <Link key={i.id} to={`/documents/${i.id}`} className="num" style={{ marginInlineEnd: 10 }}>{i.number}</Link>)}</p>}
      </div>

      <div className="card">
        <div className="card-head"><h2>المصروفات (إيصالات الصرف)</h2>{canEdit('expenses') && <button className="btn pri sm" onClick={() => setExp({ project_id: project.id })}>+ مصروف</button>}</div>
        <Loader state={ex} empty="لا توجد مصروفات مسجلة لهذا المشروع.">
          {ex.data && <Table rows={ex.data} cols={[
            { k: 'number', l: 'الرقم', r: (x) => <span className="num">{x.number}</span> },
            { k: 'expense_date', l: 'التاريخ', r: (x) => uiDate(x.expense_date) },
            { k: 'category', l: 'البند', r: (x) => EXPENSE_CATS[x.category] },
            { k: 'payee', l: 'المستفيد' },
            { k: 'amount', l: 'المبلغ', num: true, r: (x) => money(x.amount) },
            { k: 'status', l: 'الحالة', r: (x) => <Badge tone={x.status === 'pending' ? 'warn' : 'ok'}>{EXPENSE_STATUS[x.status || 'paid']}</Badge> },
            { k: 'f', l: 'الإيصال', r: (x) => (x.attachment_path ? <button className="btn sm" onClick={(e) => { e.stopPropagation(); run(() => openFile(x.attachment_path)); }}>عرض</button> : '—') },
          ]} onRow={canEdit('expenses') ? (x) => setExp(x) : undefined} />}
        </Loader>
      </div>
      {exp && <ExpenseForm expense={exp.id ? exp : null} defaults={exp} onClose={() => setExp(null)} onSaved={() => { setExp(null); ex.reload(); reload(); }} />}
    </>
  );
}

function Attachments({ projectId }) {
  const { canEdit } = useApp();
  const [run, busy] = useRun();
  const st = useLoad(() => q(supabase.from('project_attachments').select('*').eq('project_id', projectId).order('uploaded_at', { ascending: false })), [projectId]);
  const upload = (files) => run(async () => {
    for (const file of files) {
      const path = `attachments/${projectId}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`;
      await uploadFile(path, file);
      await q(supabase.from('project_attachments').insert({ project_id: projectId, file_path: path, file_name: file.name }));
    }
    st.reload();
  }, 'تم رفع الملفات.');
  return (
    <div className="card">
      <div className="card-head"><h2>المرفقات</h2>
        {canEdit('projects') && <label className="btn pri sm">{busy ? 'جارٍ الرفع…' : '+ رفع ملفات'}<input type="file" multiple hidden onChange={(e) => { upload([...e.target.files]); e.target.value = ''; }} /></label>}
      </div>
      <Loader state={st} empty="لا توجد مرفقات.">
        <ul className="list-plain">
          {(st.data || []).map((a) => (
            <li key={a.id}><button className="btn sm" onClick={() => run(() => openFile(a.file_path))}>{a.file_name}</button><small className="muted">{uiDate(a.uploaded_at?.slice(0, 10))}</small>
              {canEdit('projects') && <ConfirmButton onConfirm={() => run(async () => { await removeFile(a.file_path); await q(supabase.from('project_attachments').delete().eq('id', a.id)); st.reload(); })} />}
            </li>
          ))}
        </ul>
      </Loader>
    </div>
  );
}

// ربط مستندات صادرة يدوياً (بدون مشروع) بهذا المشروع
function LinkDocs({ project, types, onClose, onDone }) {
  const [type, setType] = useState(types.includes('PQ') ? 'PQ' : types[0]);
  const [search, setSearch] = useState('');
  const [sel, setSel] = useState([]);
  const [run, busy] = useRun();
  const st = useLoad(() => q(supabase.from('documents').select('id,type,number,doc_date,client_id,client_name,project_id,total,amount,status').order('doc_date', { ascending: false })).then((r) => r.filter((x) => !x.project_id)), []);
  const s = search.trim().toLowerCase();
  const rows = (st.data || [])
    .filter((x) => x.type === type && (!s || `${x.number} ${x.client_name}`.toLowerCase().includes(s)))
    .sort((a, b) => (b.client_id === project.client_id) - (a.client_id === project.client_id));
  const toggle = (idv) => setSel((v) => (v.includes(idv) ? v.filter((x) => x !== idv) : [...v, idv]));
  const link = () => run(async () => {
    for (const x of (st.data || []).filter((r) => sel.includes(r.id))) {
      const upd = { project_id: project.id };
      if (!x.client_id && project.client_id) upd.client_id = project.client_id;
      await q(supabase.from('documents').update(upd).eq('id', x.id));
    }
    onDone();
  }, sel.length === 1 ? 'تم ربط المستند بالمشروع.' : `تم ربط ${sel.length} مستندات بالمشروع.`);
  return (
    <Modal wide title={`ربط مستند موجود بالمشروع ${project.number}`} onClose={onClose}
      footer={<><button className="btn pri" onClick={link} disabled={busy || !sel.length}>{busy ? 'لحظة…' : `ربط ${sel.length ? `(${sel.length})` : ''}`}</button><button className="btn" onClick={onClose}>إلغاء</button></>}>
      <p className="note" style={{ marginTop: 0 }}>تظهر هنا المستندات غير المرتبطة بأي مشروع، ومستندات عميل هذا المشروع أولاً. بعد الربط تُحسب قيمتها في مالية المشروع.</p>
      <div className="grid" style={{ marginBottom: 10 }}>
        <Field label="نوع المستند"><select value={type} onChange={(e) => { setType(e.target.value); setSel([]); }}>{types.map((t) => <option key={t} value={t}>{DOC_TYPES[t].plural}</option>)}</select></Field>
        <Field label="بحث"><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="رقم المستند أو اسم العميل" /></Field>
      </div>
      <Loader state={st}>
        {rows.length ? (
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th style={{ width: 36 }} /><th>الرقم</th><th>التاريخ</th><th>العميل</th><th className="n">المبلغ</th><th>الحالة</th></tr></thead>
              <tbody>{rows.map((x) => (
                <tr key={x.id} onClick={() => toggle(x.id)} style={{ cursor: 'pointer' }}>
                  <td><input type="checkbox" checked={sel.includes(x.id)} onChange={() => toggle(x.id)} onClick={(e) => e.stopPropagation()} aria-label={`اختيار ${x.number}`} /></td>
                  <td data-l="الرقم"><span className="num">{x.number}</span>{x.client_id === project.client_id && <Badge tone="ok"> نفس العميل</Badge>}</td>
                  <td data-l="التاريخ">{uiDate(x.doc_date)}</td>
                  <td data-l="العميل">{x.client_name}</td>
                  <td className="n" data-l="المبلغ">{money(x.type === 'RV' ? x.amount : x.total)}</td>
                  <td data-l="الحالة"><Badge>{DOC_STATUS[x.status]}</Badge></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <p className="muted">لا توجد {DOC_TYPES[type].plural} غير مرتبطة بمشروع.</p>}
      </Loader>
    </Modal>
  );
}
