import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { money } from '../lib/format';

// ---------- إشعارات قصيرة ----------
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((text, type = 'ok') => {
    const id = Math.random();
    setItems((x) => [...x, { id, text, type }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), type === 'err' ? 7000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status">{items.map((i) => <div key={i.id} className={`toast ${i.type}`}>{i.text}</div>)}</div>
    </ToastCtx.Provider>
  );
}

// ينفذ عملية مع إظهار الخطأ كإشعار
export function useRun() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (fn, okMsg) => {
    setBusy(true);
    try { const r = await fn(); if (okMsg) toast(okMsg); return r; }
    catch (e) { toast(e.message || String(e), 'err'); return undefined; }
    finally { setBusy(false); }
  }, [toast]);
  return [run, busy];
}

// تحميل بيانات مع حالة التحميل والخطأ وإعادة التحميل
export function useLoad(fn, deps = []) {
  const [state, setState] = useState({ data: null, loading: true, error: null });
  const fnRef = useRef(fn); fnRef.current = fn;
  const reload = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try { setState({ data: await fnRef.current(), loading: false, error: null }); }
    catch (e) { setState({ data: null, loading: false, error: e.message || String(e) }); }
  }, []);
  useEffect(() => { reload(); }, deps); // eslint-disable-line
  return { ...state, reload };
}

export function Page({ title, actions, children, sub }) {
  return (
    <div className="page">
      <div className="page-head">
        <div><h1>{title}</h1>{sub && <p className="sub">{sub}</p>}</div>
        {actions && <div className="page-actions">{actions}</div>}
      </div>
      {children}
    </div>
  );
}

export function Loader({ state, children, empty }) {
  if (state.loading && !state.data) return <div className="loading">جارٍ التحميل…</div>;
  if (state.error) return <div className="error-box">{state.error} <button className="btn sm" onClick={state.reload}>إعادة المحاولة</button></div>;
  if (empty && (!state.data || (Array.isArray(state.data) && !state.data.length))) return <div className="empty">{empty}</div>;
  return children;
}

export function Modal({ title, onClose, children, wide, footer }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head"><h2>{title}</h2><button className="icon-btn" onClick={onClose} aria-label="إغلاق">✕</button></div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, children, hint, full }) {
  return <label className={`field ${full ? 'full' : ''}`}><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}

// زر حذف بتأكيد في نفس المكان (بدون نوافذ المتصفح)
export function ConfirmButton({ onConfirm, children = 'حذف', confirmText = 'تأكيد الحذف؟', className = 'btn danger sm', disabled }) {
  const [ask, setAsk] = useState(false);
  useEffect(() => { if (ask) { const t = setTimeout(() => setAsk(false), 4000); return () => clearTimeout(t); } }, [ask]);
  return <button type="button" className={className} disabled={disabled} onClick={() => (ask ? (setAsk(false), onConfirm()) : setAsk(true))}>{ask ? confirmText : children}</button>;
}

export function Stat({ label, value, tone, hint, money: isMoney }) {
  return (
    <div className={`stat ${tone || ''}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{isMoney ? <>{money(value)} <small>د.ب</small></> : value}</div>
      {hint && <div className="stat-hint">{hint}</div>}
    </div>
  );
}

export function Badge({ children, tone }) { return <span className={`badge ${tone || ''}`}>{children}</span>; }

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.filter(Boolean).map(([k, l]) => (
        <button key={k} role="tab" aria-selected={value === k} className={value === k ? 'on' : ''} onClick={() => onChange(k)}>{l}</button>
      ))}
    </div>
  );
}

export function Money({ v, strong }) { return <span className={`num ${strong ? 'strong' : ''}`}>{money(v)}</span>; }

export function Search({ value, onChange, placeholder = 'بحث…' }) {
  return <input className="search" type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />;
}

// جدول بسيط يتحول إلى بطاقات على الهاتف
export function Table({ cols, rows, onRow, foot, rowKey = 'id' }) {
  return (
    <div className="table-wrap">
      <table className="tbl">
        <thead><tr>{cols.map((c) => <th key={c.k} className={c.num ? 'n' : ''}>{c.l}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[rowKey]} onClick={onRow ? () => onRow(r) : undefined} className={onRow ? 'click' : ''}>
              {cols.map((c) => <td key={c.k} data-l={c.l} className={c.num ? 'n' : ''}>{c.r ? c.r(r) : r[c.k] ?? '—'}</td>)}
            </tr>
          ))}
        </tbody>
        {foot && <tfoot><tr>{cols.map((c, i) => <td key={c.k} data-l={c.l} className={c.num ? 'n' : ''}>{foot[c.k] ?? (i === 0 ? 'الإجمالي' : '')}</td>)}</tr></tfoot>}
      </table>
    </div>
  );
}
