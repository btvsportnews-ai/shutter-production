import { useState } from 'react';
import { useApp } from '../lib/auth';
import { supabase, q } from '../lib/supabase';
import { Page, Loader, useLoad, Table, Modal, Field, useRun, Badge } from '../components/ui';
import { ROLES, uiDate } from '../lib/format';
import { MODULES, DEFAULT_PERMS, LEVELS } from '../lib/perms';

function UserForm({ u, onClose, onSaved }) {
  const { profile, canEdit } = useApp();
  const [f, setF] = useState({ ...u, permissions: { ...DEFAULT_PERMS[u.role], ...(u.permissions || {}) } });
  const [run, busy] = useRun();
  const ro = !canEdit('users');
  const setRole = (role) => setF({ ...f, role, permissions: { ...DEFAULT_PERMS[role] } });
  const save = () => run(async () => {
    await q(supabase.from('profiles').update({ full_name: f.full_name, role: f.role, active: f.active, permissions: f.permissions }).eq('id', f.id));
    onSaved();
  }, 'تم حفظ المستخدم.');
  return (
    <Modal wide title={`المستخدم: ${u.full_name || u.email}`} onClose={onClose} footer={!ro && <><button className="btn pri" onClick={save} disabled={busy}>حفظ</button><button className="btn" onClick={onClose}>إلغاء</button></>}>
      <div className="grid">
        <Field label="الاسم"><input value={f.full_name || ''} onChange={(e) => setF({ ...f, full_name: e.target.value })} disabled={ro} /></Field>
        <Field label="البريد"><input value={f.email || ''} disabled dir="ltr" /></Field>
        <Field label="الدور" hint="تغيير الدور يعيد الصلاحيات إلى الافتراضي لهذا الدور، ثم يمكنك تعديلها">
          <select value={f.role} onChange={(e) => setRole(e.target.value)} disabled={ro}>{Object.entries(ROLES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </Field>
        <label className="chk" style={{ alignSelf: 'end' }}><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} disabled={ro || f.id === profile.id} /> الحساب مفعّل</label>
      </div>
      <h3>الصلاحيات</h3>
      {f.role === 'admin' ? <p className="note">مدير النظام يملك كل الصلاحيات دائماً.</p> : (
        <div className="table-wrap perm-table">
          <table className="tbl">
            <thead><tr><th>القسم</th><th>الصلاحية</th></tr></thead>
            <tbody>{MODULES.map(([k, l]) => (
              <tr key={k}><td data-l="القسم">{l}</td><td data-l="الصلاحية">
                <select value={f.permissions[k] || 'none'} onChange={(e) => setF({ ...f, permissions: { ...f.permissions, [k]: e.target.value } })} disabled={ro}>{Object.entries(LEVELS).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
              </td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <p className="muted" style={{ fontSize: 13.5 }}>المستخدم الذي لا يملك صلاحية «البيانات المالية للمشاريع» لا يرى قيم المشاريع ولا الأرباح، والحماية مطبقة في قاعدة البيانات نفسها وليس في الواجهة فقط.</p>
    </Modal>
  );
}

export default function Users() {
  const [edit, setEdit] = useState(null);
  const st = useLoad(() => q(supabase.from('profiles').select('*').order('created_at')), []);
  const pending = (st.data || []).filter((u) => !u.active).length;
  return (
    <Page title="المستخدمون والصلاحيات" sub="يسجّل الموظف حساباً من صفحة الدخول، ثم تفعّله أنت هنا وتحدد دوره وصلاحياته.">
      {pending > 0 && <p className="note warn">يوجد {pending} حساب بانتظار التفعيل.</p>}
      <Loader state={st} empty="لا يوجد مستخدمون.">
        <Table rows={st.data || []} onRow={setEdit} cols={[
          { k: 'full_name', l: 'الاسم', r: (u) => <b>{u.full_name || '—'}</b> },
          { k: 'email', l: 'البريد', r: (u) => <span dir="ltr">{u.email}</span> },
          { k: 'role', l: 'الدور', r: (u) => ROLES[u.role] },
          { k: 'active', l: 'الحالة', r: (u) => (u.active ? <Badge tone="ok">مفعّل</Badge> : <Badge tone="warn">بانتظار التفعيل</Badge>) },
          { k: 'created_at', l: 'تاريخ التسجيل', r: (u) => uiDate(u.created_at?.slice(0, 10)) },
        ]} />
      </Loader>
      {edit && <UserForm u={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); st.reload(); }} />}
    </Page>
  );
}
