-- Daily in-app expiry alerts, run by pg_cron inside the database.
-- Replaces the expiry-digest Edge Function: no email vendor, no keys, no HTTP.
create extension if not exists pg_cron;

create or replace function public.create_expiry_alerts()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  digest_key text := 'digest:' || to_char(now() at time zone 'utc', 'YYYY-MM-DD');
  org record;
  total integer;
  expired integer;
  body text;
  created integer := 0;
begin
  for org in select id, name, expiration_warning_days from organizations loop
    continue when exists (
      select 1 from notifications where organization_id = org.id and trigger_key = digest_key
    );

    select count(*), count(*) filter (where expires_at < now()),
           string_agg(
             common_name || ': ' ||
             case when expires_at < now()
                  then 'expired ' || ceil(extract(epoch from now() - expires_at) / 86400)::int || ' day(s) ago'
                  else 'expires in ' || ceil(extract(epoch from expires_at - now()) / 86400)::int || ' day(s)'
             end,
             E'\n' order by expires_at)
      into total, expired, body
      from certificates
     where organization_id = org.id
       and expires_at <= now() + make_interval(days => org.expiration_warning_days);

    continue when total = 0;

    insert into notifications (organization_id, user_id, title, message, severity, trigger_key)
    values (
      org.id, null,
      case when expired > 0 then expired || ' expired, ' || (total - expired) || ' expiring soon'
           else total || ' certificate(s) expiring soon' end,
      body,
      case when expired > 0 then 'critical' else 'warning' end,
      digest_key
    );
    created := created + 1;
  end loop;
  return created;
end;
$$;

revoke execute on function public.create_expiry_alerts() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'daily-expiry-alerts';
select cron.schedule('daily-expiry-alerts', '0 15 * * *', 'select public.create_expiry_alerts()');
