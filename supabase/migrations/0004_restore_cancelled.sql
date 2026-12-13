-- إرجاع إلغاء المستند: نحفظ الحالة السابقة عند الإلغاء لنعيدها عند الإرجاع
alter table public.documents add column if not exists status_before_cancel text;

create or replace function public.documents_cancel_track()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    new.status_before_cancel := old.status;
  elsif new.status <> 'cancelled' and old.status = 'cancelled' then
    new.status_before_cancel := null;
  end if;
  return new;
end $$;

drop trigger if exists documents_cancel_track on public.documents;
create trigger documents_cancel_track before update of status on public.documents
  for each row execute function public.documents_cancel_track();

-- المستندات الملغاة سابقاً: نقدّر حالتها قبل الإلغاء
update public.documents
   set status_before_cancel = case when issued_at is null then 'draft'
                                   when type = 'PQ' then 'sent' else 'issued' end
 where status = 'cancelled' and status_before_cancel is null;
