-- =====================================================================
--  Shutter Production — قاعدة البيانات الكاملة (Supabase / Postgres 15+)
--  شغّل هذا الملف مرة واحدة في Supabase: SQL Editor ← New query ← Run
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1) المستخدمون والصلاحيات
-- ---------------------------------------------------------------------
-- الوحدات (modules) وقيم الصلاحية: none / view / edit
--  dashboard, clients, projects, collaborators, finance, expenses,
--  doc_PQ, doc_INV, doc_DN, doc_RV, reports, users, settings

create or replace function public.default_permissions(p_role text)
returns jsonb language sql immutable as $$
  select case p_role
    when 'admin' then '{"dashboard":"edit","clients":"edit","projects":"edit","collaborators":"edit","finance":"edit","expenses":"edit","doc_PQ":"edit","doc_INV":"edit","doc_DN":"edit","doc_RV":"edit","reports":"edit","users":"edit","settings":"edit"}'::jsonb
    when 'production_manager' then '{"dashboard":"view","clients":"edit","projects":"edit","collaborators":"edit","finance":"none","expenses":"none","doc_PQ":"edit","doc_INV":"none","doc_DN":"edit","doc_RV":"none","reports":"none","users":"none","settings":"none"}'::jsonb
    when 'accountant' then '{"dashboard":"view","clients":"edit","projects":"view","collaborators":"view","finance":"edit","expenses":"edit","doc_PQ":"edit","doc_INV":"edit","doc_DN":"view","doc_RV":"edit","reports":"view","users":"none","settings":"none"}'::jsonb
    else '{"dashboard":"view","clients":"view","projects":"view","collaborators":"none","finance":"none","expenses":"none","doc_PQ":"none","doc_INV":"none","doc_DN":"edit","doc_RV":"none","reports":"none","users":"none","settings":"none"}'::jsonb
  end
$$;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text,
  role text not null default 'employee' check (role in ('admin','production_manager','accountant','employee')),
  active boolean not null default false,
  permissions jsonb not null default public.default_permissions('employee'),
  created_at timestamptz not null default now()
);

-- صلاحية المستخدم الحالي لوحدة معيّنة
create or replace function public.perm(p_module text)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(
    (select case when p.role = 'admin' then 'edit'
                 else coalesce(p.permissions ->> p_module, 'none') end
       from public.profiles p where p.id = auth.uid() and p.active),
    'none')
$$;
create or replace function public.can_view(p_module text) returns boolean
  language sql stable as $$ select public.perm(p_module) in ('view','edit') $$;
create or replace function public.can_edit(p_module text) returns boolean
  language sql stable as $$ select public.perm(p_module) = 'edit' $$;
create or replace function public.is_active_user() returns boolean
  language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.profiles where id = auth.uid() and active)
$$;
create or replace function public.is_admin() returns boolean
  language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.profiles where id = auth.uid() and active and role = 'admin')
$$;

-- أول مستخدم يسجّل يصبح مدير النظام ومفعّلاً؛ البقية بانتظار تفعيل المدير
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare first_user boolean;
begin
  select not exists(select 1 from public.profiles) into first_user;
  insert into public.profiles(id, full_name, email, role, active, permissions)
  values (new.id,
          coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email,'@',1)),
          new.email,
          case when first_user then 'admin' else 'employee' end,
          first_user,
          public.default_permissions(case when first_user then 'admin' else 'employee' end));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- منع المستخدم من رفع صلاحياته بنفسه، وحماية آخر مدير نظام
create or replace function public.guard_profile_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.can_edit('users') then
    if new.role is distinct from old.role or new.active is distinct from old.active
       or new.permissions is distinct from old.permissions then
      raise exception 'لا تملك صلاحية تعديل الأدوار والصلاحيات';
    end if;
  end if;
  if old.role = 'admin' and old.active and (new.role <> 'admin' or not new.active) then
    if (select count(*) from public.profiles where role = 'admin' and active and id <> old.id) = 0 then
      raise exception 'لا يمكن إزالة آخر مدير نظام';
    end if;
  end if;
  return new;
