import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { useApp } from '../lib/auth';
import { supabase, q } from '../lib/supabase';
import { Page, Loader, Field, Stat, useLoad, useRun } from '../components/ui';
import { money, uiDate, today, PAYMENT_STATUS, safeFileName } from '../lib/format';
import { buildDocument } from '../docs/render';
import { pagesToPdf, downloadBlob, printPages } from '../docs/pdf';

// طلب مستحقات / كشف حساب عميل: الفواتير الصادرة غير المسددة (كلياً أو جزئياً) مع رقم الفاتورة ورقم عرض السعر
export default function Statement() {
  const { settings, brand } = useApp();
  const [sp, setSp] = useSearchParams();
  const [client, setClient] = useState(sp.get('client') || '');
  const [asof, setAsof] = useState(today());
  const [stamp, setStamp] = useState(true);
  const [run, busy] = useRun();

  const st = useLoad(async () => {
    const [clients, inv, docs, projects] = await Promise.all([
      q(supabase.from('clients').select('id,name,country,city').order('name')),
      q(supabase.from('invoice_balances').select('*').order('doc_date')),
      q(supabase.from('documents').select('id,type,number,status,project_id,source_document_id,created_at').in('type', ['PQ', 'INV'])),
      q(supabase.from('projects').select('id,number,name')),
    ]);
    return { clients, inv, docs, projects };
  }, []);

  const data = useMemo(() => {
    const D = st.data; if (!D || !client) return null;
    const c = D.clients.find((x) => x.id === client); if (!c) return null;
    const byId = Object.fromEntries(D.docs.map((x) => [x.id, x]));
    const pm = Object.fromEntries(D.projects.map((p) => [p.id, p]));
    // رقم عرض السعر: المرتبط بالفاتورة، وإلا آخر عرض سعر صالح في نفس المشروع
    const pqFor = (i) => {
      const inv = byId[i.id];
      if (inv?.source_document_id && byId[inv.source_document_id]?.type === 'PQ') return byId[inv.source_document_id].number;
      if (!i.project_id) return '';
      const pqs = D.docs.filter((x) => x.type === 'PQ' && x.project_id === i.project_id && !['cancelled', 'rejected'].includes(x.status)).sort((a, b) => b.created_at.localeCompare(a.created_at));
      return pqs[0]?.number || '';
    };
    const rows = D.inv
      .filter((i) => i.client_id === client && i.payment_status !== 'cancelled' && Number(i.balance) > 0.0005 && i.doc_date <= asof)
      .map((i) => ({
        ...i, pq: pqFor(i), project: pm[i.project_id]?.name || '', projectNo: pm[i.project_id]?.number || '',
        days: Math.max(0, Math.round((new Date(asof) - new Date(i.doc_date)) / 864e5)),
      }));
    const total_due = Math.round(rows.reduce((a, r) => a + Number(r.balance), 0) * 1000) / 1000;
    const doc = {
      type: 'SOA', number: `SOA-${asof.replaceAll('-', '')}`, doc_date: asof, client_name: c.name, client_country: c.country || '', client_city: c.city || '',
      rows, total_due, show_stamp: stamp, show_signature: stamp,
    };
    return { c, rows, total_due, doc, invTotal: rows.reduce((a, r) => a + Number(r.total), 0), paid: rows.reduce((a, r) => a + Number(r.paid), 0) };
  }, [st.data, client, asof, stamp]);

  // معاينة A4
  const pv = useRef(), pvw = useRef();
  const fit = () => {
    if (!pv.current || !pvw.current) return;
    const s = Math.min(1, pvw.current.clientWidth / 794);
    pv.current.style.transform = `scale(${s})`;
    pvw.current.style.height = `${pv.current.scrollHeight * s}px`;
  };
  useEffect(() => {
    if (!pv.current) return;
    if (!data || !data.rows.length || !settings) { pv.current.innerHTML = ''; fit(); return; }
    buildDocument(pv.current, data.doc, settings, brand); fit();
  }, [data, settings, brand]); // eslint-disable-line
  useEffect(() => { if (!pvw.current) return undefined; const ro = new ResizeObserver(fit); ro.observe(pvw.current); return () => ro.disconnect(); }, [data]);

  const fname = data ? safeFileName(`Statement ${data.c.name} ${asof}`) : '';
  const pdf = () => run(async () => {
    await document.fonts.ready;
    let s = document.getElementById('doc-stage'); if (!s) { s = document.createElement('div'); s.id = 'doc-stage'; document.body.append(s); }
    buildDocument(s, data.doc, settings, brand);
    await Promise.all([...s.querySelectorAll('img')].map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; }))));
    try { downloadBlob(await pagesToPdf([...s.querySelectorAll('.pg')]), `${fname}.pdf`); } finally { s.innerHTML = ''; }
  });
  const excel = () => run(async () => {
    const head = ['رقم الفاتورة', 'رقم عرض السعر', 'تاريخ الفاتورة', 'المشروع', 'قيمة الفاتورة', 'المدفوع', 'المتبقي', 'عدد الأيام', 'حالة التحصيل'];
    const body = data.rows.map((r) => [r.number, r.pq, uiDate(r.doc_date), [r.projectNo, r.project].filter(Boolean).join(' — '), Number(r.total), Number(r.paid), Number(r.balance), r.days, PAYMENT_STATUS[r.payment_status]]);
    const ws = XLSX.utils.aoa_to_sheet([[`Shutter Production — طلب مستحقات: ${data.c.name}`], [`حتى تاريخ ${uiDate(asof)}`], [], head, ...body, ['الإجمالي المستحق', '', '', '', '', '', data.total_due]]);
    ws['!cols'] = [16, 16, 13, 34, 13, 12, 13, 10, 14].map((wch) => ({ wch }));
    const wb = XLSX.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
    XLSX.utils.book_append_sheet(wb, ws, 'المستحقات');
    downloadBlob(new Blob([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${fname}.xlsx`);
  });
  const print = () => run(() => printPages((root) => buildDocument(root, data.doc, settings, brand)));

  const pick = (v) => { setClient(v); setSp(v ? { client: v } : {}, { replace: true }); };
  const has = data && data.rows.length > 0;
  return (
    <Page title="طلب مستحقات" sub="كشف بالفواتير الصادرة غير المسددة لعميل معيّن، مع رقم الفاتورة ورقم عرض السعر"
      actions={has && <><button className="btn" onClick={excel} disabled={busy}>Excel</button><button className="btn" onClick={print} disabled={busy}>طباعة</button><button className="btn pri" onClick={pdf} disabled={busy}>{busy ? 'لحظة…' : 'تصدير PDF'}</button></>}>
      <Loader state={st}>
        {st.data && (
          <>
            <div className="card" style={{ marginBottom: 14 }}>
              <div className="grid">
                <Field label="العميل / الشركة"><select value={client} onChange={(e) => pick(e.target.value)}><option value="">— اختر العميل —</option>{st.data.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
                <Field label="حتى تاريخ"><input type="date" value={asof} onChange={(e) => setAsof(e.target.value || today())} /></Field>
                <label className="chk" style={{ alignSelf: 'end' }}><input type="checkbox" checked={stamp} onChange={(e) => setStamp(e.target.checked)} /> الختم والتوقيع</label>
              </div>
            </div>
            {!client && <div className="empty">اختر العميل لعرض الفواتير المستحقة عليه.</div>}
            {data && !has && <div className="empty">لا توجد فواتير مستحقة على {data.c.name} حتى {uiDate(asof)}.</div>}
            {has && (
              <>
                <div className="stats">
                  <Stat label="عدد الفواتير المستحقة" value={data.rows.length} />
                  <Stat label="قيمة الفواتير" value={data.invTotal} money tone="dark" />
                  <Stat label="المدفوع منها" value={data.paid} money tone="ok" />
                  <Stat label="الإجمالي المستحق" value={data.total_due} money tone="bad" />
                </div>
                <div className="table-wrap" style={{ marginBottom: 16 }}>
                  <table className="tbl">
                    <thead><tr><th>رقم الفاتورة</th><th>رقم عرض السعر</th><th>التاريخ</th><th>المشروع</th><th className="n">قيمة الفاتورة</th><th className="n">المدفوع</th><th className="n">المتبقي</th><th className="n">الأيام</th></tr></thead>
                    <tbody>{data.rows.map((r) => <tr key={r.id}><td data-l="رقم الفاتورة"><Link to={`/documents/${r.id}`}>{r.number}</Link></td><td data-l="رقم عرض السعر">{r.pq || '—'}</td><td data-l="التاريخ">{uiDate(r.doc_date)}</td><td data-l="المشروع">{[r.projectNo, r.project].filter(Boolean).join(' — ')}</td><td className="n" data-l="قيمة الفاتورة">{money(r.total)}</td><td className="n" data-l="المدفوع">{money(r.paid)}</td><td className="n" data-l="المتبقي"><b>{money(r.balance)}</b></td><td className="n" data-l="الأيام">{r.days}</td></tr>)}</tbody>
                    <tfoot><tr><td colSpan={6}>الإجمالي المستحق</td><td className="n"><b>{money(data.total_due)}</b></td><td /></tr></tfoot>
                  </table>
                </div>
                <div className="preview" ref={pvw} aria-label="معاينة طلب المستحقات"><div className="preview-inner" ref={pv} /></div>
              </>
            )}
          </>
        )}
      </Loader>
    </Page>
  );
}
