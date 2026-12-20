// رسم المستندات الرسمية بحجم A4 مطابقةً لنماذج Shutter Production
// منقول من التطبيق المرجعي (documents-reference.html) مع إضافة سند القبض
import { DOC_TYPES, docDate, hasArabic, money, num, amountInWordsEn, amountInWordsAr, PAY_METHODS_EN, PAY_TYPES_EN } from '../lib/format';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const docTotal = (d) => (d.type === 'RV' ? num(d.amount) : (d.items || []).reduce((a, i) => a + Math.round(num(i.qty) * num(i.unit_price) * 1000) / 1000, 0));

function header(S, B) {
  return `<div class="dh"><img class="band" src="${B.band}" alt=""><img class="lg" src="${B.logo}" alt=""><div class="nm">Shutter</div>
  <div class="ct"><div class="em"><b>Email:</b> ${esc(S.email)}</div><div><b>Mobile:</b> ${esc(S.mobile)}</div><div><b>CR :</b>${esc(S.cr)}</div></div></div>`;
}

function rowHTML(i, k, d, single) {
  const show = d.type !== 'DN' || d.show_prices;
  const q = num(i.qty) * num(i.unit_price);
  const ar = hasArabic(`${i.title}${i.details}${i.note}`) ? ' dir="rtl"' : '';
  const h = single ? (d.type === 'DN' ? 'var(--rhd)' : 'var(--rh)') : 'var(--rhm)';
  const hasPrice = i.unit_price !== '' && i.unit_price !== null && i.unit_price !== undefined;
  return `<tr><td>${String(k + 1).padStart(3, '0')}</td><td class="it"${ar} style="height:${h}">${i.title ? `<div class="t">${esc(i.title)}</div>` : ''}${i.details ? `<div class="ds">${esc(i.details)}</div>` : ''}${i.note ? `<div class="nt"><b>${ar ? 'ملاحظة:' : 'Note:'}</b>${esc(i.note)}</div>` : ''}</td><td>${esc(i.qty_label || money(i.qty))}</td><td>${show && hasPrice ? money(i.unit_price) : ''}</td><td>${show && hasPrice ? money(q) : ''}</td></tr>`;
}

