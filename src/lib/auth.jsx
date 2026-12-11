import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase, q, BUCKET } from './supabase';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

const DEFAULT_BRAND = { logo: '/brand/logo.png', stamp: '/brand/stamp.png', signature: '/brand/signature.png', band: '/brand/header-band.png' };

// يحوّل صورة إلى data URL حتى ترسم في PDF بلا مشاكل CORS
async function toDataUrl(src) {
  const blob = src instanceof Blob ? src : await (await fetch(src)).blob();
  return await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
}
async function loadBrand(settings) {
  const out = {};
  for (const [k, col] of [['logo', 'logo_path'], ['stamp', 'stamp_path'], ['signature', 'signature_path'], ['band', null]]) {
    try {
      if (col && settings?.[col]) {
        const { data } = await supabase.storage.from(BUCKET).download(settings[col]);
        if (data) { out[k] = await toDataUrl(data); continue; }
      }
      out[k] = await toDataUrl(DEFAULT_BRAND[k]);
    } catch { out[k] = DEFAULT_BRAND[k]; }
  }
  return out;
}

export function AppProvider({ children }) {
  const [session, setSession] = useState(undefined);
  const [profile, setProfile] = useState(null);
  const [settings, setSettings] = useState(null);
  const [brand, setBrand] = useState(DEFAULT_BRAND);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const refresh = useCallback(async () => {
    if (!session?.user) { setProfile(null); setLoading(false); return; }
    try {
      const p = await q(supabase.from('profiles').select('*').eq('id', session.user.id).maybeSingle());
      setProfile(p);
      if (p?.active) {
        const s = await q(supabase.from('company_settings').select('*').eq('id', 1).maybeSingle());
        setSettings(s);
        setBrand(await loadBrand(s));
      }
    } catch (e) { console.error(e); }
    setLoading(false);
  }, [session?.user?.id]); // eslint-disable-line

  useEffect(() => { if (session !== undefined) { setLoading(true); refresh(); } }, [session, refresh]);

  const perm = (m) => (!profile?.active ? 'none' : profile.role === 'admin' ? 'edit' : profile.permissions?.[m] || 'none');
  const canView = (m) => ['view', 'edit'].includes(perm(m));
  const canEdit = (m) => perm(m) === 'edit';
  const signOut = () => supabase.auth.signOut();

  return (
    <Ctx.Provider value={{ session, profile, settings, setSettings, brand, setBrand, loading, refresh, perm, canView, canEdit, signOut, loadBrand }}>
      {children}
    </Ctx.Provider>
  );
}
