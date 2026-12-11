import { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import { useApp } from '../lib/auth';
import { supabase, q } from '../lib/supabase';
import { Page, Loader, useLoad, useRun } from '../components/ui';
import { money, uiDate, today, PROJECT_STATUS, SERVICE_TYPES, EXPENSE_CATS, EXPENSE_STATUS, PAY_METHODS, PAY_TYPES, DOC_STATUS, PAYMENT_STATUS, safeFileName } from '../lib/format';
import { downloadBlob } from '../docs/pdf';

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const sum = (rows, k) => rows.reduce((a, r) => a + Number(r[k] || 0), 0);

// تعريف التقارير: كل تقرير يرجع الأعمدة والصفوف والإجماليات
const REPORTS = [
  { k: 'revenue', l: 'تقرير الإيرادات (الفواتير)', need: ['doc_INV'], build: (D, F) => {
    const rows = D.inv.filter((i) => F.match(i, i.doc_date)).map((i) => ({ ...i, date: uiDate(i.doc_date), st: PAYMENT_STATUS[i.payment_status] }));
    return { cols: [['number', 'الفاتورة'], ['date', 'التاريخ'], ['client_name', 'العميل'], ['project', 'المشروع'], ['total', 'الإجمالي', 1], ['paid', 'المحصّل', 1], ['balance', 'المتبقي', 1], ['st', 'التحصيل']], rows, tot: ['total', 'paid', 'balance'] };
  } },
  { k: 'expenses', l: 'تقرير المصروفات', need: ['expenses', 'finance'], any: true, build: (D, F) => {
    const rows = D.exp.filter((e) => F.match(e, e.expense_date)).map((e) => ({ ...e, date: uiDate(e.expense_date), cat: EXPENSE_CATS[e.category], m: PAY_METHODS[e.payment_method], st: EXPENSE_STATUS[e.status || 'paid'], paidAmt: e.status === 'pending' ? 0 : Number(e.amount), pendAmt: e.status === 'pending' ? Number(e.amount) : 0 }));
    return { cols: [['number', 'الرقم'], ['date', 'التاريخ'], ['cat', 'البند'], ['payee', 'المستفيد'], ['project', 'المشروع'], ['m', 'الطريقة'], ['st', 'الحالة'], ['paidAmt', 'مدفوع', 1], ['pendAmt', 'قيد الدفع', 1]], rows, tot: ['paidAmt', 'pendAmt'] };
  } },
  { k: 'profit', l: 'تقرير الأرباح', need: ['finance'], build: (D, F) => {
    const rows = D.pf.filter((p) => F.match({ client_id: p.client_id, project_id: p.project_id }, p.request_date)).map((p) => ({ ...p, project: `${p.number} ${p.name}` }));
    return { cols: [['project', 'المشروع'], ['client', 'العميل'], ['agreed_value', 'القيمة', 1], ['invoiced', 'الفواتير', 1], ['total_costs', 'التكاليف', 1], ['expected_profit', 'الربح المتوقع', 1], ['actual_profit', 'الربح الفعلي', 1], ['net_cash_flow', 'التدفق النقدي', 1]], rows, tot: ['agreed_value', 'invoiced', 'total_costs', 'expected_profit', 'actual_profit', 'net_cash_flow'] };
  } },
  { k: 'projects', l: 'تقرير المشاريع', need: ['projects'], build: (D, F) => {
    const rows = D.projects.filter((p) => F.match({ client_id: p.client_id, project_id: p.id }, p.request_date)).map((p) => ({ ...p, st: PROJECT_STATUS[p.status], svc: SERVICE_TYPES[p.service_type], req: uiDate(p.request_date), exe: uiDate(p.execution_date), value: D.pfm[p.id]?.agreed_value }));
    const cols = [['number', 'الرقم'], ['name', 'المشروع'], ['client', 'العميل'], ['svc', 'الخدمة'], ['req', 'الطلب'], ['exe', 'التنفيذ'], ['st', 'الحالة']];
    if (D.fin) cols.push(['value', 'القيمة', 1]);
    return { cols, rows, tot: D.fin ? ['value'] : [] };
  } },
  { k: 'collabs', l: 'تقرير مستحقات المتعاونين', need: ['collaborators'], build: (D) => {
    const rows = D.cb.map((c) => ({ ...c, kind_l: c.kind === 'staff' ? 'طاقم' : 'متعاون' }));
    return { cols: [['name', 'الاسم'], ['kind_l', 'النوع'], ['specialty', 'التخصص'], ['projects_count', 'المشاريع', 1], ['total_due', 'المستحقات', 1], ['total_paid', 'المدفوع', 1], ['total_pending', 'قيد الدفع', 1], ['remaining', 'المتبقي', 1]], rows, tot: ['total_due', 'total_paid', 'total_pending', 'remaining'] };
  } },
  { k: 'collected', l: 'تقرير المبالغ المحصلة والمتبقية', need: ['finance'], build: (D, F) => {
    const rows = D.pf.filter((p) => F.match({ client_id: p.client_id, project_id: p.project_id }, p.request_date)).map((p) => ({ ...p, project: `${p.number} ${p.name}` }));
    return { cols: [['project', 'المشروع'], ['client', 'العميل'], ['agreed_value', 'القيمة المتفق عليها', 1], ['advance_collected', 'دفعات مقدمة', 1], ['partial_collected', 'دفعات جزئية', 1], ['final_collected', 'دفعات نهائية', 1], ['collected', 'إجمالي المحصّل', 1], ['receivable', 'المتبقي', 1]], rows, tot: ['agreed_value', 'advance_collected', 'partial_collected', 'final_collected', 'collected', 'receivable'] };
  } },
  { k: 'vouchers', l: 'تقرير سندات القبض والصرف', need: ['doc_RV', 'expenses'], any: true, build: (D, F) => {
    const a = D.rv.filter((r) => r.status !== 'cancelled' && F.match(r, r.doc_date)).map((r) => ({ id: r.id, d: r.doc_date, number: r.number, kind: 'قبض', party: r.client_name, project: r.project, desc: PAY_TYPES[r.payment_type] || '', m: PAY_METHODS[r.payment_method], in: Number(r.amount), out: 0 }));
    const b = D.exp.filter((e) => e.status !== 'pending' && F.match(e, e.paid_at || e.expense_date)).map((e) => ({ id: e.id, d: e.paid_at || e.expense_date, number: e.number, kind: 'صرف', party: e.payee, project: e.project, desc: EXPENSE_CATS[e.category], m: PAY_METHODS[e.payment_method], in: 0, out: Number(e.amount) }));
    const rows = [...a, ...b].sort((x, y) => x.d.localeCompare(y.d)).map((r) => ({ ...r, date: uiDate(r.d) }));
    return { cols: [['date', 'التاريخ'], ['number', 'الرقم'], ['kind', 'النوع'], ['party', 'الطرف'], ['project', 'المشروع'], ['desc', 'البيان'], ['m', 'الطريقة'], ['in', 'مقبوض', 1], ['out', 'مدفوع', 1]], rows, tot: ['in', 'out'] };
  } },
  { k: 'quotes', l: 'تقرير عروض الأسعار', need: ['doc_PQ'], build: (D, F) => {
    const rows = D.pq.filter((p) => F.match(p, p.doc_date)).map((p) => ({ ...p, date: uiDate(p.doc_date), st: DOC_STATUS[p.status], conv: D.convertedPQ.has(p.id) ? 'نعم' : '' }));
    const conv = rows.filter((r) => r.conv).length;
    return { cols: [['number', 'الرقم'], ['date', 'التاريخ'], ['client_name', 'العميل'], ['project', 'المشروع'], ['st', 'الحالة'], ['conv', 'تحوّل لفاتورة'], ['total', 'المبلغ', 1]], rows, tot: ['total'], note: rows.length ? `نسبة التحويل إلى فواتير: ${Math.round((conv / rows.length) * 100)}% (${conv} من ${rows.length})` : '' };
  } },
  { k: 'monthly', l: 'التقرير الشهري والسنوي', need: ['finance'], build: (D, F) => {
    const y = F.year;
    const rows = MONTHS.map((m, i) => {
      const key = `${y}-${String(i + 1).padStart(2, '0')}`;
      const inv = sum(D.inv.filter((x) => x.doc_date.startsWith(key) && F.matchCP(x)), 'total');
      const rv = sum(D.rv.filter((x) => x.status !== 'cancelled' && x.doc_date.startsWith(key) && F.matchCP(x)), 'amount');
      const ex = sum(D.exp.filter((x) => x.status !== 'pending' && (x.paid_at || x.expense_date).startsWith(key) && F.matchCP(x)), 'amount');
      const pq = D.pq.filter((x) => x.doc_date.startsWith(key) && F.matchCP(x)).length;
      return { id: key, m, pq, inv, rv, ex, net: rv - ex };
    });
    return { cols: [['m', `الشهر (${y})`], ['pq', 'عروض الأسعار', 1], ['inv', 'الفواتير', 1], ['rv', 'المحصّل', 1], ['ex', 'المصروفات المدفوعة', 1], ['net', 'صافي التدفق', 1]], rows, tot: ['pq', 'inv', 'rv', 'ex', 'net'], yearly: true };
  } },
];

export default function Reports() {
  const { canView, brand } = useApp();
  const avail = REPORTS.filter((r) => (r.any ? r.need.some(canView) : r.need.every(canView)));
  const [rk, setRk] = useState(avail[0]?.k);
  const [from, setFrom] = useState(`${today().slice(0, 4)}-01-01`);
  const [to, setTo] = useState(today());
  const [client, setClient] = useState('');
  const [project, setProject] = useState('');
  const [year, setYear] = useState(+today().slice(0, 4));
  const [run, busy] = useRun();

  const st = useLoad(async () => {
    const safe = async (ok, p) => (ok ? q(p) : []);
    const fin = canView('finance');
    const [clients, projects, inv, docs, exp, pf, cb] = await Promise.all([
      safe(canView('clients') || canView('projects'), supabase.from('clients').select('id,name')),
      safe(canView('projects'), supabase.from('projects').select('*').order('request_date', { ascending: false })),
      safe(canView('doc_INV'), supabase.from('invoice_balances').select('*').order('doc_date')),
      supabase.from('documents').select('id,type,number,doc_date,client_id,client_name,project_id,total,amount,status,payment_type,payment_method,source_document_id').in('type', ['PQ', 'RV', 'INV']).order('doc_date').then(({ data }) => data || []),
      safe(canView('expenses') || fin, supabase.from('expenses').select('*').order('expense_date')),
      safe(fin, supabase.from('project_finance').select('*')),
      safe(canView('collaborators'), supabase.from('collaborator_balances').select('*').order('name')),
    ]);
    const cm = Object.fromEntries(clients.map((c) => [c.id, c.name]));
    const pm = Object.fromEntries(projects.map((p) => [p.id, p]));
    const pn = (id) => (pm[id] ? pm[id].number : '');
    return {
      fin, clients, projects: projects.map((p) => ({ ...p, client: cm[p.client_id] || '' })),
      inv: inv.filter((i) => i.payment_status !== 'cancelled').map((i) => ({ ...i, project: pn(i.project_id) })),
      rv: docs.filter((d) => d.type === 'RV').map((d) => ({ ...d, project: pn(d.project_id) })),
      pq: docs.filter((d) => d.type === 'PQ').map((d) => ({ ...d, project: pn(d.project_id) })),
      convertedPQ: new Set(docs.filter((d) => d.type === 'INV' && d.source_document_id).map((d) => d.source_document_id)),
      exp: exp.map((e) => ({ ...e, project: pn(e.project_id) || 'عام' })),
      pf: pf.map((p) => ({ ...p, client: cm[p.client_id] || '' })), pfm: Object.fromEntries(pf.map((p) => [p.project_id, p])), cb,
    };
  }, []);

  const R = avail.find((r) => r.k === rk);
  const out = useMemo(() => {
    if (!st.data || !R) return null;
    const pClient = (row) => row.client_id || (row.project_id && st.data.projects.find((p) => p.id === row.project_id)?.client_id);
    const matchCP = (row) => (!client || pClient(row) === client) && (!project || row.project_id === project);
    const F = { year, matchCP, match: (row, date) => matchCP(row) && (!from || (date || '') >= from) && (!to || (date || '') <= to) };
    return R.build(st.data, F);
  }, [st.data, R, from, to, client, project, year]);

  const title = R ? R.l : '';
  const filterText = [R?.k === 'monthly' ? `السنة ${year}` : R?.k !== 'collabs' ? `من ${uiDate(from)} إلى ${uiDate(to)}` : '', client && `العميل: ${st.data?.clients.find((c) => c.id === client)?.name}`, project && `المشروع: ${st.data?.projects.find((p) => p.id === project)?.number}`].filter(Boolean).join(' · ');
  const cell = (r, [k, , n]) => (n ? (typeof r[k] === 'number' || r[k] ? money(r[k]) : '0') : r[k] ?? '');
  const totals = out ? Object.fromEntries(out.tot.map((k) => [k, sum(out.rows, k)])) : {};

  const exportExcel = () => run(async () => {
    const head = out.cols.map((c) => c[1]);
    const body = out.rows.map((r) => out.cols.map(([k, , n]) => (n ? Number(r[k] || 0) : r[k] ?? '')));
    const foot = out.cols.map(([k], i) => (k in totals ? totals[k] : i === 0 ? 'الإجمالي' : ''));
    const ws = XLSX.utils.aoa_to_sheet([[`Shutter Production — ${title}`], [filterText], [], head, ...body, ...(out.tot.length ? [foot] : [])]);
    ws['!cols'] = out.cols.map(([, l, n]) => ({ wch: n ? 14 : Math.max(12, l.length + 6) }));
    const wb = XLSX.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
    XLSX.utils.book_append_sheet(wb, ws, 'التقرير');
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
    downloadBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${safeFileName(title)} ${today()}.xlsx`);
  });

  const exportPdf = () => run(async () => {
    await document.fonts.ready;
    const stage = document.createElement('div'); stage.id = 'doc-stage'; document.body.append(stage);
    try {
      const head = `<thead><tr>${out.cols.map(([, l, n]) => `<th class="${n ? 'n' : ''}">${l}</th>`).join('')}</tr></thead>`;
      const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      const rowsH = out.rows.map((r) => `<tr>${out.cols.map((c) => `<td class="${c[2] ? 'n' : ''}">${esc(cell(r, c))}</td>`).join('')}</tr>`);
      if (out.tot.length) rowsH.push(`<tr class="tot">${out.cols.map(([k, , n], i) => `<td class="${n ? 'n' : ''}">${k in totals ? money(totals[k]) : i === 0 ? 'الإجمالي' : ''}</td>`).join('')}</tr>`);
      const pages = []; let tb;
      const page = () => {
        const p = document.createElement('div'); p.className = 'rp';
        p.innerHTML = `<div class="rph"><img src="${brand.logo}" alt=""><div><h2>${esc(title)}</h2><small>Shutter Production · ${esc(filterText)}</small></div></div><div class="rpb"><table>${head}<tbody></tbody></table>${out.note ? `<p>${esc(out.note)}</p>` : ''}</div><div class="rpf"><span>صدر في ${uiDate(today())}</span><span class="pn"></span></div>`;
        stage.append(p); pages.push(p); tb = p.querySelector('tbody');
      };
      page();
      for (const r of rowsH) {
        tb.insertAdjacentHTML('beforeend', r);
        const body = tb.closest('.rpb');
        if (body.scrollHeight > body.clientHeight + 1 && tb.rows.length > 1) { tb.lastElementChild.remove(); page(); tb.insertAdjacentHTML('beforeend', r); }
      }
      pages.forEach((p, i) => { p.querySelector('.pn').textContent = `صفحة ${i + 1} من ${pages.length}`; });
      const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape', compress: true });
      for (let i = 0; i < pages.length; i++) {
        const c = await html2canvas(pages[i], { scale: 2.2, backgroundColor: '#fff', logging: false });
        if (i) pdf.addPage();
        pdf.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 297, 210);
      }
      downloadBlob(pdf.output('blob'), `${safeFileName(title)} ${today()}.pdf`);
    } finally { stage.remove(); }
  });

  if (!avail.length) return <div className="empty">لا تملك صلاحية أي تقرير.</div>;
  const years = st.data ? [...new Set([+today().slice(0, 4), ...st.data.inv.map((x) => +x.doc_date.slice(0, 4)), ...st.data.exp.map((x) => +x.expense_date.slice(0, 4))])].sort((a, b) => b - a) : [year];
  return (
    <Page title="التقارير" actions={out && <><button className="btn" onClick={exportExcel} disabled={busy || !out.rows.length}>تصدير Excel</button><button className="btn pri" onClick={exportPdf} disabled={busy || !out.rows.length}>{busy ? 'لحظة…' : 'تصدير PDF'}</button></>}>
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="grid">
          <label className="field"><span>التقرير</span><select value={rk} onChange={(e) => setRk(e.target.value)}>{avail.map((r) => <option key={r.k} value={r.k}>{r.l}</option>)}</select></label>
          {R?.k === 'monthly' ? (
            <label className="field"><span>السنة</span><select value={year} onChange={(e) => setYear(+e.target.value)}>{years.map((y) => <option key={y}>{y}</option>)}</select></label>
          ) : R?.k !== 'collabs' && <>
            <label className="field"><span>من تاريخ</span><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
            <label className="field"><span>إلى تاريخ</span><input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          </>}
          {R?.k !== 'collabs' && st.data?.clients.length > 0 && <label className="field"><span>العميل</span><select value={client} onChange={(e) => { setClient(e.target.value); setProject(''); }}><option value="">كل العملاء</option>{st.data.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
          {R?.k !== 'collabs' && st.data?.projects.length > 0 && <label className="field"><span>المشروع</span><select value={project} onChange={(e) => setProject(e.target.value)}><option value="">كل المشاريع</option>{st.data.projects.filter((p) => !client || p.client_id === client).map((p) => <option key={p.id} value={p.id}>{p.number} — {p.name}</option>)}</select></label>}
        </div>
      </div>
      <Loader state={st}>
        {out && (
          <>
            {out.note && <p className="note">{out.note}</p>}
            {out.rows.length ? (
              <div className="table-wrap">
                <table className="tbl">
                  <thead><tr>{out.cols.map(([k, l, n]) => <th key={k} className={n ? 'n' : ''}>{l}</th>)}</tr></thead>
                  <tbody>{out.rows.map((r, i) => <tr key={r.id || r.project_id || i}>{out.cols.map((c) => <td key={c[0]} data-l={c[1]} className={c[2] ? 'n' : ''}>{cell(r, c)}</td>)}</tr>)}</tbody>
                  {out.tot.length > 0 && <tfoot><tr>{out.cols.map(([k, l, n], i) => <td key={k} data-l={l} className={n ? 'n' : ''}>{k in totals ? money(totals[k]) : i === 0 ? 'الإجمالي' : ''}</td>)}</tr></tfoot>}
                </table>
              </div>
            ) : <div className="empty">لا توجد بيانات ضمن هذه الفلاتر.</div>}
          </>
        )}
      </Loader>
    </Page>
  );
}
