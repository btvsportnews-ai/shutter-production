import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/auth';
import { supabase, q } from '../lib/supabase';
import { Page, Loader, useLoad, useRun, Table, Tabs, Search, Badge } from '../components/ui';
import { DOC_TYPES, DOC_STATUS, PAYMENT_STATUS, money, uiDate } from '../lib/format';

export const docTone = { draft: '', sent: 'info', approved: 'ok', rejected: 'bad', expired: 'warn', issued: 'dark', cancelled: 'bad' };

export default function Documents() {
  const { canView, canEdit } = useApp();
  const types = ['PQ', 'INV', 'DN', 'RV'].filter((t) => canView('doc_' + t));
  const [sp, setSp] = useSearchParams();
  const type = types.includes(sp.get('type')) ? sp.get('type') : types[0];
  const [t, setT] = useState('');
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const nav = useNavigate();
  const [run, busy] = useRun();
  const approve = (x) => run(async () => { await q(supabase.from('documents').update({ status: 'approved' }).eq('id', x.id)); st.reload(); }, `تم اعتماد العرض ${x.number}.`);
  const st = useLoad(async () => {
    const docs = await q(supabase.from('documents').select('id,type,number,doc_date,client_name,total,status,project_id,locked,pdf_path').eq('type', type).order('doc_date', { ascending: false }).order('number', { ascending: false }));
    const bal = type === 'INV' ? await q(supabase.from('invoice_balances').select('id,paid,balance,payment_status')) : [];
    const bm = Object.fromEntries(bal.map((b) => [b.id, b]));
    return docs.map((x) => ({ ...x, bal: bm[x.id] }));
  }, [type]);
  const rows = (st.data || []).filter((x) => (!status || x.status === status) && (!from || x.doc_date >= from) && (!to || x.doc_date <= to) && (!t || `${x.number} ${x.client_name}`.toLowerCase().includes(t.toLowerCase())));
  if (!types.length) return null;
  return (
    <Page title="المستندات الرسمية" actions={canEdit('doc_' + type) && <Link className="btn pri" to={`/documents/new?type=${type}`}>+ {DOC_TYPES[type].ar} جديد</Link>}>
      <Tabs value={type} onChange={(v) => setSp({ type: v })} tabs={types.map((x) => [x, DOC_TYPES[x].plural])} />
      <div className="toolbar">
        <Search value={t} onChange={setT} placeholder="بحث بالرقم أو العميل" />
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="الحالة"><option value="">كل الحالات</option>{Object.entries(DOC_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <label className="row muted">من <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="row muted">إلى <input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
      </div>
      <Loader state={st} empty={`لا توجد ${DOC_TYPES[type].plural} بعد.`}>
        <Table rows={rows} onRow={(x) => nav(`/documents/${x.id}`)} cols={[
          { k: 'number', l: 'الرقم', r: (x) => <span className="num">{x.number}</span> },
          { k: 'doc_date', l: 'التاريخ', r: (x) => uiDate(x.doc_date) },
          { k: 'client_name', l: 'العميل' },
          { k: 'total', l: 'المبلغ (د.ب)', num: true, r: (x) => money(x.total) },
          type === 'INV' && { k: 'b', l: 'المتبقي', num: true, r: (x) => money(x.bal?.balance) },
          type === 'INV' && { k: 'ps', l: 'التحصيل', r: (x) => x.bal && <Badge tone={{ paid: 'ok', partial: 'warn', unpaid: 'bad' }[x.bal.payment_status]}>{PAYMENT_STATUS[x.bal.payment_status]}</Badge> },
          { k: 'status', l: 'الحالة', r: (x) => <><Badge tone={docTone[x.status]}>{DOC_STATUS[x.status]}</Badge>{x.locked && <> <Badge>مقفل</Badge></>}</> },
          type === 'PQ' && { k: 'ap', l: 'الاعتماد', r: (x) => (x.status === 'approved' ? <Badge tone="ok">✓ معتمد</Badge> : ['cancelled', 'rejected', 'expired'].includes(x.status) ? '—' : canEdit('doc_PQ') && !x.locked ? <button className="btn sm" style={{ borderColor: 'var(--ok)', color: 'var(--ok)', fontWeight: 700 }} disabled={busy} onClick={(e) => { e.stopPropagation(); approve(x); }}>✓ اعتماد</button> : '—') },
          { k: 'pdf', l: 'PDF', r: (x) => (x.pdf_path ? '✓' : '—') },
        ].filter(Boolean)} foot={{ total: money(rows.filter((r) => r.status !== 'cancelled').reduce((a, r) => a + Number(r.total), 0)) }} />
      </Loader>
    </Page>
  );
}
