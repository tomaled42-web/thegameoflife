-- Requires the existing profiles, payments and auth.users. No enrollment of old purchases.
begin;
create schema if not exists life_billing;
revoke all on schema life_billing from public, anon, authenticated;

create table life_billing.orders (
  id uuid primary key default gen_random_uuid(),
  uid uuid not null references auth.users on delete cascade,
  plan text not null check (plan in ('month','year')),
  amount integer not null check (amount = case plan when 'month' then 349 else 1490 end),
  kind text not null check (kind in ('single','first','renew')),
  terms text, due timestamptz, email text, test boolean not null,
  created_at timestamptz not null default now(), revoked_at timestamptz,
  next_check timestamptz not null default now(),
  pay_id text unique, state text not null default 'open' check (state in ('open','paid','canceled','review')),
  check ((kind = 'renew') = (due is not null)),
  check ((kind = 'single') = (terms is null)),
  check (plan = 'month' or kind = 'single'),
  unique(uid, due)
);
create unique index billing_one_pending on life_billing.orders(uid) where state in ('open','review');
create index billing_pending on life_billing.orders(next_check) where state = 'open';
create table life_billing.contracts (
  uid uuid primary key references auth.users on delete cascade,
  consent uuid not null references life_billing.orders,
  method text, next_due timestamptz, anchor_day integer not null check (anchor_day between 1 and 31),
  state text not null check (state in ('active','off','failed','unbound')),
  check ((state = 'active') = (method is not null)),
  check ((state = 'active') = (next_due is not null))
);
create index billing_due_dates on life_billing.contracts(next_due) where state = 'active';
revoke all on all tables in schema life_billing from public, anon, authenticated;
alter table life_billing.orders enable row level security;
alter table life_billing.contracts enable row level security;

-- A 31 January start becomes 28/29 February, then 31 March. Bill in Moscow time.
create function life_billing.next_month(t timestamptz, anchor_day int) returns timestamptz
language sql stable set search_path = '' as $$
  with dt as (select t at time zone 'Europe/Moscow' as local_time),
       m as (select date_trunc('month', local_time) + interval '1 month' as first_day,
                    local_time::time as tod from dt)
  select (first_day::date + (least(anchor_day,extract(day from first_day + interval '1 month - 1 day')::int)-1)
          + tod) at time zone 'Europe/Moscow' from m;
$$;

