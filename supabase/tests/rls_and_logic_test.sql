\set ON_ERROR_STOP 1
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000000a','admin@x.com','{"full_name":"Admin"}'),
 ('00000000-0000-0000-0000-00000000000b','emp@x.com','{}'),
 ('00000000-0000-0000-0000-00000000000c','acc@x.com','{}');
select email, role, active from profiles order by email;
-- admin activates accountant
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false);
update profiles set role='accountant', active=true, permissions=default_permissions('accountant') where email='acc@x.com';
insert into clients(id,name) values ('11111111-1111-1111-1111-111111111111','Southern Governorate');
insert into projects(id,client_id,name,service_type,request_date) values ('22222222-2222-2222-2222-222222222222','11111111-1111-1111-1111-111111111111','National Day Ad','ads','2026-12-01');
insert into projects(client_id,name) values ('11111111-1111-1111-1111-111111111111','Second');
select number from projects order by number;
insert into project_values values ('22222222-2222-2222-2222-222222222222', 500);
insert into collaborators(id,name,specialty) values ('33333333-3333-3333-3333-333333333333','Ali','Camera');
insert into project_collaborators(project_id,collaborator_id,role,fee) values ('22222222-2222-2222-2222-222222222222','33333333-3333-3333-3333-333333333333','Camera',120);
insert into expenses(project_id,category,collaborator_id,amount,expense_date) values ('22222222-2222-2222-2222-222222222222','collaborator_fee','33333333-3333-3333-3333-333333333333',50,'2026-12-05');
insert into expenses(project_id,category,amount) values ('22222222-2222-2222-2222-222222222222','equipment_rental',30.5);
select number, category, amount from expenses;
insert into documents(id,type,doc_date,client_id,client_name,project_id,terms) values ('44444444-4444-4444-4444-444444444444','PQ','2026-12-02','11111111-1111-1111-1111-111111111111','Southern Governorate','22222222-2222-2222-2222-222222222222','["a"]');
insert into document_items(document_id,position,title,qty,unit_price) values ('44444444-4444-4444-4444-444444444444',0,'Short Video',1,80),('44444444-4444-4444-4444-444444444444',1,'Photos',2,70.25);
insert into documents(id,type,doc_date,client_name,project_id,source_document_id,show_stamp,show_signature,show_bank) values ('55555555-5555-5555-5555-555555555555','INV','2026-12-03','Southern Governorate','22222222-2222-2222-2222-222222222222','44444444-4444-4444-4444-444444444444',false,false,true);
insert into document_items(document_id,title,qty,unit_price) values ('55555555-5555-5555-5555-555555555555','Short Video',1,300);
insert into documents(type,doc_date,client_name,number) values ('DN','2026-12-04','X','2026-DN0010');
insert into documents(type,doc_date,client_name) values ('DN','2026-12-04','Y');
select type, number, total from documents order by number;
-- accountant: RV over limit fails, valid RV works
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000c',false);
do $$ begin
  insert into documents(type,client_name,invoice_id,amount,payment_type,payment_method) values ('RV','Southern Governorate','55555555-5555-5555-5555-555555555555',400,'advance','cash');
  raise exception 'SHOULD HAVE FAILED';
exception when others then raise notice 'ok blocked: %', sqlerrm; end $$;
insert into documents(type,doc_date,client_name,invoice_id,amount,payment_type,payment_method) values ('RV','2026-12-06','Southern Governorate','55555555-5555-5555-5555-555555555555',200,'advance','bank_transfer');
select number, total, project_id is not null as linked from documents where type='RV';
select number,total,paid,balance,payment_status from invoice_balances;
select number, agreed_value, invoiced, collected, receivable, collaborator_fees, collaborator_paid, collaborator_due, total_costs, expected_profit, actual_profit, cash_out, net_cash_flow from project_finance where number like '%0001';
select name, total_due, total_paid, remaining, projects_count from collaborator_balances;
-- lock & edit
reset role; update documents set locked=true where id='55555555-5555-5555-5555-555555555555'; set role authenticated;
do $$ begin update documents set client_name='Z' where id='55555555-5555-5555-5555-555555555555'; raise exception 'SHOULD HAVE FAILED'; exception when others then raise notice 'ok locked: %', sqlerrm; end $$;
-- inactive employee sees nothing
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
select 'inactive sees projects', count(*) from projects;
do $$ begin update profiles set role='admin', active=true where email='emp@x.com'; raise exception 'SHOULD HAVE FAILED'; exception when others then raise notice 'ok no escalation: %', sqlerrm; end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false);
update profiles set active=true where email='emp@x.com';
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
select 'employee projects', count(*) from projects;
select 'employee values', count(*) from project_values;
select 'employee docs visible', string_agg(type,',') from documents;
select 'employee finance view agreed', agreed_value, collected from project_finance where number like '%0001';
do $$ begin insert into documents(type,client_name) values ('INV','hack'); raise exception 'SHOULD HAVE FAILED'; exception when others then raise notice 'ok INV blocked: %', sqlerrm; end $$;
insert into documents(type,client_name) values ('DN','ok');
insert into storage.objects(bucket_id,name) values ('files','documents/DN/x.pdf');
do $$ begin insert into storage.objects(bucket_id,name) values ('files','documents/INV/x.pdf'); raise exception 'SHOULD HAVE FAILED'; exception when others then raise notice 'ok storage blocked: %', sqlerrm; end $$;
-- last admin protection
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false);
do $$ begin update profiles set role='employee' where email='admin@x.com'; raise exception 'SHOULD HAVE FAILED'; exception when others then raise notice 'ok last admin: %', sqlerrm; end $$;
select 'ALL TESTS DONE';
