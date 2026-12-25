-- ربط الفاتورة تلقائياً بعرض السعر: إذا لم تكن مربوطة، ووُجد عرض سعر واحد فقط لنفس العميل وبنفس المبلغ وليس له فاتورة
create or replace function public.quote_for_invoice(p_inv uuid, p_client uuid, p_client_name text, p_total numeric)
returns uuid language sql stable security definer set search_path = public as $$
  select case when count(*) = 1 then min(p.id::text)::uuid end
    from public.documents p
   where p.type = 'PQ' and p.status not in ('cancelled','rejected','expired')
     and coalesce(p_total, 0) > 0 and abs(p.total - p_total) < 0.0005
     and ((p_client is not null and p.client_id = p_client)
          or lower(btrim(coalesce(p.client_name, ''))) = lower(btrim(coalesce(p_client_name, ''))))
     and not exists (select 1 from public.documents i
                      where i.type = 'INV' and i.status <> 'cancelled' and i.source_document_id = p.id and i.id <> p_inv)
$$;
revoke execute on function public.quote_for_invoice(uuid, uuid, text, numeric) from public, anon, authenticated;

create or replace function public.documents_autolink()
returns trigger language plpgsql security definer set search_path = public as $$
declare pq uuid;
begin
  if new.type = 'INV' and new.source_document_id is null and new.status <> 'cancelled'
     and coalesce(current_setting('app.relink', true), '') <> '1'
     and (tg_op = 'INSERT' or new.total is distinct from old.total) then
    pq := public.quote_for_invoice(new.id, new.client_id, new.client_name, new.total);
    if pq is not null then
      new.source_document_id := pq;
      if new.project_id is null then select project_id into new.project_id from public.documents where id = pq; end if;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists documents_autolink on public.documents;
create trigger documents_autolink before insert or update on public.documents
  for each row execute function public.documents_autolink();

-- الفواتير الحالية غير المربوطة
do $$
declare r record; pq uuid;
begin
  for r in select id, client_id, client_name, total, project_id from public.documents
            where type = 'INV' and source_document_id is null and status <> 'cancelled'
            order by doc_date, created_at loop
    pq := public.quote_for_invoice(r.id, r.client_id, r.client_name, r.total);
    if pq is not null then
      update public.documents set source_document_id = pq,
             project_id = coalesce(r.project_id, (select project_id from public.documents where id = pq))
       where id = r.id;
    end if;
  end loop;
end $$;