end $$;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile_update();

-- ---------------------------------------------------------------------
-- 2) إعدادات الشركة
-- ---------------------------------------------------------------------
create table public.company_settings (
  id int primary key default 1 check (id = 1),
  company_name text not null default 'Shutter Production',
  email text not null default 'Shutterpto.bh@gmail.com',
  mobile text not null default '+973 39450120',
  cr text not null default '126271-2',
  acc_name text not null default 'SHUTTER PRODUCTION',
  acc_no text not null default '100001353740',
  iban text not null default 'BH29BIBB00100001353740',
  default_terms jsonb not null default '["This quotation calculated by Bahrain Dinars.","The price is subject to change if there is any change in Description and Quantity.","Quotation validity only Three weeks from the date of the quotation.","Production will start after receiving the Down payment or LPO.","Client to arrange fixing permission if required."]'::jsonb,
  quotation_validity_days int not null default 21,
  start_pq int not null default 1024,
  start_inv int not null default 206,
  start_dn int not null default 1,
  start_rv int not null default 1,
  logo_path text,
  stamp_path text,
  signature_path text,
  updated_at timestamptz not null default now()
);
insert into public.company_settings(id) values (1);

-- ---------------------------------------------------------------------
-- 3) العملاء والمشاريع والمتعاونون
-- ---------------------------------------------------------------------
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  organization text,
  contact_person text,
  phone text,
  email text,
  country text default 'Bahrain',
  city text default 'Manama',
  notes text,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.counters (
  kind text not null,   -- PRJ, PV, PQ, INV, DN, RV
  year int not null,
  last int not null,
  primary key (kind, year)
);

-- يعطي الرقم التالي بأمان (قفل الصف يمنع التكرار عند الإصدار المتزامن)
create or replace function public.next_seq(p_kind text, p_year int)
returns int language plpgsql security definer set search_path = public as $$
declare v int; s int;
begin
  select case p_kind when 'PQ' then start_pq when 'INV' then start_inv
                     when 'DN' then start_dn when 'RV' then start_rv else 1 end
    into s from public.company_settings where id = 1;
  insert into public.counters(kind, year, last) values (p_kind, p_year, coalesce(s,1))
  on conflict (kind, year) do update set last = public.counters.last + 1
  returning last into v;
  return v;
end $$;

-- عند إدخال رقم يدوي: نرفع العدّاد حتى لا يتكرر لاحقاً
create or replace function public.bump_seq(p_kind text, p_year int, p_val int)
returns void language sql security definer set search_path = public as $$
  insert into public.counters(kind, year, last) values (p_kind, p_year, p_val)
  on conflict (kind, year) do update set last = greatest(public.counters.last, excluded.last)
$$;

create or replace function public.fmt_number(p_kind text, p_year int, p_seq int)
returns text language sql immutable as $$ select p_year || '-' || p_kind || lpad(p_seq::text, 4, '0') $$;

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  number text unique,
  client_id uuid references public.clients(id) on delete restrict,
  name text not null,
  request_date date not null default current_date,
  execution_date date,
  service_type text not null default 'other' check (service_type in
    ('video','photo','field_coverage','editing','motion_graphics','infographics','design','ads','tv_reports','audio','full_production','other')),
  description text,
  status text not null default 'new' check (status in ('new','in_progress','completed','awaiting_payment','closed','cancelled')),
  notes text,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create or replace function public.projects_number()
returns trigger language plpgsql security definer set search_path = public as $$
declare y int := extract(year from coalesce(new.request_date, current_date))::int;
begin
  if new.number is null or new.number = '' then
    new.number := public.fmt_number('PRJ', y, public.next_seq('PRJ', y));
  end if;
  return new;
end $$;
create trigger projects_number before insert on public.projects
  for each row execute function public.projects_number();

