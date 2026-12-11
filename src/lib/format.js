// تنسيق المبالغ والتواريخ والتسميات

export const num = (v) => {
  const n = parseFloat(String(v ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
};
export const round3 = (n) => Math.round(num(n) * 1000) / 1000;
// مبلغ بالأرقام: فواصل آلاف وحتى 3 خانات عشرية بدون أصفار زائدة
export const money = (n) => round3(n).toLocaleString('en-US', { maximumFractionDigits: 3 });
export const bd = (n) => `${money(n)} د.ب`;

export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// صيغة المستندات: Mar 04, 2025
export const docDate = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || '');
  return m ? `${MON[+m[2] - 1]} ${m[3]}, ${m[1]}` : '';
};
// صيغة الواجهة: 11/12/2026
export const uiDate = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '—';
};
export const addDays = (s, days) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || '');
  if (!m) return '';
  const d = new Date(+m[1], +m[2] - 1, +m[3] + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const hasArabic = (s) => /[؀-ۿ]/.test(s || '');
export const safeFileName = (s) => String(s || '').replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim();

export const SERVICE_TYPES = {
  video: 'تصوير فيديو', photo: 'تصوير فوتوغرافي', field_coverage: 'تغطيات ميدانية', editing: 'مونتاج',
  motion_graphics: 'موشن جرافيك', infographics: 'إنفوغرافيكس', design: 'تصميم وجرافيك', ads: 'إنتاج إعلانات',
  tv_reports: 'إنتاج تقارير تلفزيونية', audio: 'إنتاج صوتي', full_production: 'إنتاج متكامل', other: 'خدمات أخرى',
};
export const PROJECT_STATUS = {
  new: 'جديد', in_progress: 'قيد التنفيذ', completed: 'مكتمل', awaiting_payment: 'بانتظار التحصيل', closed: 'مغلق', cancelled: 'ملغى',
};
export const EXPENSE_CATS = {
  collaborator_fee: 'أجور متعاونين', equipment_rental: 'إيجار معدات', transport: 'مواصلات', operational: 'مصروفات تشغيلية', other: 'مصروفات أخرى',
};
export const EXPENSE_STATUS = { paid: 'مدفوع', pending: 'قيد الدفع' };
export const PAY_METHODS = { cash: 'نقداً', bank_transfer: 'تحويل بنكي', cheque: 'شيك', card: 'بطاقة', benefitpay: 'BenefitPay' };
export const PAY_METHODS_EN = { cash: 'Cash', bank_transfer: 'Bank Transfer', cheque: 'Cheque', card: 'Card', benefitpay: 'BenefitPay' };
export const PAY_TYPES = { advance: 'دفعة مقدمة', partial: 'دفعة جزئية', final: 'دفعة نهائية' };
export const PAY_TYPES_EN = { advance: 'Advance Payment', partial: 'Partial Payment', final: 'Final Payment' };
export const DOC_TYPES = {
  PQ: { ar: 'عرض سعر', plural: 'عروض الأسعار', en: 'Price Quotation', for: 'Quotation For:' },
  INV: { ar: 'فاتورة', plural: 'الفواتير', en: 'Invoice', for: 'Invoice For:' },
  DN: { ar: 'إشعار تسليم', plural: 'إشعارات التسليم', en: 'Delivery Note', for: '' },
  RV: { ar: 'سند قبض', plural: 'سندات القبض', en: 'Receipt Voucher', for: 'Received From:' },
};
export const DOC_STATUS = {
  draft: 'مسودة', sent: 'مُرسل', approved: 'معتمد', rejected: 'مرفوض', expired: 'منتهي الصلاحية', issued: 'صادر', cancelled: 'ملغى',
};
export const PAYMENT_STATUS = { unpaid: 'غير محصلة', partial: 'محصلة جزئياً', paid: 'محصلة بالكامل', cancelled: 'ملغاة' };
export const ROLES = { admin: 'مدير النظام', production_manager: 'مدير الإنتاج', accountant: 'المحاسب', employee: 'الموظف' };

// ---------------- المبلغ كتابةً ----------------
const EN1 = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const EN10 = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
function en999(n) {
  const h = Math.floor(n / 100), r = n % 100, out = [];
  if (h) out.push(EN1[h] + ' Hundred');
  if (r) out.push(r < 20 ? EN1[r] : EN10[Math.floor(r / 10)] + (r % 10 ? '-' + EN1[r % 10] : ''));
  return out.join(' ');
}
export function enWords(n) {
  n = Math.floor(n);
  if (!n) return 'Zero';
  const parts = [], scales = ['', ' Thousand', ' Million', ' Billion'];
  let i = 0;
  while (n > 0) { const c = n % 1000; if (c) parts.unshift(en999(c) + scales[i]); n = Math.floor(n / 1000); i++; }
  return parts.join(' ');
}
export function amountInWordsEn(amount) {
  const a = round3(amount), d = Math.floor(a), f = Math.round((a - d) * 1000);
  let s = d || !f ? `${enWords(d)} Bahraini Dinar${d === 1 ? '' : 's'}` : '';
  if (f) s += `${s ? ' and ' : ''}${f} Fils`;
  return s + ' Only';
}

const AR1 = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة', 'عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
const AR10 = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
const AR100 = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'];
function ar99(n) { return n < 20 ? AR1[n] : (n % 10 ? AR1[n % 10] + ' و' : '') + AR10[Math.floor(n / 10)]; }
function ar999(n) {
  const h = Math.floor(n / 100), r = n % 100;
  return [h ? AR100[h] : '', r ? ar99(r) : ''].filter(Boolean).join(' و');
}
function arScale(c, one, two, few, many) {
  if (c === 1) return one;
  if (c === 2) return two;
  if (c >= 3 && c <= 10) return ar999(c) + ' ' + few;
  return ar999(c) + ' ' + many;
}
export function arWords(n) {
  n = Math.floor(n);
  if (!n) return 'صفر';
  const mil = Math.floor(n / 1e6), th = Math.floor((n % 1e6) / 1000), r = n % 1000, out = [];
  if (mil) out.push(arScale(mil, 'مليون', 'مليونان', 'ملايين', 'مليون'));
  if (th) out.push(arScale(th, 'ألف', 'ألفان', 'آلاف', 'ألف'));
  if (r) out.push(ar999(r));
  return out.join(' و');
}
export function amountInWordsAr(amount) {
  const a = round3(amount), d = Math.floor(a), f = Math.round((a - d) * 1000);
  let s;
  if (d === 0) s = '';
  else if (d === 1) s = 'دينار بحريني واحد';
  else if (d === 2) s = 'ديناران بحرينيان';
  else if (d % 100 === 0) s = `${arWords(d).replace(/مائتان$/, 'مائتا').replace(/ألفان$/, 'ألفا').replace(/مليونان$/, 'مليونا')} دينار بحريني`;
  else if (d % 100 >= 3 && d % 100 <= 10) s = `${arWords(d)} دنانير بحرينية`;
  else s = `${arWords(d)} ديناراً بحرينياً`;
  if (f) {
    const fw = f === 1 ? 'فلس واحد' : f === 2 ? 'فلسان' : f % 100 === 0 ? `${arWords(f).replace(/مائتان$/, 'مائتا')} فلس` : f % 100 >= 3 && f % 100 <= 10 ? `${arWords(f)} فلوس` : `${arWords(f)} فلساً`;
    s += `${s ? ' و' : ''}${fw}`;
  }
  return (s || 'صفر') + ' فقط لا غير';
}
