-- المالية حسب عروض الأسعار: ربط المصروفات بعرض سعر، وحساب مالية كل عرض سعر
alter table public.expenses add column if not exists quotation_id uuid references public.documents(id) on delete set null;
create index if not exists expenses_quotation_idx on public.expenses(quotation_id);

-- مالية عرض السعر: يُحتسب فقط إذا كان معتمداً (الملغى والمرفوض وغير المعتمد لا يُحتسب)
create or replace view public.quotation_finance with (security_invoker = true) as
select pq.id as quotation_id, pq.number, pq.doc_date, pq.client_id, pq.client_name, pq.project_id, pq.status,
       pq.total as value,
       (pq.status = 'approved') as counted,
       coalesce(iv.invoices, 0) as invoices,
       coalesce(iv.invoiced, 0) as invoiced,
       coalesce(iv.collected, 0) as collected,
       coalesce(iv.invoiced, 0) - coalesce(iv.collected, 0) as receivable,
       coalesce(ex.costs, 0) as costs,
       coalesce(ex.paid_costs, 0) as paid_costs,
       coalesce(ex.pending_costs, 0) as pending_costs,
       coalesce(ex.collaborator_fees, 0) as collaborator_fees,
       coalesce(iv.collected, 0) - coalesce(ex.costs, 0) as profit,
       pq.total - coalesce(ex.costs, 0) as expected_profit
  from public.documents pq
  left join lateral (
    select count(*) as invoices, sum(b.total) as invoiced, sum(b.paid) as collected
      from public.invoice_balances b join public.documents i on i.id = b.id
     where i.source_document_id = pq.id and i.status <> 'cancelled'
  ) iv on true
  left join lateral (
    select sum(e.amount) as costs,
           sum(e.amount) filter (where e.status = 'paid') as paid_costs,
           sum(e.amount) filter (where e.status = 'pending') as pending_costs,
           sum(e.amount) filter (where e.category = 'collaborator_fee') as collaborator_fees
      from public.expenses e where e.quotation_id = pq.id
  ) ex on true
 where pq.type = 'PQ';
grant select on public.quotation_finance to authenticated;
