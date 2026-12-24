-- Fix production renewal creation: PostgreSQL CASE resolves validation method to text.
create or replace function public.start_renewal(target_certificate uuid, target_due_date timestamptz default null)
returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare target_org uuid; workflow_id uuid; deployment record; deployment_task uuid;
begin
  select organization_id into target_org from public.certificates where id = target_certificate;
  if target_org is null or not public.has_org_permission(target_org, array['owner','admin','operator']::public.organization_role[]) then raise exception 'not authorized'; end if;
  if exists(select 1 from public.renewal_workflows where certificate_id = target_certificate and status not in ('completed','failed')) then raise exception 'an active renewal already exists'; end if;
  insert into public.renewal_workflows (organization_id, certificate_id, status, owner_user_id, started_at, due_date)
  values (target_org, target_certificate, 'renewal_required', auth.uid(), now(), coalesce(target_due_date, now() + interval '14 days')) returning id into workflow_id;
  for deployment in select * from public.certificate_deployments where certificate_id = target_certificate loop
    insert into public.renewal_tasks (organization_id, workflow_id, deployment_id, title, task_type, owner_user_id, status, method, instructions, due_date, vendor, vendor_contact)
    values (target_org, workflow_id, deployment.id, 'Deploy to ' || deployment.name, case when deployment.deployment_method = 'vendor_assisted' then 'vendor_handoff' else 'deployment' end, auth.uid(), 'pending', deployment.deployment_method, 'Follow the associated deployment runbook.', coalesce(target_due_date, now() + interval '14 days'), deployment.vendor, deployment.vendor_contact)
    returning id into deployment_task;
    insert into public.renewal_tasks (organization_id, workflow_id, deployment_id, title, task_type, owner_user_id, status, method, instructions, dependency_task_ids, due_date)
    values (target_org, workflow_id, deployment.id, 'Validate ' || deployment.name, 'validation', auth.uid(), 'pending', (case when deployment.validation_method ilike 'automatic%' then 'automated' else 'manual' end)::public.deployment_method, 'Confirm the expected certificate, hostname, expiration, and chain.', array[deployment_task], coalesce(target_due_date, now() + interval '14 days'));
  end loop;
  insert into public.audit_events (organization_id, actor_user_id, action, entity_type, entity_id, metadata)
  values (target_org, auth.uid(), 'renewal.started', 'renewal_workflow', workflow_id, jsonb_build_object('certificate_id', target_certificate));
  return workflow_id;
end $$;
grant execute on function public.start_renewal(uuid, timestamptz) to authenticated;