-- القيمة المالية في جدول منفصل حتى لا يراها من لا يملك صلاحية «المالية»
create table public.project_values (
  project_id uuid primary key references public.projects(id) on delete cascade,
  agreed_value numeric(14,3) not null default 0 check (agreed_value >= 0),
  updated_at timestamptz not null default now()
);

create table public.project_attachments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  file_path text not null,
  file_name text not null,
  uploaded_by uuid default auth.uid() references public.profiles(id) on delete set null,
  uploaded_at timestamptz not null default now()
);

-- المتعاونون وأعضاء الطاقم الداخلي في جدول واحد (kind)
create table public.collaborators (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'collaborator' check (kind in ('collaborator','staff')),
  name text not null,
  phone text,
  specialty text,
  job_title text,
  default_fee numeric(14,3) default 0,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.project_collaborators (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  collaborator_id uuid not null references public.collaborators(id) on delete restrict,
  role text,
  fee numeric(14,3) not null default 0 check (fee >= 0),
  notes text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 4) المصروفات وإيصالات الصرف
-- ---------------------------------------------------------------------
create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  number text unique,
  project_id uuid references public.projects(id) on delete set null,
  category text not null check (category in ('collaborator_fee','equipment_rental','transport','operational','other')),
  collaborator_id uuid references public.collaborators(id) on delete set null,
  amount numeric(14,3) not null check (amount > 0),
  expense_date date not null default current_date,
  payee text,
  payment_method text not null default 'cash' check (payment_method in ('cash','bank_transfer','cheque','card','benefitpay')),
  description text,
  attachment_path text,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (category <> 'collaborator_fee' or collaborator_id is not null)
);
create or replace function public.expenses_number()
returns trigger language plpgsql security definer set search_path = public as $$
declare y int := extract(year from coalesce(new.expense_date, current_date))::int;
begin
  if new.number is null or new.number = '' then
    new.number := public.fmt_number('PV', y, public.next_seq('PV', y));
  end if;
  return new;
end $$;
create trigger expenses_number before insert on public.expenses
  for each row execute function public.expenses_number();

-- ---------------------------------------------------------------------
-- 5) المستندات الرسمية: عرض سعر / فاتورة / إشعار تسليم / سند قبض
-- ---------------------------------------------------------------------
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('PQ','INV','DN','RV')),
  number text unique,
  doc_date date not null default current_date,
  status text not null default 'draft',
  client_id uuid references public.clients(id) on delete set null,
  client_name text not null,
  client_country text default 'Bahrain',
  client_city text default 'Manama',
  project_id uuid references public.projects(id) on delete set null,
  source_document_id uuid references public.documents(id) on delete set null,  -- عرض السعر الذي تحولت منه الفاتورة
  invoice_id uuid references public.documents(id) on delete set null,          -- الفاتورة التي يسددها سند القبض
  terms jsonb not null default '[]'::jsonb,
  show_stamp boolean not null default true,
  show_signature boolean not null default true,
  show_prices boolean not null default true,
  show_bank boolean not null default false,
  subtotal numeric(14,3) not null default 0,
  total numeric(14,3) not null default 0,
  -- حقول سند القبض
  amount numeric(14,3),
  payment_method text check (payment_method in ('cash','bank_transfer','cheque','card','benefitpay')),
  payment_type text check (payment_type in ('advance','partial','final')),
  cheque_no text,
  bank_name text,
  description text,
  received_by text,
  attachment_path text,      -- صورة/PDF الإيصال الأصلي
  pdf_path text,             -- آخر نسخة PDF صادرة
  issued_at timestamptz,
  locked boolean not null default false,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (type <> 'RV' or (amount is not null and amount > 0)),
  check (status in ('draft','sent','approved','rejected','expired','issued','cancelled'))
);
create index on public.documents(type, doc_date);
create index on public.documents(project_id);
create index on public.documents(invoice_id);

create table public.document_items (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  position int not null default 0,
  title text not null default '',
  details text not null default '',
  note text not null default '',
  qty numeric(14,3) not null default 1,
  qty_label text,             -- لعرض الكمية كنص (مثل: 2 days) إن رغبت
  unit_price numeric(14,3)
);
create index on public.document_items(document_id);

