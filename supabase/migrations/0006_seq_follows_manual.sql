-- الرقم التالي يتبع آخر رقم أُدخل يدوياً (حتى لو كان أصغر)، مع تخطّي الأرقام المستخدمة
create or replace function public.set_seq(p_kind text, p_year int, p_val int)
returns void language sql security definer set search_path = public as $$
  insert into public.counters(kind, year, last) values (p_kind, p_year, p_val)
  on conflict (kind, year) do update set last = excluded.last
$$;
revoke execute on function public.set_seq(text, int, int) from public, anon, authenticated;

create or replace function public.documents_before()
returns trigger language plpgsql security definer set search_path = public as $$
declare y int := extract(year from new.doc_date)::int; m text[]; n int;
begin
  if tg_op = 'INSERT' then
    if new.number is null or new.number = '' then
      loop
        n := public.next_seq(new.type, y);
        exit when not exists (select 1 from public.documents where number = public.fmt_number(new.type, y, n));
      end loop;
      new.number := public.fmt_number(new.type, y, n);
    else
      m := regexp_match(new.number, '^(\d{4})-' || new.type || '(\d+)$');
      if m is not null then perform public.set_seq(new.type, m[1]::int, m[2]::int); end if;
    end if;
  else
    if old.locked and not public.is_admin() then
      raise exception 'هذا المستند مقفل، ولا يعدّله إلا مدير النظام';
    end if;
    if new.type <> old.type then raise exception 'لا يمكن تغيير نوع المستند'; end if;
    if new.number <> old.number then
      m := regexp_match(new.number, '^(\d{4})-' || new.type || '(\d+)$');
      if m is not null then perform public.set_seq(new.type, m[1]::int, m[2]::int); end if;
    end if;
    new.updated_at := now();
  end if;
  if new.type = 'RV' then
    new.subtotal := coalesce(new.amount, 0);
    new.total := coalesce(new.amount, 0);
  end if;
  return new;
end $$;
