-- عرض الرقم التالي للمستند دون حجزه: يظهر تلقائياً في المستند الجديد ويمكن تعديله يدوياً
create or replace function public.peek_doc_number(p_type text, p_date date default current_date)
returns text language plpgsql stable security definer set search_path = public as $$
declare y int := extract(year from coalesce(p_date, current_date))::int; n int; s int;
begin
  if p_type not in ('PQ','INV','DN','RV') then return null; end if;
  if auth.uid() is null then return null; end if;
  select last + 1 into n from public.counters where kind = p_type and year = y;
  if n is null then
    select case p_type when 'PQ' then start_pq when 'INV' then start_inv
                       when 'DN' then start_dn when 'RV' then start_rv end
      into s from public.company_settings where id = 1;
    n := coalesce(s, 1);
  end if;
  -- تخطّي أي رقم مستخدم يدوياً
  while exists (select 1 from public.documents where number = public.fmt_number(p_type, y, n)) loop n := n + 1; end loop;
  return public.fmt_number(p_type, y, n);
end $$;
revoke execute on function public.peek_doc_number(text, date) from public, anon;
grant execute on function public.peek_doc_number(text, date) to authenticated;