create table public.document_versions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  version int not null,
  pdf_path text,
  snapshot jsonb not null,
  issued_by uuid default auth.uid() references public.profiles(id) on delete set null,
  issued_at timestamptz not null default now(),
  unique (document_id, version)
);

-- الترقيم التلقائي للمستندات + حماية التعديل بعد القفل
create or replace function public.documents_before()
returns trigger language plpgsql security definer set search_path = public as $$
declare y int := extract(year from new.doc_date)::int; m text[];
begin
  if tg_op = 'INSERT' then
    if new.number is null or new.number = '' then
      new.number := public.fmt_number(new.type, y, public.next_seq(new.type, y));
    else
      m := regexp_match(new.number, '^(\d{4})-' || new.type || '(\d+)$');
      if m is not null then perform public.bump_seq(new.type, m[1]::int, m[2]::int); end if;
    end if;
  else
    if old.locked and not public.is_admin() then
      raise exception 'هذا المستند مقفل، ولا يعدّله إلا مدير النظام';
    end if;
    if new.type <> old.type then raise exception 'لا يمكن تغيير نوع المستند'; end if;
    if new.number <> old.number then
      m := regexp_match(new.number, '^(\d{4})-' || new.type || '(\d+)$');
      if m is not null then perform public.bump_seq(new.type, m[1]::int, m[2]::int); end if;
    end if;
    new.updated_at := now();
  end if;
  if new.type = 'RV' then
    new.subtotal := coalesce(new.amount, 0);
    new.total := coalesce(new.amount, 0);
  end if;
  return new;
end $$;
create trigger documents_before before insert or update on public.documents
  for each row execute function public.documents_before();

-- إعادة حساب الإجماليات عند تغيّر البنود
create or replace function public.recalc_document(p_id uuid)
returns void language sql security definer set search_path = public as $$
  update public.documents d
     set subtotal = s.t, total = s.t
    from (select coalesce(sum(round(qty * coalesce(unit_price,0), 3)), 0) t
            from public.document_items where document_id = p_id) s
   where d.id = p_id and d.type <> 'RV'
$$;
create or replace function public.document_items_after()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.recalc_document(coalesce(new.document_id, old.document_id));
  return null;
end $$;
create trigger document_items_after after insert or update or delete on public.document_items
  for each row execute function public.document_items_after();

-- سند القبض لا يتجاوز المتبقي على الفاتورة (إلا لمدير النظام)
create or replace function public.rv_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare inv_total numeric; paid numeric;
begin
  if new.type = 'RV' and new.invoice_id is not null and new.status <> 'cancelled' then
    select total into inv_total from public.documents where id = new.invoice_id and type = 'INV';
    if inv_total is null then raise exception 'الفاتورة المرتبطة غير موجودة'; end if;
    select coalesce(sum(amount),0) into paid from public.documents
     where type = 'RV' and invoice_id = new.invoice_id and status <> 'cancelled' and id <> new.id;
    if paid + new.amount > inv_total + 0.0005 and not public.is_admin() then
      raise exception 'مبلغ السند (%) يتجاوز المتبقي على الفاتورة (%)', new.amount, inv_total - paid;
    end if;
    if new.project_id is null then
      select project_id into new.project_id from public.documents where id = new.invoice_id;
    end if;
  end if;
  return new;
end $$;
create trigger documents_rv_guard before insert or update on public.documents
  for each row execute function public.rv_guard();

-- ---------------------------------------------------------------------
-- 6) العروض المحسوبة (Views) — تحترم صلاحيات RLS لمن يستعلم
-- ---------------------------------------------------------------------
create view public.invoice_balances with (security_invoker = true) as
select i.id, i.number, i.doc_date, i.client_id, i.client_name, i.project_id, i.total,
       coalesce(p.paid, 0) as paid,
       i.total - coalesce(p.paid, 0) as balance,
       case when i.status = 'cancelled' then 'cancelled'
            when coalesce(p.paid,0) <= 0 then 'unpaid'
            when coalesce(p.paid,0) + 0.0005 < i.total then 'partial'
            else 'paid' end as payment_status
  from public.documents i
  left join (select invoice_id, sum(amount) paid from public.documents
              where type = 'RV' and status <> 'cancelled' and invoice_id is not null
              group by invoice_id) p on p.invoice_id = i.id
 where i.type = 'INV';

