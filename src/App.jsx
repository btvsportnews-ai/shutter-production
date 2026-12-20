import { useEffect, useRef, useState } from 'react';
import { NavLink, Route, Routes, Navigate, useLocation, useNavigate, Link } from 'react-router-dom';
import { useApp } from './lib/auth';
import { supabase, q, translateError } from './lib/supabase';
import { Modal, Field, useToast } from './components/ui';
import { ROLES, DOC_TYPES } from './lib/format';
import Icon from './components/icons';
import Login from './pages/Login';
import Pending from './pages/Pending';
import Dashboard from './pages/Dashboard';
import Clients, { ClientDetail } from './pages/Clients';
import Projects from './pages/Projects';
import ProjectDetail from './pages/ProjectDetail';
import Collaborators, { CollaboratorDetail } from './pages/Collaborators';
import Finance from './pages/Finance';
import Documents from './pages/Documents';
import DocumentEditor from './pages/DocumentEditor';
import Receipts from './pages/Receipts';
import Reports from './pages/Reports';
import Statement from './pages/Statement';
import Users from './pages/Users';
import Settings from './pages/Settings';

const NAV = [
  ['/', 'لوحة التحكم', 'dash', 'dashboard'],
  ['/projects', 'المشاريع', 'proj', 'projects'],
  ['/clients', 'العملاء', 'client', 'clients'],
  ['/collaborators', 'المتعاونون والطاقم', 'team', 'collaborators'],
  ['/finance', 'المالية', 'money', 'finance'],
  ['/documents', 'المستندات', 'doc', ['doc_PQ', 'doc_INV', 'doc_DN', 'doc_RV']],
  ['/receipts', 'الإيصالات', 'receipt', ['expenses', 'doc_RV']],
  ['/statement', 'طلب مستحقات', 'receipt', 'doc_INV'],
  ['/reports', 'التقارير', 'chart', 'reports'],
  ['/users', 'المستخدمون والصلاحيات', 'users', 'users'],
  ['/settings', 'الإعدادات', 'cog', 'settings'],
];

function QuickSearch() {
  const { canView } = useApp();
  const [t, setT] = useState('');
  const [res, setRes] = useState([]);
  const nav = useNavigate();
  const box = useRef();
  useEffect(() => {
    const s = t.trim().replace(/[,()*%\\]/g, ' ').trim();
    if (s.length < 2) { setRes([]); return; }
    const h = setTimeout(async () => {
      const like = `%${s}%`, out = [];
      const tasks = [];
      if (canView('projects')) tasks.push(supabase.from('projects').select('id,number,name').or(`name.ilike.${like},number.ilike.${like}`).limit(6).then(({ data }) => (data || []).forEach((p) => out.push({ k: 'p' + p.id, to: `/projects/${p.id}`, t: p.name, s: `مشروع ${p.number}` }))));
      if (canView('clients') || canView('projects')) tasks.push(supabase.from('clients').select('id,name').ilike('name', like).limit(6).then(({ data }) => (data || []).forEach((c) => out.push({ k: 'c' + c.id, to: `/clients/${c.id}`, t: c.name, s: 'عميل' }))));
      tasks.push(supabase.from('documents').select('id,number,type,client_name').or(`number.ilike.${like},client_name.ilike.${like}`).limit(8).then(({ data }) => (data || []).forEach((d) => out.push({ k: 'd' + d.id, to: `/documents/${d.id}`, t: d.number, s: `${DOC_TYPES[d.type].ar} — ${d.client_name}` }))));
      await Promise.all(tasks);
      setRes(out);
    }, 250);
    return () => clearTimeout(h);
  }, [t]); // eslint-disable-line
  useEffect(() => {
    const c = (e) => { if (box.current && !box.current.contains(e.target)) setRes([]); };
    document.addEventListener('mousedown', c); return () => document.removeEventListener('mousedown', c);
  }, []);
  return (
    <div className="qs" ref={box}>
      <input type="search" value={t} onChange={(e) => setT(e.target.value)} placeholder="بحث سريع: مشروع، عميل، رقم مستند…" aria-label="بحث سريع" />
      {res.length > 0 && (
        <div className="qs-res">
          {res.map((r) => <a key={r.k} href={r.to} onClick={(e) => { e.preventDefault(); setT(''); setRes([]); nav(r.to); }}><span>{r.t}</span><small>{r.s}</small></a>)}
        </div>
      )}
    </div>
  );
}

