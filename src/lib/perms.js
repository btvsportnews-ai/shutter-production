// الوحدات وصلاحياتها الافتراضية لكل دور (مطابقة لدالة default_permissions في قاعدة البيانات)
export const MODULES = [
  ['dashboard', 'لوحة التحكم'],
  ['clients', 'العملاء'],
  ['projects', 'المشاريع'],
  ['collaborators', 'المتعاونون والطاقم'],
  ['finance', 'البيانات المالية للمشاريع'],
  ['expenses', 'المصروفات وإيصالات الصرف'],
  ['doc_PQ', 'عروض الأسعار'],
  ['doc_INV', 'الفواتير'],
  ['doc_DN', 'إشعارات التسليم'],
  ['doc_RV', 'سندات القبض'],
  ['reports', 'التقارير'],
  ['users', 'المستخدمون والصلاحيات'],
  ['settings', 'الإعدادات'],
];
const all = (v) => Object.fromEntries(MODULES.map(([k]) => [k, v]));
export const DEFAULT_PERMS = {
  admin: all('edit'),
  production_manager: { ...all('none'), dashboard: 'view', clients: 'edit', projects: 'edit', collaborators: 'edit', doc_PQ: 'edit', doc_DN: 'edit' },
  accountant: { ...all('none'), dashboard: 'view', clients: 'edit', projects: 'view', collaborators: 'view', finance: 'edit', expenses: 'edit', doc_PQ: 'edit', doc_INV: 'edit', doc_DN: 'view', doc_RV: 'edit', reports: 'view' },
  employee: { ...all('none'), dashboard: 'view', clients: 'view', projects: 'view', doc_DN: 'edit' },
};
export const LEVELS = { none: 'لا وصول', view: 'عرض', edit: 'عرض وتعديل' };