-- مالية المشروع: يفصل بين الربح المحاسبي والتدفق النقدي
--  الإيراد المحاسبي = إجمالي الفواتير الصادرة
--  التكاليف = كل المصروفات (عدا دفعات المتعاونين) + أجور المتعاونين المتفق عليها كاملة (مستحقة أو مدفوعة)
--  الربح المتوقع = القيمة المتفق عليها − التكاليف
--  الربح الفعلي (محاسبي) = الفواتير − التكاليف
--  التدفق النقدي = المحصّل فعلاً − المدفوع فعلاً
create view public.project_finance with (security_invoker = true) as
select p.id as project_id, p.number, p.name, p.client_id, p.status, p.request_date, p.execution_date,
       coalesce(v.agreed_value, 0) as agreed_value,
       coalesce(inv.invoiced, 0) as invoiced,
       coalesce(rv.collected, 0) as collected,
       coalesce(v.agreed_value, 0) - coalesce(rv.collected, 0) as receivable,
       coalesce(rv.advance, 0) as advance_collected,
       coalesce(rv.partial, 0) as partial_collected,
       coalesce(rv.final, 0) as final_collected,
       coalesce(ex.other_paid, 0) as other_expenses,
       coalesce(ex.equipment, 0) as equipment_expenses,
       coalesce(ex.transport, 0) as transport_expenses,
       coalesce(ex.operational, 0) as operational_expenses,
       coalesce(ex.misc, 0) as misc_expenses,
       coalesce(pc.fees, 0) as collaborator_fees,
       coalesce(ex.collab_paid, 0) as collaborator_paid,
       coalesce(pc.fees, 0) - coalesce(ex.collab_paid, 0) as collaborator_due,
       coalesce(ex.other_paid, 0) + coalesce(pc.fees, 0) as total_costs,
       coalesce(v.agreed_value, 0) - (coalesce(ex.other_paid, 0) + coalesce(pc.fees, 0)) as expected_profit,
       coalesce(inv.invoiced, 0) - (coalesce(ex.other_paid, 0) + coalesce(pc.fees, 0)) as actual_profit,
       coalesce(ex.all_paid, 0) as cash_out,
       coalesce(rv.collected, 0) - coalesce(ex.all_paid, 0) as net_cash_flow
  from public.projects p
  left join public.project_values v on v.project_id = p.id
  left join (select project_id, sum(total) invoiced from public.documents
              where type = 'INV' and status <> 'cancelled' group by project_id) inv on inv.project_id = p.id
  left join (select project_id, sum(amount) collected,
                    sum(amount) filter (where payment_type = 'advance') advance,
                    sum(amount) filter (where payment_type = 'partial') partial,
                    sum(amount) filter (where payment_type = 'final') final
               from public.documents where type = 'RV' and status <> 'cancelled' group by project_id) rv on rv.project_id = p.id
  left join (select project_id,
                    sum(amount) all_paid,
                    sum(amount) filter (where category <> 'collaborator_fee') other_paid,
                    sum(amount) filter (where category = 'collaborator_fee') collab_paid,
                    sum(amount) filter (where category = 'equipment_rental') equipment,
                    sum(amount) filter (where category = 'transport') transport,
                    sum(amount) filter (where category = 'operational') operational,
                    sum(amount) filter (where category = 'other') misc
               from public.expenses group by project_id) ex on ex.project_id = p.id
  left join (select project_id, sum(fee) fees from public.project_collaborators group by project_id) pc on pc.project_id = p.id;