function Account({ onClose, recovery }) {
  const { profile, refresh } = useApp();
  const toast = useToast();
  const [name, setName] = useState(profile.full_name || '');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      if (name !== profile.full_name) await q(supabase.from('profiles').update({ full_name: name }).eq('id', profile.id));
      if (pw) { if (pw.length < 8) throw new Error('كلمة المرور 8 أحرف على الأقل.'); const { error } = await supabase.auth.updateUser({ password: pw }); if (error) throw new Error(translateError(error)); }
      toast('تم الحفظ.'); refresh(); onClose();
    } catch (e) { toast(e.message, 'err'); }
    setBusy(false);
  };
  return (
    <Modal title={recovery ? 'تعيين كلمة مرور جديدة' : 'حسابي'} onClose={onClose} footer={<><button className="btn pri" onClick={save} disabled={busy}>حفظ</button><button className="btn" onClick={onClose}>إغلاق</button></>}>
      <div className="grid">
        <Field label="الاسم" full><input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="كلمة مرور جديدة" full hint="اتركها فارغة إن لم ترد تغييرها"><input type="password" dir="ltr" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" autoFocus={recovery} /></Field>
      </div>
    </Modal>
  );
}

function Shell({ children }) {
  const { profile, canView, canEdit, signOut } = useApp();
  const [open, setOpen] = useState(false);
  const [acct, setAcct] = useState(false);
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((e) => { if (e === 'PASSWORD_RECOVERY') setAcct('recovery'); });
    return () => data.subscription.unsubscribe();
  }, []);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname]);
  const allowed = (m) => (Array.isArray(m) ? m.some(canView) : canView(m));
  const firstDoc = ['PQ', 'INV', 'DN', 'RV'].find((t) => canEdit('doc_' + t));
  return (
    <div className="shell">
      <aside className={`side ${open ? 'open' : ''}`}>
        <div className="brand"><img src="/brand/logo.png" alt="" /><div><b>Shutter Production</b><small>شتر للإنتاج الفني</small></div></div>
        <nav className="nav">
          {NAV.filter((n) => allowed(n[3])).map(([to, l, ic]) => (
            <NavLink key={to} to={to} end={to === '/'}><Icon n={ic} />{l}</NavLink>
          ))}
        </nav>
        <div className="side-foot">
          <div className="who">{profile.full_name || profile.email}</div>
          <div className="role">{ROLES[profile.role]}</div>
          <div className="row" style={{ gap: 6 }}><button onClick={() => setAcct(true)}>حسابي</button><button onClick={signOut}>تسجيل الخروج</button></div>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <button className="icon-btn burger" onClick={() => setOpen(true)} aria-label="القائمة"><Icon n="menu" /></button>
          <QuickSearch />
          <div className="quick">
            {canEdit('projects') && <Link className="btn pri" to="/projects?new=1"><Icon n="plus" /><span>مشروع</span></Link>}
            {canEdit('clients') && <Link className="btn" to="/clients?new=1"><Icon n="plus" /><span>عميل</span></Link>}
            {firstDoc && <Link className="btn" to={`/documents/new?type=${firstDoc}`}><Icon n="plus" /><span>مستند</span></Link>}
          </div>
        </header>
        <main className="content">{children}</main>
      </div>
      {acct && <Account recovery={acct === 'recovery'} onClose={() => setAcct(false)} />}
    </div>
  );
}

function Guard({ m, children }) {
  const { canView } = useApp();
  const ok = Array.isArray(m) ? m.some(canView) : canView(m);
  return ok ? children : <div className="empty">لا تملك صلاحية الوصول إلى هذه الصفحة.</div>;
}

export default function App() {
  const { session, profile, loading } = useApp();
  if (session === undefined || (session && loading && !profile)) return <div className="loading" style={{ margin: 40 }}>جارٍ التحميل…</div>;
  if (!session) return <Login />;
  if (!profile || !profile.active) return <Pending />;
  return (
    <Shell>
      <Routes>
        <Route path="/" element={<Guard m="dashboard"><Dashboard /></Guard>} />
        <Route path="/projects" element={<Guard m="projects"><Projects /></Guard>} />
        <Route path="/projects/:id" element={<Guard m="projects"><ProjectDetail /></Guard>} />
        <Route path="/clients" element={<Guard m={['clients', 'projects']}><Clients /></Guard>} />
        <Route path="/clients/:id" element={<Guard m={['clients', 'projects']}><ClientDetail /></Guard>} />
        <Route path="/collaborators" element={<Guard m="collaborators"><Collaborators /></Guard>} />
        <Route path="/collaborators/:id" element={<Guard m="collaborators"><CollaboratorDetail /></Guard>} />
        <Route path="/finance" element={<Guard m="finance"><Finance /></Guard>} />
        <Route path="/documents" element={<Guard m={['doc_PQ', 'doc_INV', 'doc_DN', 'doc_RV']}><Documents /></Guard>} />
        <Route path="/documents/new" element={<DocumentEditor />} />
        <Route path="/documents/:id" element={<DocumentEditor />} />
        <Route path="/receipts" element={<Guard m={['expenses', 'doc_RV']}><Receipts /></Guard>} />
        <Route path="/statement" element={<Guard m="doc_INV"><Statement /></Guard>} />
        <Route path="/reports" element={<Guard m="reports"><Reports /></Guard>} />
        <Route path="/users" element={<Guard m="users"><Users /></Guard>} />
        <Route path="/settings" element={<Guard m="settings"><Settings /></Guard>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Shell>
  );
}
