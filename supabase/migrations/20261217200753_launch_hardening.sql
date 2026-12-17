-- Launch hardening: close the renewal-completion bypass, enforce task order,
-- record renewed certificate details, tighten audit authorship and function grants.
-- Backward compatible with clients that call complete_renewal(target_workflow) alone.

-- 1. Definer helpers are for signed-in users only.
revoke execute on function public.current_org_role(uuid) from anon;
revoke execute on function public.has_org_permission(uuid, public.organization_role[]) from anon;
revoke execute on function public.bootstrap_organization(text) from anon;

-- 2. One active renewal per certificate (start_renewal's check is not race-safe on its own).
create unique index if not exists renewal_workflows_one_active_idx
  on public.renewal_workflows (certificate_id)
  where status not in ('completed', 'failed');

-- 3. A workflow can only become 'completed' through complete_renewal().
create or replace function public.guard_workflow_completion() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.status = 'completed'
     and (tg_op = 'INSERT' or old.status is distinct from 'completed')
     and coalesce(current_setting('atlas.completing_renewal', true), '') <> 'on' then
    raise exception 'renewals can only be completed through complete_renewal()';
  end if;
  return new;
end $$;
drop trigger if exists guard_workflow_completion on public.renewal_workflows;
create trigger guard_workflow_completion before insert or update of status on public.renewal_workflows
  for each row execute function public.guard_workflow_completion();

-- 4. Tasks complete in order, and a completed validation task must have passed.
create or replace function public.guard_task_completion() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    if exists (
      select 1 from public.renewal_tasks dep
      where dep.id = any(new.dependency_task_ids) and dep.status <> 'completed'
    ) then
      raise exception 'complete the tasks this one depends on first';
    end if;
    if new.task_type = 'validation' and new.validation_result is distinct from 'passed' then
      raise exception 'a validation task can only be completed with a passed result';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_task_completion on public.renewal_tasks;
create trigger guard_task_completion before update of status on public.renewal_tasks
  for each row execute function public.guard_task_completion();

-- 5. Audit rows must name the signed-in actor.
drop policy if exists "operators append audit" on public.audit_events;
create policy "operators append audit" on public.audit_events for insert
  with check (
    public.has_org_permission(organization_id, array['owner','admin','operator']::public.organization_role[])
    and actor_user_id = auth.uid()
  );

-- 6. Organization-wide notifications (user_id null) can be marked read by members.
drop policy if exists "users update own notifications" on public.notifications;
create policy "users update own notifications" on public.notifications for update
  using (public.current_org_role(organization_id) is not null and (user_id is null or user_id = auth.uid()))
  with check (public.current_org_role(organization_id) is not null and (user_id is null or user_id = auth.uid()));

-- 7. complete_renewal records the renewed certificate when details are supplied.
--    Security definer so an Operator can close a renewal they are allowed to run;
--    permission is checked explicitly below.
drop function if exists public.complete_renewal(uuid);
create or replace function public.complete_renewal(
  target_workflow uuid,
  new_expires_at timestamptz default null,
  new_serial_number text default null,
  new_fingerprint text default null
) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare target_org uuid; target_certificate uuid; incomplete_count integer;
begin
  select organization_id, certificate_id into target_org, target_certificate
  from public.renewal_workflows where id = target_workflow for update;
  if target_org is null
     or not public.has_org_permission(target_org, array['owner','admin','operator']::public.organization_role[]) then
    raise exception 'not authorized';
  end if;
  select count(*) into incomplete_count from public.renewal_tasks
  where workflow_id = target_workflow
    and (status <> 'completed' or (task_type = 'validation' and validation_result is distinct from 'passed'));
  if incomplete_count > 0 or not exists (select 1 from public.renewal_tasks where workflow_id = target_workflow) then
    return false;
  end if;
  if new_expires_at is not null and new_expires_at <= now() then
    raise exception 'the renewed certificate must expire in the future';
  end if;

  perform set_config('atlas.completing_renewal', 'on', true);
  update public.renewal_workflows set status = 'completed', completed_at = now() where id = target_workflow;
  perform set_config('atlas.completing_renewal', 'off', true);

  if new_expires_at is not null then
    update public.certificates
    set expires_at = new_expires_at,
        not_before = now(),
        serial_number = coalesce(nullif(btrim(new_serial_number), ''), serial_number),
        fingerprint = coalesce(nullif(btrim(new_fingerprint), ''), fingerprint),
        status_override = null
    where id = target_certificate and organization_id = target_org;
  end if;

  insert into public.audit_events (organization_id, actor_user_id, action, entity_type, entity_id, metadata)
  values (target_org, auth.uid(), 'renewal.completed', 'renewal_workflow', target_workflow,
          jsonb_build_object('certificate_id', target_certificate, 'new_expires_at', new_expires_at));
  return true;
end $$;
revoke all on function public.complete_renewal(uuid, timestamptz, text, text) from public, anon;
grant execute on function public.complete_renewal(uuid, timestamptz, text, text) to authenticated;
