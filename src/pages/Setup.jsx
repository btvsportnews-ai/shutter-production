// تظهر فقط إذا لم تُضبط مفاتيح Supabase في Cloudflare Pages
export default function Setup() {
  return (
    <div style={{ maxWidth: 640, margin: '60px auto', padding: 20, fontFamily: 'Tajawal, sans-serif' }} dir="rtl">
      <img src="/brand/logo.png" alt="" width="72" />
      <h1 style={{ fontSize: 26 }}>النظام يحتاج ربطه بقاعدة البيانات</h1>
      <p>لم تُضبط مفاتيح Supabase بعد. أضف المتغيرين التاليين في Cloudflare Pages ← Settings ← Environment variables، ثم أعد النشر (Retry deployment):</p>
      <pre dir="ltr" style={{ background: '#141b22', color: '#fff', padding: 14, borderRadius: 10 }}>VITE_SUPABASE_URL{'\n'}VITE_SUPABASE_ANON_KEY</pre>
      <p>القيمتان موجودتان في Supabase ← Project Settings ← API. التفاصيل في ملف «دليل التشغيل».</p>
    </div>
  );
}