create view public.collaborator_balances with (security_invoker = true) as
select c.id, c.kind, c.name, c.phone, c.specialty, c.job_title, c.default_fee, c.active,
       coalesce(pc.projects, 0) as projects_count,
       coalesce(pc.due, 0) as total_due,
       coalesce(ex.paid, 0) as total_paid,
       coalesce(pc.due, 0) - coalesce(ex.paid, 0) as remaining
  from public.collaborators c
  left join (select collaborator_id, count(distinct project_id) projects, sum(fee) due
               from public.project_collaborators group by collaborator_id) pc on pc.collaborator_id = c.id
  left join (select collaborator_id, sum(amount) paid from public.expenses
              where category = 'collaborator_fee' group by collaborator_id) ex on ex.collaborator_id = c.id;

-- ---------------------------------------------------------------------
-- 7) سياسات حماية البيانات (RLS)
-- ---------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.company_settings enable row level security;
alter table public.clients enable row level security;
alter table public.counters enable row level security;
alter table public.projects enable row level security;
alter table public.project_values enable row level security;
alter table public.project_attachments enable row level security;
alter table public.collaborators enable row level security;
alter table public.project_collaborators enable row level security;
alter table public.expenses enable row level security;
alter table public.documents enable row level security;
alter table public.document_items enable row level security;
alter table public.document_versions enable row level security;

create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.can_view('users'));
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid() or public.can_edit('users'));
create policy profiles_delete on public.profiles for delete to authenticated
  using (public.can_edit('users') and id <> auth.uid());

create policy settings_select on public.company_settings for select to authenticated using (public.is_active_user());
create policy settings_update on public.company_settings for update to authenticated using (public.can_edit('settings'));

create policy clients_select on public.clients for select to authenticated
  using (public.can_view('clients') or public.can_view('projects'));
create policy clients_insert on public.clients for insert to authenticated with check (public.can_edit('clients'));
create policy clients_update on public.clients for update to authenticated using (public.can_edit('clients'));
create policy clients_delete on public.clients for delete to authenticated using (public.can_edit('clients'));

-- counters: لا وصول مباشر (تُدار عبر الدوال فقط)

create policy projects_select on public.projects for select to authenticated using (public.can_view('projects'));
create policy projects_insert on public.projects for insert to authenticated with check (public.can_edit('projects'));
create policy projects_update on public.projects for update to authenticated using (public.can_edit('projects'));
create policy projects_delete on public.projects for delete to authenticated using (public.can_edit('projects'));

create policy pv_select on public.project_values for select to authenticated using (public.can_view('finance'));
create policy pv_insert on public.project_values for insert to authenticated with check (public.can_edit('finance'));
create policy pv_update on public.project_values for update to authenticated using (public.can_edit('finance'));
create policy pv_delete on public.project_values for delete to authenticated using (public.can_edit('finance'));

create policy pa_select on public.project_attachments for select to authenticated using (public.can_view('projects'));
create policy pa_insert on public.project_attachments for insert to authenticated with check (public.can_edit('projects'));
create policy pa_delete on public.project_attachments for delete to authenticated using (public.can_edit('projects'));

create policy collab_select on public.collaborators for select to authenticated using (public.can_view('collaborators'));
create policy collab_insert on public.collaborators for insert to authenticated with check (public.can_edit('collaborators'));
create policy collab_update on public.collaborators for update to authenticated using (public.can_edit('collaborators'));
create policy collab_delete on public.collaborators for delete to authenticated using (public.can_edit('collaborators'));

create policy pc_select on public.project_collaborators for select to authenticated using (public.can_view('collaborators'));
create policy pc_insert on public.project_collaborators for insert to authenticated with check (public.can_edit('collaborators'));
create policy pc_update on public.project_collaborators for update to authenticated using (public.can_edit('collaborators'));
create policy pc_delete on public.project_collaborators for delete to authenticated using (public.can_edit('collaborators'));

