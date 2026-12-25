-- فاتورة واحدة لكل عرض سعر: ربط فاتورة بعرض سعر يستبدل الفاتورة المرتبطة به سابقاً (تُفك عنها الربط ولا تُحذف)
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
    -- فك ربط فاتورة قديمة بسبب استبدالها مسموح حتى لو كانت مقفلة
    if old.locked and not public.is_admin() and coalesce(current_setting('app.relink', true), '') <> '1' then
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

create or replace function public.documents_one_invoice()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.type = 'INV' and new.source_document_id is not null and new.status <> 'cancelled' then
    perform set_config('app.relink', '1', true);
    update public.documents set source_document_id = null
     where type = 'INV' and source_document_id = new.source_document_id and id <> new.id;
    perform set_config('app.relink', '', true);
  end if;
  return null;
end $$;
drop trigger if exists documents_one_invoice on public.documents;
create trigger documents_one_invoice after insert or update of source_document_id, status on public.documents
  for each row execute function public.documents_one_invoice();

