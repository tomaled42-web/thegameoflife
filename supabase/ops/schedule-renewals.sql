-- Run after enabling pg_cron, pg_net and Vault. Keep the token inside Supabase.
-- Set life_project_ref to the current project's public 20-character reference before scheduling.
begin;
do $$
begin
  if not exists (select from vault.decrypted_secrets where name='life_renew_secret') then
    perform vault.create_secret(gen_random_uuid()::text || gen_random_uuid()::text,'life_renew_secret');
  end if;
end $$;
-- The URL is derived from the current Supabase project ref. Do not copy production secrets into a test project.
do $$
begin
  if not exists (select from vault.decrypted_secrets where name='life_renew_secret' and length(decrypted_secret)>=32)
     or not exists (select from vault.decrypted_secrets where name='life_project_ref' and decrypted_secret ~ '^[a-z]{20}$') then
    raise exception 'Missing renewal secret or project reference';
  end if;
end $$;

select cron.schedule('life-renew-monthly', '*/5 * * * *', $job$
  select net.http_post(
    url := 'https://' || ref.decrypted_secret || '.supabase.co/functions/v1/renew-subscriptions',
    headers := jsonb_build_object('Content-Type','application/json','x-renew-token',token.decrypted_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 75000
  )
  from vault.decrypted_secrets ref, vault.decrypted_secrets token
  where ref.name='life_project_ref' and ref.decrypted_secret ~ '^[a-z]{20}$'
    and token.name='life_renew_secret' and length(token.decrypted_secret)>=32
    and (exists(select from life_billing.contracts where state='active' and next_due<=now())
      or exists(select from life_billing.orders where state='open' and next_check<=now()));
$job$);

-- Only the server can check readiness or validate a scheduler request. Never return the secret.
create or replace function public.billing_worker_ok(p_token text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from cron.job where jobname='life-renew-monthly' and active)
    and exists (select from vault.decrypted_secrets where name='life_renew_secret'
        and length(decrypted_secret)>=32 and (p_token is null or decrypted_secret=p_token));
$$;
revoke all on function public.billing_worker_ok(text) from public,anon,authenticated;
grant execute on function public.billing_worker_ok(text) to service_role;
commit;
