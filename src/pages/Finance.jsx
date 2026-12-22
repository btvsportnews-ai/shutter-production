import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase, q } from '../lib/supabase';
import { Page, Loader, useLoad, Table, Tabs, Stat, Badge, Search } from '../components/ui';
import { money, uiDate, PAYMENT_STATUS, DOC_STATUS } from '../lib/format';

export default function Finance() {
  const [tab, setTab] = useState('quotes');
  const [all, setAll] = useState(false);
  const [t, setT] = useState('');
  const nav = useNavigate();
  const st = useLoad(async () => {
    const [qf, pf, inv, clients] = await Promise.all([q(supabase.from('quotation_finance').select('*').order('doc_date', { ascending: false })), q(supabase.from('project_finance').select('*').order('request_date', { ascending: false })), q(supabase.from('invoice_balances').select('*').order('doc_date', { ascending: false })), q(supabase.from('clients').select('id,name'))]);
    const cm = Object.fromEntries(clients.map((c) => [c.id, c.name]));
    return { qf, pf: pf.map((p) => ({ ...p, client: cm[p.client_id] || '—' })), inv };
  }, []);
  const d = st.data;
  const s = (k) => (d?.pf || []).reduce((a, r) => a + Number(r[k] || 0), 0);
  const f = (r) => !t || `${r.number} ${r.name || ''} ${r.client || r.client_name || ''}`.toLowerCase().includes(t.toLowerCase());
  return (
    <Page title="المالية" sub="الإيرادات والمصروفات والأرباح لكل عرض سعر معتمد ولكل مشروع">
      <Loader state={st}>
        {d && (
          <>
            {tab === 'quotes' && (() => {
              const A = d.qf.filter((x) => x.counted), S = (k) => A.reduce((a, r) => a + Number(r[k] || 0), 0);
              return (
                <div className="stats">
                  <Stat label="عروض الأسعار المعتمدة" value={S('value')} money tone="dark" hint={`${A.length} عرض معتمد`} />
                  <Stat label="الفواتير الصادرة منها" value={S('invoiced')} money tone="info" />
                  <Stat label="المحصّل" value={S('collected')} money tone="ok" />
                  <Stat label="المتبقي على العملاء" value={S('receivable')} money tone="bad" />
                  <Stat label="المصروفات المرتبطة" value={S('costs')} money tone="bad" />
                  <Stat label="صافي الربح" value={S('profit')} money tone="gold" hint="المحصّل − المصروفات" />
                </div>
              );
            })()}
            {tab !== 'quotes' && <div className="stats">
              <Stat label="قيمة المشاريع المتفق عليها" value={s('agreed_value')} money tone="dark" />
              <Stat label="الفواتير الصادرة" value={s('invoiced')} money tone="info" />
              <Stat label="المحصّل" value={s('collected')} money tone="ok" />
              <Stat label="المتبقي على العملاء" value={s('receivable')} money tone="bad" />
              <Stat label="إجمالي التكاليف" value={s('total_costs')} money tone="bad" />
              <Stat label="صافي الربح الفعلي" value={s('actual_profit')} money tone="gold" />
              <Stat label="صافي التدفق النقدي" value={s('net_cash_flow')} money tone="ok" />
            </div>}
            <Tabs value={tab} onChange={setTab} tabs={[['quotes', 'مالية عروض الأسعار'], ['projects', 'مالية المشاريع'], ['invoices', 'تحصيل الفواتير']]} />
            <div className="toolbar"><Search value={t} onChange={setT} /></div>
            {tab === 'quotes' && <label className="chk" style={{ marginBottom: 10 }}><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> إظهار العروض غير المعتمدة أيضاً (لا تُحتسب في الأرقام)</label>}
            {tab === 'quotes' && (
              <Table rows={d.qf.filter((x) => (all ? true : x.counted) && f({ ...x, name: '' }))} rowKey="quotation_id" onRow={(x) => nav(`/documents/${x.quotation_id}`)} cols={[
                { k: 'number', l: 'عرض السعر', r: (x) => <span className="num">{x.number}</span> },
                { k: 'client_name', l: 'العميل' },
                { k: 'status', l: 'الحالة', r: (x) => <Badge tone={x.counted ? 'ok' : 'warn'}>{DOC_STATUS[x.status]}</Badge> },
                { k: 'value', l: 'القيمة', num: true, r: (x) => money(x.value) },
                { k: 'invoiced', l: 'الفواتير', num: true, r: (x) => money(x.invoiced) },
                { k: 'collected', l: 'المحصّل', num: true, r: (x) => money(x.collected) },
                { k: 'receivable', l: 'المتبقي', num: true, r: (x) => money(x.receivable) },
                { k: 'costs', l: 'المصروفات', num: true, r: (x) => money(x.costs) },
                { k: 'profit', l: 'صافي الربح', num: true, r: (x) => <b className="num">{money(x.profit)}</b> },
              ]} foot={Object.fromEntries(['value', 'invoiced', 'collected', 'receivable', 'costs', 'profit'].map((k) => [k, money(d.qf.filter((x) => x.counted && f({ ...x, name: '' })).reduce((a, r) => a + Number(r[k] || 0), 0))]))} />
            )}
            {tab === 'projects' && (
              <Table rows={d.pf.filter(f)} rowKey="project_id" onRow={(p) => nav(`/projects/${p.project_id}`)} cols={[
                { k: 'number', l: 'المشروع', r: (p) => <><span className="num">{p.number}</span> {p.name}</> },
                { k: 'client', l: 'العميل' },
                { k: 'agreed_value', l: 'القيمة', num: true, r: (p) => money(p.agreed_value) },
                { k: 'collected', l: 'المحصّل', num: true, r: (p) => money(p.collected) },
                { k: 'receivable', l: 'المتبقي', num: true, r: (p) => money(p.receivable) },
                { k: 'total_costs', l: 'التكاليف', num: true, r: (p) => money(p.total_costs) },
                { k: 'expected_profit', l: 'الربح المتوقع', num: true, r: (p) => money(p.expected_profit) },
                { k: 'actual_profit', l: 'الربح الفعلي', num: true, r: (p) => money(p.actual_profit) },
                { k: 'net_cash_flow', l: 'التدفق النقدي', num: true, r: (p) => money(p.net_cash_flow) },
              ]} foot={Object.fromEntries(['agreed_value', 'collected', 'receivable', 'total_costs', 'expected_profit', 'actual_profit', 'net_cash_flow'].map((k) => [k, money(d.pf.filter(f).reduce((a, r) => a + Number(r[k]), 0))]))} />
            )}
            {tab === 'invoices' && (
              <Table rows={d.inv.filter(f)} onRow={(i) => nav(`/documents/${i.id}`)} cols={[
                { k: 'number', l: 'الفاتورة', r: (i) => <span className="num">{i.number}</span> },
                { k: 'doc_date', l: 'التاريخ', r: (i) => uiDate(i.doc_date) },
                { k: 'client_name', l: 'العميل' },
                { k: 'total', l: 'الإجمالي', num: true, r: (i) => money(i.total) },
                { k: 'paid', l: 'المحصّل', num: true, r: (i) => money(i.paid) },
                { k: 'balance', l: 'المتبقي', num: true, r: (i) => <b className="num">{money(i.balance)}</b> },
                { k: 'payment_status', l: 'الحالة', r: (i) => <Badge tone={{ paid: 'ok', partial: 'warn', unpaid: 'bad' }[i.payment_status]}>{PAYMENT_STATUS[i.payment_status]}</Badge> },
                { k: 'a', l: '', r: (i) => (i.payment_status === 'unpaid' || i.payment_status === 'partial' ? <Link className="btn sm" onClick={(e) => e.stopPropagation()} to={`/documents/new?type=RV&invoice=${i.id}`}>تسجيل دفعة</Link> : '') },
              ]} />
            )}
          </>
        )}
      </Loader>
    </Page>
  );
}
