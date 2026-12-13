-- Run in a disposable local Supabase database after the migration.
begin;
insert into auth.users(id) values ('f1000000-0000-4000-8000-000000000001'),
 ('f1000000-0000-4000-8000-000000000002'), ('f1000000-0000-4000-8000-000000000003');
insert into public.saves(user_id,data) values ('f1000000-0000-4000-8000-000000000001',
 jsonb_build_object('profile',jsonb_build_object('name','Игрок А'), 'journal','private fixture', 'xp',1500,
 'days', jsonb_build_object(game_friends.today()::text,jsonb_build_object('acts',2),
                           (game_friends.today()-6)::text,jsonb_build_object('acts',1),
                           (game_friends.today()-7)::text,jsonb_build_object('acts',9))));
set local role authenticated;
select set_config('request.jwt.claim.sub','f1000000-0000-4000-8000-000000000001',true);
do $$
declare token uuid := public.friends_invite_link();
begin
  assert public.friends_invite_link() = token;
  assert jsonb_array_length(public.friends_dashboard()->'friends') = 0;
  assert not has_schema_privilege('authenticated','game_friends','usage');
  assert not exists (select from pg_tables where schemaname = 'game_friends' and not rowsecurity);
  assert not has_function_privilege('anon','public.friends_dashboard(uuid)','execute');
  perform set_config('test.invite',token::text,true);
end $$;

select set_config('request.jwt.claim.sub','f1000000-0000-4000-8000-000000000002',true);
do $$
declare token uuid := current_setting('test.invite')::uuid; dash jsonb; pair_key uuid; challenge_key uuid;
begin
  assert public.friends_dashboard(token)->>'inviter' = 'Игрок А';
  perform public.friends_accept_invite(token);
  perform public.friends_accept_invite(token);
  dash := public.friends_dashboard();
  assert jsonb_array_length(dash->'friends') = 1;
  assert dash #>> '{friends,0,active_days}' = '2';
  assert (dash #> '{friends,0}') - array['name','id','active_days','challenges'] = '{}'::jsonb;
  pair_key := (dash #>> '{friends,0,id}')::uuid;
  perform public.friends_propose(pair_key,'Читать 10 минут');
  perform public.friends_propose(pair_key,'Читать 10 минут');
  dash := public.friends_dashboard();
  assert jsonb_array_length(dash #> '{friends,0,challenges}') = 1;
  challenge_key := (dash #>> '{friends,0,challenges,0,id}')::uuid;
  assert dash #> '{friends,0,challenges,0,peer_days}' = '[]'::jsonb;
  begin perform public.friends_propose(pair_key,'Другое условие'); assert false, 'goal changed';
  exception when raise_exception then assert sqlerrm = 'challenge_exists'; end;
  begin perform public.friends_respond(challenge_key,true); assert false, 'creator accepted own challenge';
  exception when raise_exception then assert sqlerrm = 'other_player_required'; end;
  begin perform public.friends_check_in(challenge_key); assert false, 'mark before acceptance';
  exception when raise_exception then assert sqlerrm = 'challenge_closed'; end;
  perform set_config('test.pair',pair_key::text,true);
  perform set_config('test.challenge',challenge_key::text,true);
end $$;

select set_config('request.jwt.claim.sub','f1000000-0000-4000-8000-000000000003',true);
do $$
begin
  assert jsonb_array_length(public.friends_dashboard()->'friends') = 0;
  begin perform public.friends_accept_invite(current_setting('test.invite')::uuid); assert false, 'used invite';
  exception when raise_exception then assert sqlerrm = 'invite_unavailable'; end;
  begin perform public.friends_respond(current_setting('test.challenge')::uuid,true); assert false, 'non-participant';
  exception when raise_exception then assert sqlerrm = 'unavailable'; end;
  perform public.friends_remove(current_setting('test.pair')::uuid);
end $$;

select set_config('request.jwt.claim.sub','f1000000-0000-4000-8000-000000000001',true);
do $$
declare c uuid := current_setting('test.challenge')::uuid; dash jsonb;
begin
  perform public.friends_respond(c,true);
  perform public.friends_respond(c,true);
  for n in 1..7 loop perform public.friends_check_in(c); end loop;
  dash := public.friends_dashboard();
  assert jsonb_array_length(dash #> '{friends,0,challenges,0,my_days}') = 1;
  assert jsonb_array_length(dash #> '{friends,0,challenges,0,peer_days}') = 0;
  assert (dash #>> '{friends,0,challenges,0,start}') = (dash->>'today');
end $$;

-- Move this fixture to day 7. A previous day's mark and today's mark count separately.
reset role;
update game_friends.challenges set starts = game_friends.today()-6 where id = current_setting('test.challenge')::uuid;
update game_friends.marks set day = game_friends.today()-6 where challenge_id = current_setting('test.challenge')::uuid;
set local role authenticated;
select public.friends_check_in(current_setting('test.challenge')::uuid);
select set_config('request.jwt.claim.sub','f1000000-0000-4000-8000-000000000002',true);
select public.friends_check_in(current_setting('test.challenge')::uuid);
do $$ begin
  assert jsonb_array_length(public.friends_dashboard() #> '{friends,0,challenges,0,peer_days}') = 2;
  assert jsonb_array_length(public.friends_dashboard() #> '{friends,0,challenges,0,my_days}') = 1;
  assert public.friends_dashboard() #>> '{friends,0,active_days}' = '2', 'shared mark and personal task count as one active day';
end $$;

reset role;
update game_friends.challenges set starts = game_friends.today()-7 where id = current_setting('test.challenge')::uuid;
set local role authenticated;
do $$
declare p uuid := current_setting('test.pair')::uuid; dash jsonb;
begin
  begin perform public.friends_check_in(current_setting('test.challenge')::uuid); assert false, 'mark on day 8';
  exception when raise_exception then assert sqlerrm = 'challenge_closed'; end;
  perform public.friends_propose(p,'Гулять 15 минут');
  dash := public.friends_dashboard();
  assert jsonb_array_length(dash #> '{friends,0,challenges}') = 2;
  perform public.friends_respond((select (c->>'id')::uuid from jsonb_array_elements(dash #> '{friends,0,challenges}') c where c->>'start' is null),false);
  assert jsonb_array_length(public.friends_dashboard() #> '{friends,0,challenges}') = 1;
  perform public.friends_remove(p);
  assert jsonb_array_length(public.friends_dashboard()->'friends') = 0;
  begin perform public.friends_accept_invite(current_setting('test.invite')::uuid); assert false, 'removed pair restored';
  exception when raise_exception then assert sqlerrm = 'invite_unavailable'; end;
end $$;
reset role;
update game_friends.invites set claimed_by = null, expires_at = now() - interval '1 minute'
  where token = current_setting('test.invite')::uuid;
set local role authenticated;
do $$ begin
  assert public.friends_dashboard(current_setting('test.invite')::uuid)->>'inviter' is null;
  begin perform public.friends_accept_invite(current_setting('test.invite')::uuid); assert false, 'expired invite';
  exception when raise_exception then assert sqlerrm = 'invite_unavailable'; end;
end $$;
select set_config('request.jwt.claim.sub','f1000000-0000-4000-8000-000000000001',true);
do $$ begin
  assert public.friends_invite_link() <> current_setting('test.invite')::uuid;
  assert public.friends_dashboard()->'friends' = '[]'::jsonb;
end $$;
reset role;
rollback;
