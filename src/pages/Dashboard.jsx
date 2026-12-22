import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/auth';
import { supabase, q } from '../lib/supabase';
import { Page, Stat, Loader, useLoad, Badge } from '../components/ui';
import { money, PROJECT_STATUS, uiDate, today } from '../lib/format';

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

export default function Dashboard() {
  const { canView, profile } = useApp();
  const fin = canView('finance');
  const [year, setYear] = useState(+today().slice(0, 4));
  const st = useLoad(async () => {
    const projects = canView('projects') ? await q(supabase.from('projects').select('id,number,name,status,execution_date,client_id').order('created_at', { ascending: false })) : [];
    let pf = [], docs = [], exp = [], expAll = [], invb = [], qf = [], openPQ = [];
    if (fin) {
      pf = await q(supabase.from('project_finance').select('*'));
      invb = await q(supabase.from('invoice_balances').select('*'));
      expAll = await q(supabase.from('expenses').select('amount,expense_date,paid_at,status'));
      exp = expAll.filter((e) => e.status !== 'pending').map((e) => ({ ...e, expense_date: e.paid_at || e.expense_date }));
      qf = await q(supabase.from('quotation_finance').select('value,counted'));
    }
    if (canView('doc_INV') || canView('doc_RV')) docs = await q(supabase.from('documents').select('type,doc_date,total,status').in('type', ['INV', 'RV']).neq('status', 'cancelled'));
    if (canView('doc_PQ')) openPQ = await q(supabase.from('documents').select('id,number,client_name,total,doc_date,status').eq('type', 'PQ').in('status', ['draft', 'sent']).order('doc_date', { ascending: false }).limit(6));
    return { projects, pf, docs, exp, expAll, invb, qf, openPQ };
  }, []);

  return (
    <Page title={`أهلاً ${profile.full_name || ''}`} sub="ملخص المشاريع والمالية">
      <Loader state={st}>
        {st.data && <Body d={st.data} fin={fin} year={year} setYear={setYear} />}
      </Loader>
    </Page>
  );
}

