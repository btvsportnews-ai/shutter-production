import { useState } from 'react';
import { useApp } from '../lib/auth';
import { supabase, q, uploadFile } from '../lib/supabase';
import { Page, Field, useRun } from '../components/ui';
import { num } from '../lib/format';

export default function Settings() {
  const { settings, setSettings, brand, setBrand, loadBrand, canEdit } = useApp();
  const [f, setF] = useState({ ...settings, terms: (settings.default_terms || []).join('\n') });
  const [run, busy] = useRun();
  const ro = !canEdit('settings');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = () => run(async () => {
    const row = {
      company_name: f.company_name, email: f.email, mobile: f.mobile, cr: f.cr, acc_name: f.acc_name, acc_no: f.acc_no, iban: f.iban,
      default_terms: f.terms.split('\n').map((x) => x.trim()).filter(Boolean), quotation_validity_days: num(f.quotation_validity_days) || 21,
      start_pq: num(f.start_pq) || 1, start_inv: num(f.start_inv) || 1, start_dn: num(f.start_dn) || 1, start_rv: num(f.start_rv) || 1, updated_at: new Date().toISOString(),
    };
    const s = await q(supabase.from('company_settings').update(row).eq('id', 1).select().single());
    setSettings(s);
  }, 'تم حفظ الإعدادات.');
  const upload = (kind, file) => run(async () => {
    const path = `branding/${kind}-${Date.now()}.${(file.name.split('.').pop() || 'png').toLowerCase()}`;
    await uploadFile(path, file);
    const s = await q(supabase.from('company_settings').update({ [`${kind}_path`]: path }).eq('id', 1).select().single());
    setSettings(s); setBrand(await loadBrand(s));
  }, 'تم تحديث الصورة.');
  const reset = (kind) => run(async () => {
    const s = await q(supabase.from('company_settings').update({ [`${kind}_path`]: null }).eq('id', 1).select().single());
    setSettings(s); setBrand(await loadBrand(s));
  }, 'تمت العودة للصورة الأصلية.');

  return (
    <Page title="الإعدادات" actions={!ro && <button className="btn pri" onClick={save} disabled={busy}>حفظ الإعدادات</button>}>
      <div className="fin">
        <div className="card"><h2>بيانات الشركة (تظهر في ترويسة المستندات)</h2>
          <div className="grid">
            <Field label="اسم الشركة"><input value={f.company_name || ''} onChange={set('company_name')} disabled={ro} /></Field>
            <Field label="البريد الإلكتروني"><input value={f.email || ''} onChange={set('email')} dir="ltr" disabled={ro} /></Field>
            <Field label="الهاتف"><input value={f.mobile || ''} onChange={set('mobile')} dir="ltr" disabled={ro} /></Field>
            <Field label="السجل التجاري CR"><input value={f.cr || ''} onChange={set('cr')} dir="ltr" disabled={ro} /></Field>
          </div>
        </div>
        <div className="card"><h2>الحساب البنكي (يظهر في الفاتورة)</h2>
          <div className="grid">
            <Field label="اسم صاحب الحساب"><input value={f.acc_name || ''} onChange={set('acc_name')} dir="ltr" disabled={ro} /></Field>
            <Field label="رقم الحساب"><input value={f.acc_no || ''} onChange={set('acc_no')} dir="ltr" disabled={ro} /></Field>
            <Field label="IBAN" full><input value={f.iban || ''} onChange={set('iban')} dir="ltr" disabled={ro} /></Field>
          </div>
        </div>
        <div className="card"><h2>الترقيم التلقائي</h2>
          <p className="muted" style={{ marginTop: 0, fontSize: 14 }}>الصيغة: السنة-الرمز-الرقم، مثل 2026-PQ1024. التسلسل مستقل لكل نوع ولكل سنة. رقم البداية يُستخدم لأول مستند في السنة فقط.</p>
          <div className="g2">
            <Field label="بداية عروض الأسعار PQ"><input value={f.start_pq} onChange={set('start_pq')} inputMode="numeric" dir="ltr" disabled={ro} /></Field>
            <Field label="بداية الفواتير INV"><input value={f.start_inv} onChange={set('start_inv')} inputMode="numeric" dir="ltr" disabled={ro} /></Field>
            <Field label="بداية إشعارات التسليم DN"><input value={f.start_dn} onChange={set('start_dn')} inputMode="numeric" dir="ltr" disabled={ro} /></Field>
            <Field label="بداية سندات القبض RV"><input value={f.start_rv} onChange={set('start_rv')} inputMode="numeric" dir="ltr" disabled={ro} /></Field>
          </div>
        </div>
        <div className="card"><h2>الشروط الافتراضية لعرض السعر</h2>
          <textarea dir="ltr" rows={7} value={f.terms} onChange={set('terms')} disabled={ro} />
          <Field label="مدة صلاحية عرض السعر بالأيام"><input value={f.quotation_validity_days} onChange={set('quotation_validity_days')} inputMode="numeric" dir="ltr" disabled={ro} /></Field>
        </div>
      </div>
      <div className="card">
        <h2>الشعار والختم والتوقيع</h2>
        <p className="muted" style={{ marginTop: 0, fontSize: 14 }}>الصور الأصلية مضمّنة في النظام. ارفع صورة جديدة فقط إذا تغيّرت، ويفضّل PNG بخلفية شفافة.</p>
        <div className="g3">
          {[['logo', 'الشعار'], ['stamp', 'الختم'], ['signature', 'التوقيع']].map(([k, l]) => (
            <div key={k} className="item" style={{ textAlign: 'center' }}>
              <b>{l}</b>
              <div style={{ height: 130, display: 'grid', placeItems: 'center', background: '#fff', borderRadius: 8, margin: '8px 0' }}><img src={brand[k]} alt={l} style={{ maxHeight: 120, maxWidth: '90%' }} /></div>
              {!ro && <div className="row" style={{ justifyContent: 'center' }}>
                <label className="btn sm">استبدال<input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => e.target.files[0] && upload(k, e.target.files[0])} /></label>
                {settings[`${k}_path`] && <button className="btn sm" onClick={() => reset(k)}>الأصلية</button>}
              </div>}
            </div>
          ))}
        </div>
      </div>
    </Page>
  );
}