-- The only browser RPC. No customer ID, payment ID or method token in either direction.
create function public.my_billing(p_cancel boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := auth.uid();
  c life_billing.contracts;
  o life_billing.orders;
begin
  if u is null then raise exception 'not_authenticated'; end if;
  if p_cancel then
    perform 1 from public.profiles where id=u for update;
    update life_billing.orders set revoked_at=now()
      where uid=u and revoked_at is null and kind<>'single'
        and (state in ('open','review') or id in (select consent from life_billing.contracts where uid=u));
    update life_billing.contracts set state='off', method=null, next_due=null where uid=u;
  end if;
  select * into c from life_billing.contracts where uid=u;
  select * into o from life_billing.orders where uid=u and state in ('open','review');
  return jsonb_build_object('state',coalesce(c.state,'off'),'next_due',c.next_due,
    'pending',o.state, 'can_cancel',coalesce(c.state='active',false)
       or coalesce(o.kind='first' and o.revoked_at is null,false));
end $$;

-- Pending payments are reconciled via GET, even if a notification was lost.
create function public.billing_due(p_test boolean) returns setof uuid
language sql security definer set search_path = '' as $$
  select uid from (
    select o.uid,o.next_check as at from life_billing.orders o
      where o.state='open' and o.test=p_test and o.next_check<=now()
    union all
    select c.uid,c.next_due from life_billing.contracts c join life_billing.orders a on a.id=c.consent
      where a.test=p_test and c.state='active' and c.next_due<=now()
      and not exists(select from life_billing.orders x where x.uid=c.uid and x.state in ('open','review'))
  ) queue order by at limit 20;
$$;

-- Lock the profile first in all mutations. One stable order UUID per period is also the
-- YooKassa idempotence key. The server, never the browser, selects price and method.
create function public.billing_reserve(p_uid uuid,p_plan text,p_auto boolean,p_terms text,p_test boolean,p_receipt boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  until_at timestamptz;
  c life_billing.contracts;
  o life_billing.orders;
  a life_billing.orders;
  worker boolean := p_plan is null;
  mail text;
  kind_wanted text := case when worker then 'renew' when p_auto then 'first' else 'single' end;
begin
  if not worker and (p_plan not in ('month','year') or
       (p_auto and (p_plan<>'month' or p_terms is distinct from 'monthly-349-v1'))) then
    raise exception 'invalid_plan';
  end if;
  select premium_until into until_at from public.profiles where id=p_uid for update;
  if not found then raise exception 'profile_missing'; end if;
  select * into c from life_billing.contracts where uid=p_uid;
  select * into o from life_billing.orders where uid=p_uid and state in ('open','review');
  if o.id is not null then
    if o.state='review' or p_test<>o.test then return jsonb_build_object('error','review'); end if;
    if not worker and (o.plan<>p_plan or o.kind<>kind_wanted or o.revoked_at is not null) then
      return jsonb_build_object('error','payment_pending');
    end if;
    if worker and o.next_check>now() then return null; end if;
    if o.pay_id is null and (o.created_at<=now()-interval '20 hours' or o.revoked_at is not null) then
      -- Unknown POST outcome: do not re-issue after the idempotence window or revocation.
      update life_billing.orders set state='review',email=null where id=o.id;
      return jsonb_build_object('error','review');
    end if;
  else
    if worker then
      if c.state is distinct from 'active' or c.next_due>now() then return null; end if;
      select * into a from life_billing.orders where id=c.consent;
      if a.test<>p_test then return null; end if;
      if a.revoked_at is not null or a.terms is distinct from 'monthly-349-v1'
         or until_at is distinct from c.next_due or c.next_due<now()-interval '1 day' then
        update life_billing.contracts set state='off',method=null,next_due=null where uid=p_uid;
        return null;
      end if;
    elsif until_at>now() or c.state='active' then
      return jsonb_build_object('error','already_active');
    end if;
    if p_receipt then
      select email into mail from auth.users where id=p_uid;
      if nullif(mail,'') is null then raise exception 'email_missing'; end if;
    end if;
    insert into life_billing.orders(uid,plan,amount,kind,terms,due,email,test)
      values(p_uid,coalesce(p_plan,'month'),case when p_plan='year' then 1490 else 349 end,kind_wanted,
       case when worker then a.terms when p_auto then p_terms end,
       case when worker then c.next_due end,mail,p_test) returning * into o;
  end if;
  if o.pay_id is null and (until_at>now() or (o.kind='renew' and
       (c.state is distinct from 'active' or c.next_due is distinct from o.due or until_at is distinct from o.due))) then
    update life_billing.orders set state='review',email=null where id=o.id;
    return jsonb_build_object('error','review');
  end if;
  update life_billing.orders set next_check=now()+interval '5 minutes' where id=o.id;
  return jsonb_build_object('id',o.id,'uid',o.uid,'plan',o.plan,'amount',o.amount,'kind',o.kind,
    'pay_id',o.pay_id,'email',o.email,'method',case when o.kind='renew' and o.pay_id is null then c.method end);
end $$;

-- Only verified provider responses reach this RPC. A payment and its access grant
-- commit together, including when a webhook arrives before the POST response.
create function public.billing_apply(p jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  pid text := p->>'id';
  u uuid := (p->>'uid')::uuid;
  oid uuid := (p->>'order_id')::uuid;
  o life_billing.orders;
  c life_billing.contracts;
  pay public.payments;
  start_at timestamptz;
  new_end timestamptz;
  anchor integer;
  token text := nullif(p->>'method','');
  enable_auto boolean;
begin
  if pid is null or u is null or p->>'currency' is distinct from 'RUB' then raise exception 'invalid_payment'; end if;
  select premium_until into start_at from public.profiles where id=u for update;
  if not found then return 'unknown'; end if;
  select * into pay from public.payments where id=pid for update;
  if oid is not null then
    select * into o from life_billing.orders where id=oid and uid=u;
    if not found then return 'unknown'; end if;
    if (o.pay_id is not null and o.pay_id<>pid) or (pay.id is not null and o.pay_id is null)
      or o.plan is distinct from p->>'plan' or o.amount is distinct from (p->>'amount')::numeric
      or o.test is distinct from (p->>'test')::boolean then raise exception 'order_mismatch'; end if;
    if pay.id is null then
      insert into public.payments(id,user_id,plan,amount,status) values(pid,u,o.plan,o.amount,'pending') returning * into pay;
      update life_billing.orders set pay_id=pid where id=oid;
    end if;
  else
    -- Legacy checkouts must already exist locally. Never infer consent from them.
    if pay.id is null then return 'unknown'; end if;
    if exists(select from life_billing.orders where pay_id=pid) or
       pay.amount<>(case when pay.plan='month' then 199 else 1490 end) then raise exception 'missing_order'; end if;
  end if;
  if pay.user_id<>u or pay.plan is distinct from p->>'plan' or pay.amount is distinct from (p->>'amount')::numeric
    then raise exception 'payment_mismatch'; end if;
  if pay.status in ('succeeded','canceled') then return pay.status; end if;
  if p->>'status'='canceled' then
    update public.payments set status='canceled' where id=pid;
    update life_billing.orders set state='canceled',email=null where id=oid;
    if o.kind='renew' then
      update life_billing.contracts set state='failed',method=null,next_due=null where uid=u and next_due=o.due;
    end if;
    return 'canceled';
  end if;
  if p->>'status' is distinct from 'succeeded' or p->'paid' is distinct from 'true'::jsonb then return 'pending'; end if;
  select * into c from life_billing.contracts where uid=u;
  update public.payments set status='succeeded', paid_at=now() where id=pid;
  update life_billing.orders set state='paid',email=null where id=oid;
  if start_at='infinity' or start_at>now()+interval '10 years' then
    update life_billing.contracts set state='off',method=null,next_due=null where uid=u;
    return 'succeeded';
  end if;
  -- A paid renewal follows the original calendar schedule, including short months.
  if o.kind='renew' and start_at=o.due then
    anchor := c.anchor_day;
  else
    start_at := greatest(start_at, now());
    anchor := extract(day from start_at at time zone 'Europe/Moscow')::int;
  end if;
  new_end := case when pay.plan='year' then start_at+interval '365 days'
                  when oid is null then start_at+interval '30 days'
                  else life_billing.next_month(start_at,anchor) end;
  update public.profiles set premium_until=new_end where id=u;
  if o.kind='first' and o.revoked_at is null then
    enable_auto := token is not null and p->'saved'='true'::jsonb and start_at<=now();
    insert into life_billing.contracts(uid,consent,method,next_due,anchor_day,state)
      values(u,oid,case when enable_auto then token end,case when enable_auto then new_end end,anchor,
             case when enable_auto then 'active' else 'unbound' end)
      on conflict(uid) do update set consent=excluded.consent,method=excluded.method,
        next_due=excluded.next_due,anchor_day=excluded.anchor_day,state=excluded.state;
  elsif o.kind='renew' and o.revoked_at is null and c.state='active' and c.next_due=o.due then
    update life_billing.contracts set next_due=new_end where uid=u;
  else
    update life_billing.contracts set state='off',method=null,next_due=null where uid=u;
  end if;
  return 'succeeded';
end $$;

revoke all on function public.my_billing(boolean) from public, anon, authenticated;
grant execute on function public.my_billing(boolean) to authenticated;
revoke all on function public.billing_due(boolean), public.billing_reserve(uuid,text,boolean,text,boolean,boolean),
  public.billing_apply(jsonb) from public,anon,authenticated;
grant execute on function public.billing_due(boolean), public.billing_reserve(uuid,text,boolean,text,boolean,boolean),
  public.billing_apply(jsonb) to service_role;
commit;
