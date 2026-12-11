import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { buildDocument } from './render';

function stage() {
  let s = document.getElementById('doc-stage');
  if (!s) { s = document.createElement('div'); s.id = 'doc-stage'; document.body.append(s); }
  return s;
}
async function imagesReady(root) {
  await Promise.all([...root.querySelectorAll('img')].map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; }))));
}

// يحوّل صفحات A4 مرسومة إلى ملف PDF
export async function pagesToPdf(pages) {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  for (let i = 0; i < pages.length; i++) {
    const c = await html2canvas(pages[i], { scale: 2.6, backgroundColor: '#ffffff', useCORS: true, logging: false });
    if (i) pdf.addPage();
    pdf.addImage(c.toDataURL('image/jpeg', 0.94), 'JPEG', 0, 0, 210, 297);
  }
  return pdf.output('blob');
}

export async function documentPdf(doc, settings, brand) {
  await document.fonts.ready;
  const s = stage();
  buildDocument(s, doc, settings, brand);
  await imagesReady(s);
  try { return await pagesToPdf([...s.querySelectorAll('.pg')]); }
  finally { s.innerHTML = ''; }
}

export function downloadBlob(blob, name) {
  const u = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 4000);
}

// طباعة بحجم A4 من المتصفح (نص قابل للتحديد)
export async function printDocument(doc, settings, brand) {
  await document.fonts.ready;
  let root = document.getElementById('print-root');
  if (!root) { root = document.createElement('div'); root.id = 'print-root'; document.body.append(root); }
  root.innerHTML = '';
  const holder = document.createElement('div'); root.append(holder);
  buildDocument(holder, doc, settings, brand);
  await imagesReady(root);
  document.body.classList.add('printing');
  const done = () => { document.body.classList.remove('printing'); root.innerHTML = ''; window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  window.print();
  setTimeout(done, 60000);
}

export async function printPages(pagesBuilder) {
  let root = document.getElementById('print-root');
  if (!root) { root = document.createElement('div'); root.id = 'print-root'; document.body.append(root); }
  root.innerHTML = ''; pagesBuilder(root); await imagesReady(root);
  document.body.classList.add('printing');
  const done = () => { document.body.classList.remove('printing'); root.innerHTML = ''; window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done); window.print(); setTimeout(done, 60000);
}
