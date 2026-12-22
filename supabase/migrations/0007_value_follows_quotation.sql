-- قيمة المشروع = قيمة عرض السعر المرتبط به (آخر عرض سعر صالح عُدِّل)، وإن لم يوجد عرض سعر فمجموع الفواتير
create or replace function public.sync_project_value(p_project uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v numeric;
begin
  if p_project is null then return; end if;
  select total into v from public.documents
   where project_id = p_project and type = 'PQ' and status not in ('rejected','cancelled','expired')
   order by updated_at desc nulls last, created_at desc limit 1;
  if v is null then
    select sum(total) into v from public.documents
     where project_id = p_project and type = 'INV' and status <> 'cancelled';
  end if;
  if v is null then return; end if;
  insert into public.project_values(project_id, agreed_value, updated_at) values (p_project, v, now())
  on conflict (project_id) do update set agreed_value = excluded.agreed_value, updated_at = now();
end $$;
revoke execute on function public.sync_project_value(uuid) from public, anon, authenticated;

-- تطبيق القاعدة على المشاريع الحالية
select public.sync_project_value(id) from public.projects;
