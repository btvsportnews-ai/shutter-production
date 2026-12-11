import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const configured = Boolean(import.meta.env.VITE_MOCK || (url && key));

// وضع الاختبار المحلي فقط (لا يدخل نسخة النشر)
export const supabase = import.meta.env.VITE_MOCK
  ? (await import('./mock.js')).default
  : configured
    ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } })
    : null;

// ينفذ استعلاماً ويرمي الخطأ برسالة عربية مفهومة
export async function q(promise) {
  const { data, error, count } = await promise;
  if (error) throw new Error(translateError(error));
  return count !== undefined && count !== null ? { data, count } : data;
}

export function translateError(e) {
  const m = e?.message || String(e);
  if (/row-level security|permission denied/i.test(m)) return 'لا تملك صلاحية تنفيذ هذا الإجراء.';
  if (/duplicate key.*number/i.test(m)) return 'هذا الرقم مستخدم لمستند آخر. غيّر الرقم.';
  if (/duplicate key/i.test(m)) return 'هذا السجل موجود مسبقاً.';
  if (/violates foreign key.*restrict|still referenced/i.test(m)) return 'لا يمكن الحذف لأن هذا السجل مرتبط بسجلات أخرى.';
  if (/Invalid login credentials/i.test(m)) return 'البريد أو كلمة المرور غير صحيحة.';
  if (/Email not confirmed/i.test(m)) return 'لم يتم تأكيد البريد بعد. افتح رسالة التأكيد في بريدك.';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'تعذّر الاتصال بالخادم. تحقق من الإنترنت.';
  return m;
}

export const BUCKET = 'files';

export async function uploadFile(path, file, contentType) {
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, { upsert: true, contentType: contentType || file.type });
  if (error) throw new Error(translateError(error));
  return path;
}
export async function signedUrl(path, seconds = 3600) {
  if (!path) return null;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, seconds);
  if (error) throw new Error(translateError(error));
  return data.signedUrl;
}
export async function removeFile(path) {
  if (!path) return;
  await supabase.storage.from(BUCKET).remove([path]);
}
export async function openFile(path) {
  const w = window.open('', '_blank');
  try { const u = await signedUrl(path); if (w) w.location = u; else window.location = u; }
  catch (e) { if (w) w.close(); throw e; }
}
