-- Run once in Supabase, after the game's existing schema.sql.
begin;
create schema game_friends;
revoke all on schema game_friends from public, anon, authenticated;

create table game_friends.invites (
  sender uuid primary key references auth.users on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  claimed_by uuid references auth.users on delete cascade
);
create table game_friends.pairs (
  id uuid primary key default gen_random_uuid(),
  first_user uuid not null references auth.users on delete cascade,
  second_user uuid not null references auth.users on delete cascade,
  unique (first_user, second_user),
  check (first_user < second_user)
);
create index on game_friends.pairs(second_user);
create table game_friends.challenges (
  id uuid primary key default gen_random_uuid(),
  pair_id uuid not null references game_friends.pairs on delete cascade,
  creator uuid not null references auth.users on delete cascade,
  goal text not null check (length(btrim(goal)) between 1 and 100),
  created_at timestamptz not null default now(),
  starts date
);
create index on game_friends.challenges(pair_id, created_at desc);
create table game_friends.marks (
  challenge_id uuid not null references game_friends.challenges on delete cascade,
  player uuid not null references auth.users on delete cascade,
  day date not null,
  primary key (challenge_id, player, day)
);
create index on game_friends.marks(player, day);

alter table game_friends.invites enable row level security;
alter table game_friends.pairs enable row level security;
alter table game_friends.challenges enable row level security;
alter table game_friends.marks enable row level security;

create function game_friends.today() returns date
language sql stable set search_path = '' as $$
  select (statement_timestamp() at time zone 'Europe/Moscow')::date
$$;

create function public.friends_invite_link() returns uuid
language plpgsql security definer set search_path = '' as $$
declare link game_friends.invites;
begin
  insert into game_friends.invites(sender) values (auth.uid())
    on conflict (sender) do nothing;
  select * into strict link from game_friends.invites where sender = auth.uid() for update;
  if link.claimed_by is not null or link.expires_at <= now() then
    update game_friends.invites set token = gen_random_uuid(), expires_at = now() + interval '7 days', claimed_by = null
      where sender = auth.uid() returning * into link;
  end if;
  return link.token;
end $$;

create function public.friends_accept_invite(invite_token uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare link game_friends.invites;
begin
  select * into link from game_friends.invites where token = invite_token for update;
  if not found or link.sender = auth.uid() or auth.uid() is null then raise exception 'invite_unavailable'; end if;
  if link.claimed_by = auth.uid() and exists (
    select from game_friends.pairs where first_user = least(link.sender, auth.uid()) and second_user = greatest(link.sender, auth.uid())
  ) then return; end if;
  if link.expires_at <= now() or link.claimed_by is not null then raise exception 'invite_unavailable'; end if;
  insert into game_friends.pairs(first_user, second_user) values (least(link.sender, auth.uid()), greatest(link.sender, auth.uid()))
    on conflict (first_user, second_user) do nothing;
  update game_friends.invites set claimed_by = auth.uid() where token = invite_token;
end $$;

create function public.friends_remove(pair_key uuid) returns void
language sql security definer set search_path = '' as $$
  delete from game_friends.pairs where id = pair_key and auth.uid() in (first_user, second_user)
$$;

create function public.friends_propose(pair_key uuid, goal_text text) returns void
language plpgsql security definer set search_path = '' as $$
declare current_challenge game_friends.challenges;
begin
  perform 1 from game_friends.pairs where id = pair_key and auth.uid() in (first_user, second_user) for update;
  if not found then raise exception 'unavailable'; end if;
  select * into current_challenge from game_friends.challenges
    where pair_id = pair_key and (starts is null or starts + 7 > game_friends.today());
  if found then
    if current_challenge.creator = auth.uid() and current_challenge.goal = btrim(goal_text) then return; end if;
    raise exception 'challenge_exists';
  end if;
  insert into game_friends.challenges(pair_id, creator, goal) values (pair_key, auth.uid(), btrim(goal_text));
end $$;

create function public.friends_respond(challenge_key uuid, accept_goal boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare item game_friends.challenges;
begin
  select c.* into item from game_friends.challenges c join game_friends.pairs p on p.id = c.pair_id
    where c.id = challenge_key and auth.uid() in (p.first_user, p.second_user) for update of c;
  if not found then raise exception 'unavailable'; end if;
  if accept_goal then
    if item.creator = auth.uid() then raise exception 'other_player_required'; end if;
    if item.starts is null then update game_friends.challenges set starts = game_friends.today() where id = item.id; end if;
  elsif item.starts is null then
    delete from game_friends.challenges where id = item.id;
  else raise exception 'already_started';
  end if;
end $$;

create function public.friends_check_in(challenge_key uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare day_key date := game_friends.today();
begin
  perform 1 from game_friends.challenges c join game_friends.pairs p on p.id = c.pair_id
    where c.id = challenge_key and auth.uid() in (p.first_user, p.second_user)
      and day_key between c.starts and c.starts + 6 for key share of c;
  if not found then raise exception 'challenge_closed'; end if;
  insert into game_friends.marks values (challenge_key, auth.uid(), day_key) on conflict do nothing;
end $$;

-- Only the friend's chosen name, seven-day count and shared challenges leave the database.
create function public.friends_dashboard(invite_token uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  with peers as (
    select p.id, case when p.first_user = auth.uid() then p.second_user else p.first_user end peer
    from game_friends.pairs p where auth.uid() in (p.first_user, p.second_user)
  )
  select jsonb_build_object(
    'today', game_friends.today(),
    'inviter', (select coalesce(nullif(left(s.data #>> '{profile,name}', 40), ''), 'Игрок')
      from game_friends.invites i left join public.saves s on s.user_id = i.sender
      where i.token = invite_token and i.sender <> auth.uid() and i.expires_at > now()
        and (i.claimed_by is null or (i.claimed_by = auth.uid() and exists (select from peers where peer = i.sender)))),
    'friends', coalesce((select jsonb_agg(jsonb_build_object(
      'id', p.id, 'name', coalesce(nullif(left(s.data #>> '{profile,name}', 40), ''), 'Игрок'),
      'active_days', (select count(*) from generate_series(0,6) n
        where s.data #>> array['days',(game_friends.today()-n)::text,'acts'] ~ '^[0-9]*[1-9][0-9]*$'
           or exists (select from game_friends.marks m where m.player = p.peer and m.day = game_friends.today()-n)),
      'challenges', coalesce((select jsonb_agg(jsonb_build_object(
        'id', c.id, 'goal', c.goal, 'mine', c.creator = auth.uid(), 'start', c.starts,
        'my_days', array(select day from game_friends.marks where challenge_id = c.id and player = auth.uid() order by day),
        'peer_days', array(select day from game_friends.marks where challenge_id = c.id and player = p.peer order by day)
      ) order by c.created_at desc) from game_friends.challenges c where c.pair_id = p.id), '[]'::jsonb)
    ) order by s.data #>> '{profile,name}', p.id) from peers p left join public.saves s on s.user_id = p.peer), '[]'::jsonb)
  )
$$;

revoke all on function public.friends_invite_link(), public.friends_accept_invite(uuid), public.friends_remove(uuid),
  public.friends_propose(uuid,text), public.friends_respond(uuid,boolean), public.friends_check_in(uuid),
  public.friends_dashboard(uuid) from public, anon, authenticated;
grant execute on function public.friends_invite_link(), public.friends_accept_invite(uuid), public.friends_remove(uuid),
  public.friends_propose(uuid,text), public.friends_respond(uuid,boolean), public.friends_check_in(uuid),
  public.friends_dashboard(uuid) to authenticated;
commit;