function Body({ d, fin, year, setYear }) {
  const count = (s) => d.projects.filter((p) => p.status === s).length;
  const sum = (arr, k) => arr.reduce((a, r) => a + Number(r[k] || 0), 0);
  // الأرقام المالية من المستندات مباشرة (لا تعتمد على المشاريع): عروض الأسعار المعتمدة فقط تُحتسب
  const live = d.invb.filter((i) => i.payment_status !== 'cancelled');
  const approved = d.qf.filter((x) => x.counted), approvedValue = sum(approved, 'value');
  const invoiced = sum(live, 'total'), collected = sum(d.docs.filter((x) => x.type === 'RV'), 'total'), costs = sum(d.expAll, 'amount'), pendingCosts = sum(d.expAll.filter((e) => e.status === 'pending'), 'amount');
  const outstandingInv = d.invb.filter((i) => i.payment_status !== 'cancelled').reduce((a, i) => a + Number(i.balance), 0);
  const years = [...new Set([+today().slice(0, 4), ...d.docs.map((x) => +x.doc_date.slice(0, 4)), ...d.exp.map((x) => +x.expense_date.slice(0, 4))])].sort((a, b) => b - a);
  const months = MONTHS.map((m, i) => {
    const key = `${year}-${String(i + 1).padStart(2, '0')}`;
    const inv = d.docs.filter((x) => x.type === 'INV' && x.doc_date.startsWith(key)).reduce((a, x) => a + Number(x.total), 0);
    const rv = d.docs.filter((x) => x.type === 'RV' && x.doc_date.startsWith(key)).reduce((a, x) => a + Number(x.total), 0);
    const ex = d.exp.filter((x) => x.expense_date.startsWith(key)).reduce((a, x) => a + Number(x.amount), 0);
    return { m, inv, rv, ex, net: rv - ex };
  });
  const max = Math.max(1, ...months.map((m) => Math.max(m.inv, m.rv, m.ex)));
  const yt = months.reduce((a, m) => ({ inv: a.inv + m.inv, rv: a.rv + m.rv, ex: a.ex + m.ex, net: a.net + m.net }), { inv: 0, rv: 0, ex: 0, net: 0 });

  return (
    <>
      <div className="stats">
        <Stat label="إجمالي المشاريع" value={d.projects.length} tone="dark" />
        <Stat label="مشاريع جديدة" value={count('new')} tone="info" />
        <Stat label="قيد التنفيذ" value={count('in_progress')} tone="gold" />
        <Stat label="مكتملة" value={count('completed') + count('closed')} tone="ok" />
        <Stat label="بانتظار التحصيل" value={count('awaiting_payment')} tone="bad" />
      </div>
      {fin && (
        <div className="stats">
          <Stat label="عروض الأسعار المعتمدة" value={approvedValue} money tone="dark" hint={`${approved.length} عرض معتمد — الملغى والمرفوض وغير المعتمد لا يُحتسب`} />
          <Stat label="إجمالي الإيرادات (الفواتير)" value={invoiced} money tone="dark" hint="كل الفواتير غير الملغاة" />
          <Stat label="المحصّل فعلياً" value={collected} money tone="gold" hint="من سندات القبض" />
          <Stat label="المتبقي على العملاء" value={outstandingInv} money tone="info" hint="فواتير صادرة غير محصلة" />
          <Stat label="إجمالي المصروفات والتكاليف" value={costs} money tone="bad" hint={pendingCosts ? `منها ${money(pendingCosts)} د.ب قيد الدفع` : 'كل إيصالات الصرف'} />
          <Stat label="صافي الربح" value={collected - costs} money tone="ok" hint="المحصّل فعلاً − المصروفات (غير المحصّل لا يُحسب ربحاً)" />
          <Stat label="المبالغ غير المدفوعة للمتعاونين" value={sum(d.pf, 'collaborator_due') - sum(d.pf, 'collaborator_pending')} money tone="bad" hint={`لم تُدفع ولم تُسجَّل قيد الدفع — الإجمالي غير المصروف ${money(sum(d.pf, 'collaborator_due'))}`} />
          <Stat label="مبالغ معلّقة للمتعاونين" value={sum(d.pf, 'collaborator_pending')} money tone="gold" hint="مسجّلة «قيد الدفع» ولم تُصرف بعد" />
          <Stat label="المحصّل بعد خصم أجور المتعاونين" value={collected - sum(d.pf, 'collaborator_fees')} money tone="ok" hint={`المحصّل ${money(collected)} − أجور المتعاونين ${money(sum(d.pf, 'collaborator_fees'))}`} />
        </div>
      )}

      {fin && (
        <div className="card">
          <div className="card-head">
            <h2>الملخص المالي الشهري</h2>
            <select value={year} onChange={(e) => setYear(+e.target.value)} style={{ width: 'auto' }} aria-label="السنة">{years.map((y) => <option key={y}>{y}</option>)}</select>
          </div>
          <div className="row muted" style={{ fontSize: 14, marginBottom: 8, gap: 16 }}>
            <span><i style={{ display: 'inline-block', width: 12, height: 12, background: '#141b22', borderRadius: 3 }} /> الفواتير</span>
            <span><i style={{ display: 'inline-block', width: 12, height: 12, background: '#f9b232', borderRadius: 3 }} /> المحصّل</span>
            <span><i style={{ display: 'inline-block', width: 12, height: 12, background: '#c9473f', borderRadius: 3 }} /> المصروفات المدفوعة</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12,minmax(0,1fr))', gap: 6, alignItems: 'end', height: 170, borderBottom: '1px solid var(--line)', marginBottom: 6 }}>
            {months.map((m) => (
              <div key={m.m} style={{ display: 'flex', gap: 2, alignItems: 'end', height: '100%' }} title={`${m.m}: فواتير ${money(m.inv)} / محصّل ${money(m.rv)} / مصروفات ${money(m.ex)}`}>
                {[[m.inv, '#141b22'], [m.rv, '#f9b232'], [m.ex, '#c9473f']].map(([v, c], i) => <div key={i} style={{ flex: 1, height: `${(v / max) * 100}%`, minHeight: v ? 2 : 0, background: c, borderRadius: '3px 3px 0 0' }} />)}
              </div>
            ))}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12,minmax(0,1fr))', gap: 6, fontSize: 11.5, textAlign: 'center', color: 'var(--mute)' }}>{months.map((m) => <span key={m.m}>{m.m.slice(0, 3)}</span>)}</div>
          <div className="table-wrap" style={{ marginTop: 14 }}>
            <table className="tbl">
              <thead><tr><th>الشهر</th><th className="n">الفواتير</th><th className="n">المحصّل</th><th className="n">المصروفات المدفوعة</th><th className="n">صافي التدفق النقدي</th></tr></thead>
              <tbody>{months.filter((m) => m.inv || m.rv || m.ex).map((m) => (
                <tr key={m.m}><td data-l="الشهر">{m.m}</td><td className="n" data-l="الفواتير">{money(m.inv)}</td><td className="n" data-l="المحصّل">{money(m.rv)}</td><td className="n" data-l="المصروفات">{money(m.ex)}</td><td className="n" data-l="صافي التدفق">{money(m.net)}</td></tr>
              ))}</tbody>
              <tfoot><tr><td data-l="">إجمالي {year}</td><td className="n" data-l="الفواتير">{money(yt.inv)}</td><td className="n" data-l="المحصّل">{money(yt.rv)}</td><td className="n" data-l="المصروفات">{money(yt.ex)}</td><td className="n" data-l="صافي التدفق">{money(yt.net)}</td></tr></tfoot>
            </table>
          </div>
        </div>
      )}

      <div className="fin" style={{ marginTop: 14 }}>
        {d.projects.length > 0 && (
          <div className="card">
            <div className="card-head"><h2>آخر المشاريع</h2><Link to="/projects" className="btn sm">كل المشاريع</Link></div>
            <ul className="list-plain">
              {d.projects.slice(0, 7).map((p) => (
                <li key={p.id}><Link to={`/projects/${p.id}`}>{p.name}</Link><span className="row"><small className="muted num">{p.number}</small><Badge tone={{ new: 'info', in_progress: 'gold', completed: 'ok', awaiting_payment: 'bad' }[p.status]}>{PROJECT_STATUS[p.status]}</Badge></span></li>
              ))}
            </ul>
          </div>
        )}
        {d.openPQ.length > 0 && (
          <div className="card">
            <div className="card-head"><h2>عروض أسعار مفتوحة</h2><Link to="/documents?type=PQ" className="btn sm">كل العروض</Link></div>
            <ul className="list-plain">
              {d.openPQ.map((x) => <li key={x.id}><Link to={`/documents/${x.id}`}>{x.number}</Link><span>{x.client_name}</span><span className="num">{money(x.total)} د.ب</span><small className="muted">{uiDate(x.doc_date)}</small></li>)}
            </ul>
          </div>
        )}
        {!d.projects.length && <div className="empty">لا توجد مشاريع بعد. ابدأ بإضافة عميل ثم مشروع.</div>}
      </div>
    </>
  );
}