function blocks(d, S, B) {
  const out = [];
  const st = d.show_stamp ? `<img class="stp" src="${B.stamp}" alt="">` : '';
  const sg = d.show_signature ? `<img class="sg" src="${B.signature}" alt="">` : '';
  const ss = st || sg ? `<div class="ss">${st}${sg}</div>` : '';
  const T = d.type === 'SOA' ? { en: 'Statement of Account', for: 'Statement For:' } : DOC_TYPES[d.type];
  const num_ = d.number || '— رقم تلقائي —';
  out.push({ h: `<div class="dt">${T.en}</div><div class="dm"><div>${esc(num_)}</div><div>${docDate(d.doc_date)}</div></div><div class="dc">${T.for ? `<b>${T.for}</b><br>` : ''}<span class="cn">${esc(d.client_name)}</span><br>${d.client_country ? `<b>${esc(d.client_country)}</b>${d.client_city ? ', ' : ''}` : ''}${esc(d.client_city || '')}</div>` });

  if (d.type === 'SOA') {
    const rows = d.rows || [];
    const cell = (s) => `<td${hasArabic(s) ? ' dir="rtl"' : ''}>${esc(s)}</td>`;
    out.push({
      table: true,
      head: `<thead><tr class="soah"><th style="width:84px">Invoice No.</th><th style="width:84px">Quotation No.</th><th style="width:84px">Delivery Note No.</th><th style="width:66px">Inv. Date</th><th>Project</th><th style="width:64px">Amount</th><th style="width:58px">Paid</th><th style="width:76px">Balance (BD)</th></tr></thead>`,
      rows: rows.map((r) => `<tr class="soa">${cell(r.number)}${cell(r.pq || '—')}<td>${(r.dn || []).length ? r.dn.map(esc).join('<br>') : '—'}</td><td>${docDate(r.doc_date)}</td>${cell(r.project || '')}<td>${money(r.total)}</td><td>${money(r.paid)}</td><td><b>${money(r.balance)}</b></td></tr>`),
      foot: `<tr class="tt"><td colspan="7" style="text-align:right">Total Outstanding:</td><td>${money(d.total_due)} BD</td></tr>`,
    });
    out.push({ h: `<div class="rvx blk"><p><b>Amount in words:</b> ${esc(amountInWordsEn(d.total_due))}</p><p class="ar" dir="rtl"><b>المبلغ كتابةً:</b> ${esc(amountInWordsAr(d.total_due))}</p><p>Kindly arrange the settlement of the above outstanding invoices at your earliest convenience.</p></div>` });
    out.push({ h: `<div class="blk invend">${ss}<div class="ib1"><div class="ty">Thank you for your business!</div><div class="bank"><div>${esc(S.acc_name)}</div><div class="ar">اسم صاحب الحساب</div><div>${esc(S.acc_no)}</div><div class="ar">رقم الحساب</div><div>${esc(S.iban)}</div><div class="ar">رقم الحساب (IBAN)</div></div></div></div>` });
    return out;
  }

  if (d.type === 'RV') {
    const lines = [PAY_TYPES_EN[d.payment_type] || '', d.description || '', d.project_number ? `Project: ${d.project_number}` : '', d.invoice_number ? `Invoice: ${d.invoice_number}` : ''].filter(Boolean);
    const ar = hasArabic(d.description) ? ' dir="rtl"' : '';
    out.push({
      table: true, head: `<thead><tr><th style="width:468px">Description</th><th>Amount (BD)</th></tr></thead>`,
      rows: [`<tr><td class="it"${ar} style="height:var(--rhv)"><div class="t">${esc(lines[0])}</div>${lines.slice(1).map((l) => `<div class="ds">${esc(l)}</div>`).join('')}</td><td>${money(d.amount)}</td></tr>`],
      foot: `<tr class="tt"><td style="text-align:right">Total Received:</td><td>${money(d.amount)} BD</td></tr>`,
    });
    const method = PAY_METHODS_EN[d.payment_method] || '';
    out.push({ h: `<div class="rvx blk"><p><b>Amount in words:</b> ${esc(amountInWordsEn(d.amount))}</p><p class="ar" dir="rtl"><b>المبلغ كتابةً:</b> ${esc(amountInWordsAr(d.amount))}</p><p><b>Payment Method:</b> ${esc(method)}${d.payment_method === 'cheque' && d.cheque_no ? ` &nbsp; <b>Cheque No:</b> ${esc(d.cheque_no)}` : ''}${d.bank_name ? ` &nbsp; <b>Bank:</b> ${esc(d.bank_name)}` : ''}</p></div>` });
    out.push({ h: `<div class="appr blk"><div class="lns"><p>Received by: <b>${esc(d.received_by || '')}</b>${d.received_by ? '' : '<span class="ln" style="width:250px"></span>'}</p><p>Signature: <span class="ln" style="width:200px"></span></p></div>${ss}<div class="ty">Thank you for your business!</div></div>` });
    return out;
  }

  const show = d.type !== 'DN' || d.show_prices;
  const tot = docTotal(d);
  const items = d.items?.length ? d.items : [{ title: '', details: '', note: '', qty: 1, unit_price: '' }];
  out.push({
    table: true,
    head: `<thead><tr><th style="width:87px">Item No.</th><th style="width:218px">Item</th><th style="width:76px">Unit</th><th style="width:87px">Unit Price (BD)</th><th>Total (BD)</th></tr></thead>`,
    rows: items.map((i, k) => rowHTML(i, k, d, items.length === 1)),
    foot: show ? `<tr class="st"><td></td><td></td><td></td><td class="l">Subtotal:</td><td>${money(tot)}</td></tr><tr class="tt"><td></td><td></td><td></td><td>Total Quoted Price:</td><td>${money(tot)} BD</td></tr>` : '',
  });
  if (d.type === 'PQ') {
    const t = (d.terms || []).filter((x) => String(x).trim());
    if (t.length) out.push({ h: `<div class="terms blk"><h4>Terms &amp; Conditions:</h4><div class="ul">${t.map((x) => `<div class="li"><i>●</i>${esc(x)}</div>`).join('')}</div></div>` });
    out.push({ h: `<div class="appr blk"><div class="lns"><p>Approved by <span class="ln lw"></span></p><p>Date.&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;<span class="ln" style="width:90px"></span></p></div>${ss}<div class="ty">Thank you for your business!</div></div>` });
  } else if (d.type === 'INV') {
    out.push({ h: `<div class="blk invend">${ss}<div class="ib1"><div class="ty">Thank you for your business!</div>${d.show_bank ? `<div class="bank"><div>${esc(S.acc_name)}</div><div class="ar">اسم صاحب الحساب</div><div>${esc(S.acc_no)}</div><div class="ar">رقم الحساب</div><div>${esc(S.iban)}</div><div class="ar">رقم الحساب (IBAN)</div></div>` : ''}</div></div>` });
  } else {
    out.push({ h: `<div class="rcv blk"><p>Received by: <span class="ln" style="width:170px"></span></p><p>Signature:&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;<span class="ln" style="width:175px"></span></p><p>Date : <span class="ln" style="width:210px"></span></p></div>` });
    out.push({ h: `<div class="dnend">${sg}<div class="ty">Thank you for your business!</div>${st}</div>` });
  }
  return out;
}

function buildAt(target, d, S, B, lv) {
  target.innerHTML = '';
  let body;
  const cls = 'pg' + (lv ? ' c1' : '') + (lv > 1 ? ' c2' : '') + (lv > 2 ? ' c3' : '');
  const page = (first) => {
    const p = document.createElement('div'); p.className = cls;
    p.innerHTML = first ? header(S, B) : '';
    body = document.createElement('div'); body.className = 'pgb';
    if (!first) body.style.paddingTop = '60px';
    p.append(body); target.append(p);
  };
  const fits = () => body.scrollHeight <= body.clientHeight + 1;
  page(true);
  for (const b of blocks(d, S, B)) {
    if (b.table) {
      const mk = () => { const t = document.createElement('table'); t.className = 'dtb'; t.innerHTML = b.head + '<tbody></tbody>'; body.append(t); return t; };
      let t = mk();
      const parts = [...b.rows]; if (b.foot) parts.push(b.foot);
      for (const r of parts) {
        const tb = t.tBodies[0];
        tb.insertAdjacentHTML('beforeend', r);
        const added = [...tb.rows].slice(-(r.match(/<tr/g) || []).length);
        if (!fits()) { added.forEach((x) => x.remove()); if (!tb.rows.length) t.remove(); page(false); t = mk(); t.tBodies[0].insertAdjacentHTML('beforeend', r); }
      }
    } else {
      const w = document.createElement('div'); w.innerHTML = b.h; body.append(w);
      if (!fits()) { w.remove(); page(false); body.append(w); }
    }
  }
}

// يحاول صفحة واحدة بمستويات ضغط للمسافات فقط (الختم والتوقيع لا يتغيران)
export function buildDocument(target, d, S, B) {
  for (const lv of [0, 1, 2, 3]) { buildAt(target, d, S, B, lv); if (target.children.length === 1) return 1; }
  buildAt(target, d, S, B, 1);
  return target.children.length;
}
