import { useEffect, useState } from 'react';
import { useApp } from '../lib/auth';
import { supabase, translateError } from '../lib/supabase';

// حساب بانتظار التفعيل، أو جاء المستخدم من رابط استعادة كلمة المرور
export default function Pending() {
  const { profile, signOut, refresh, session } = useApp();
  const [recovery, setRecovery] = useState(false);
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState('');
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((e) => { if (e === 'PASSWORD_RECOVERY') setRecovery(true); });
    return () => data.subscription.unsubscribe();
  }, []);
  return (
    <div style={{ maxWidth: 520, margin: '70px auto', padding: 20 }}>
      <div className="card">
        <img src="/brand/logo.png" alt="" width="60" />
        <h1 style={{ fontSize: 24, margin: '10px 0' }}>{profile ? 'حسابك بانتظار التفعيل' : 'جارٍ تجهيز الحساب'}</h1>
        <p className="muted">تم إنشاء حسابك ({session?.user?.email}). سيظهر لك النظام بعد أن يفعّله مدير النظام ويحدد صلاحياتك.</p>
        {recovery && (
          <form onSubmit={async (e) => { e.preventDefault(); const { error } = await supabase.auth.updateUser({ password: pw }); setMsg(error ? translateError(error) : 'تم تغيير كلمة المرور.'); }} className="row" style={{ margin: '12px 0' }}>
            <input type="password" dir="ltr" placeholder="كلمة مرور جديدة" value={pw} onChange={(e) => setPw(e.target.value)} minLength={8} required style={{ flex: 1 }} />
            <button className="btn pri">حفظ</button>
          </form>
        )}
        {msg && <div className="note">{msg}</div>}
        <div className="row" style={{ marginTop: 14 }}>
          <button className="btn pri" onClick={refresh}>تحقّق مجدداً</button>
          <button className="btn" onClick={signOut}>تسجيل الخروج</button>
        </div>
      </div>
    </div>
  );
}