create policy exp_select on public.expenses for select to authenticated using (public.can_view('expenses') or public.can_view('finance'));
create policy exp_insert on public.expenses for insert to authenticated with check (public.can_edit('expenses'));
create policy exp_update on public.expenses for update to authenticated using (public.can_edit('expenses'));
create policy exp_delete on public.expenses for delete to authenticated using (public.can_edit('expenses'));

create policy docs_select on public.documents for select to authenticated using (public.can_view('doc_' || type));
create policy docs_insert on public.documents for insert to authenticated with check (public.can_edit('doc_' || type));
create policy docs_update on public.documents for update to authenticated using (public.can_edit('doc_' || type));
create policy docs_delete on public.documents for delete to authenticated
  using (public.can_edit('doc_' || type) and (not locked or public.is_admin()));

create policy items_select on public.document_items for select to authenticated
  using (exists(select 1 from public.documents d where d.id = document_id and public.can_view('doc_' || d.type)));
create policy items_write on public.document_items for all to authenticated
  using (exists(select 1 from public.documents d where d.id = document_id and public.can_edit('doc_' || d.type) and (not d.locked or public.is_admin())))
  with check (exists(select 1 from public.documents d where d.id = document_id and public.can_edit('doc_' || d.type) and (not d.locked or public.is_admin())));

create policy versions_select on public.document_versions for select to authenticated
  using (exists(select 1 from public.documents d where d.id = document_id and public.can_view('doc_' || d.type)));
create policy versions_insert on public.document_versions for insert to authenticated
  with check (exists(select 1 from public.documents d where d.id = document_id and public.can_edit('doc_' || d.type)));

-- ---------------------------------------------------------------------
-- 8) التخزين (Storage): ملفات PDF والمرفقات والهوية
--    bucket خاص اسمه files، والمسارات:
--    documents/<type>/<number>-v<n>.pdf | attachments/<project_id>/... | receipts/... | branding/...
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public) values ('files', 'files', false)
  on conflict (id) do nothing;

create policy files_read on storage.objects for select to authenticated
  using (bucket_id = 'files' and public.is_active_user() and (
    (storage.foldername(name))[1] = 'branding'
    or ((storage.foldername(name))[1] = 'documents' and public.can_view('doc_' || (storage.foldername(name))[2]))
    or ((storage.foldername(name))[1] = 'attachments' and public.can_view('projects'))
    or ((storage.foldername(name))[1] = 'receipts' and (public.can_view('expenses') or public.can_view('doc_RV') or public.can_view('finance')))
  ));
create policy files_write on storage.objects for insert to authenticated
  with check (bucket_id = 'files' and public.is_active_user() and (
    ((storage.foldername(name))[1] = 'branding' and public.can_edit('settings'))
    or ((storage.foldername(name))[1] = 'documents' and public.can_edit('doc_' || (storage.foldername(name))[2]))
    or ((storage.foldername(name))[1] = 'attachments' and public.can_edit('projects'))
    or ((storage.foldername(name))[1] = 'receipts' and (public.can_edit('expenses') or public.can_edit('doc_RV')))
  ));
create policy files_update on storage.objects for update to authenticated
  using (bucket_id = 'files' and public.is_active_user() and (
    ((storage.foldername(name))[1] = 'branding' and public.can_edit('settings'))
    or ((storage.foldername(name))[1] = 'documents' and public.can_edit('doc_' || (storage.foldername(name))[2]))
  ));
create policy files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'files' and public.is_active_user() and (
    ((storage.foldername(name))[1] = 'branding' and public.can_edit('settings'))
    or ((storage.foldername(name))[1] = 'attachments' and public.can_edit('projects'))
    or ((storage.foldername(name))[1] = 'receipts' and (public.can_edit('expenses') or public.can_edit('doc_RV')))
  ));

-- صلاحيات الجداول للمستخدمين المسجلين (RLS تبقى هي الحَكَم)
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke all on public.counters from authenticated, anon;
grant select on public.invoice_balances, public.project_finance, public.collaborator_balances to authenticated;
revoke execute on function public.next_seq(text,int), public.bump_seq(text,int,int) from public, anon, authenticated;
