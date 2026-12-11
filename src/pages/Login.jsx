import { useState } from 'react';
import { supabase, translateError } from '../lib/supabase';

export default function Login() {
  const [mode, setMode] = useState('in'); // in | up | reset
  const [f, setF] = useState({ email: '', password: '', name: '' });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault(); setBusy(true); setMsg(null);
    try {
      if (mode === 'in') {
        const { error } = await supabase.auth.signInWithPassword({ email: f.email.trim(), password: f.password });
        if (error) throw error;
      } else if (mode === 'up') {
        if (f.password.length < 8) throw new Error('كلمة المرور يجب أن تكون 8 أحرف على الأقل.');
        const { data, error } = await supabase.auth.signUp({ email: f.email.trim(), password: f.password, options: { data: { full_name: f.name.trim() }, emailRedirectTo: window.location.origin } });
        if (error) throw error;
        setMsg({ ok: true, t: data.session ? 'تم إنشاء الحساب.' : 'تم إنشاء الحساب. افتح رسالة التأكيد في بريدك ثم سجّل الدخول.' });
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(f.email.trim(), { redirectTo: window.location.origin });
        if (error) throw error;
        setMsg({ ok: true, t: 'أرسلنا رابط تعيين كلمة المرور إلى بريدك.' });
      }
    } catch (err) { setMsg({ ok: false, t: translateError(err) }); }
    setBusy(false);
  }

  return (
    <div className="auth">
      <div className="auth-art">
        <div className="band" />
        <img src="/brand/logo.png" alt="" />
        <div><h2>Shutter Production</h2><p>نظام إدارة المشاريع والمالية والمستندات</p></div>
      </div>
      <div className="auth-form">
        <form onSubmit={submit}>
          <h1>{mode === 'in' ? 'تسجيل الدخول' : mode === 'up' ? 'حساب جديد' : 'استعادة كلمة المرور'}</h1>
          {mode === 'up' && <label className="field"><span>الاسم الكامل</span><input required value={f.name} onChange={set('name')} autoComplete="name" /></label>}
          <label className="field"><span>البريد الإلكتروني</span><input required type="email" dir="ltr" value={f.email} onChange={set('email')} autoComplete="email" /></label>
          {mode !== 'reset' && <label className="field"><span>كلمة المرور</span><input required type="password" dir="ltr" value={f.password} onChange={set('password')} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} /></label>}
          {msg && <div className={msg.ok ? 'note' : 'error-box'}>{msg.t}</div>}
          <button className="btn pri" disabled={busy}>{busy ? 'لحظة…' : mode === 'in' ? 'دخول' : mode === 'up' ? 'إنشاء الحساب' : 'إرسال الرابط'}</button>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            {mode !== 'in' ? <button type="button" className="btn sm" onClick={() => setMode('in')}>لديّ حساب</button>
              : <button type="button" className="btn sm" onClick={() => setMode('up')}>إنشاء حساب جديد</button>}
            {mode === 'in' && <button type="button" className="btn sm" onClick={() => setMode('reset')}>نسيت كلمة المرور</button>}
          </div>
          {mode === 'up' && <p className="muted" style={{ fontSize: 14, margin: 0 }}>أول حساب يُنشأ في النظام يصبح مدير النظام. الحسابات التالية تنتظر تفعيل المدير.</p>}
        </form>
      </div>
    </div>
  );
}
