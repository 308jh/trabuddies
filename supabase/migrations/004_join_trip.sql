-- 004: join a trip with a code (typed, shared as a link, or scanned from a QR code)

-- an 8-character code from letters and digits that cannot be mixed up (no 0/O, 1/I)
create or replace function public.make_join_code()
returns text language plpgsql set search_path = public
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- 32 symbols
  hex text;
  code text;
begin
  loop
    hex := replace(gen_random_uuid()::text, '-', '');
    code := '';
    for i in 1..8 loop
      code := code || substr(alphabet, 1 + (('x' || substr(hex, i * 2 - 1, 2))::bit(8)::int % 32), 1);
    end loop;
    exit when not exists (select 1 from trips where join_code = code);
  end loop;
  return code;
end;
$$;

alter table trips add column if not exists join_code text;
update trips set join_code = make_join_code() where join_code is null;
alter table trips alter column join_code set not null;
alter table trips add constraint trips_join_code_key unique (join_code);

create or replace function public.set_join_code()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.join_code is null then new.join_code := make_join_code(); end if;
  return new;
end;
$$;
drop trigger if exists on_trip_join_code on trips;
create trigger on_trip_join_code before insert on trips
for each row execute function set_join_code();

-- remembers wrong guesses so nobody can try thousands of codes
create table if not exists join_failures (
  user_id uuid not null,
  at timestamptz not null default now()
);
alter table join_failures enable row level security; -- no policies: only the functions below touch it

create or replace function public.clean_code(c text)
returns text language sql immutable
as $$ select upper(regexp_replace(coalesce(c, ''), '[^A-Za-z0-9]', '', 'g')) $$;

-- what is behind this code? (name + free guest seats), so the joiner can confirm
create or replace function public.preview_trip_by_code(code text)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  t trips;
  guests jsonb;
begin
  if uid is null then raise exception 'Please sign in first'; end if;
  delete from join_failures where at < now() - interval '1 day';
  if (select count(*) from join_failures where user_id = uid and at > now() - interval '10 minutes') >= 10 then
    return jsonb_build_object('found', false, 'reason', 'too_many');
  end if;

  select * into t from trips where join_code = clean_code(code);
  if not found then
    insert into join_failures (user_id) values (uid);
    return jsonb_build_object('found', false, 'reason', 'not_found');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'display_name', display_name) order by id), '[]'::jsonb)
    into guests from trip_members where trip_id = t.id and user_id is null;

  return jsonb_build_object(
    'found', true,
    'trip_id', t.id,
    'name', t.name,
    'members', (select count(*) from trip_members where trip_id = t.id),
    'already_member', exists (select 1 from trip_members where trip_id = t.id and user_id = uid),
    'guests', guests
  );
end;
$$;

-- join the trip. claim = a guest seat that is really you (keeps your name and receipts)
create or replace function public.join_trip_by_code(code text, claim bigint default null)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  t trips;
  nm text;
  taken int;
begin
  if uid is null then raise exception 'Please sign in first'; end if;
  if (select count(*) from join_failures where user_id = uid and at > now() - interval '10 minutes') >= 10 then
    return jsonb_build_object('ok', false, 'reason', 'too_many');
  end if;

  select * into t from trips where join_code = clean_code(code);
  if not found then
    insert into join_failures (user_id) values (uid);
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  if exists (select 1 from trip_members where trip_id = t.id and user_id = uid) then
    return jsonb_build_object('ok', true, 'trip_id', t.id, 'name', t.name, 'already', true);
  end if;

  if claim is not null then
    update trip_members set user_id = uid
     where id = claim and trip_id = t.id and user_id is null;
    if not found then raise exception 'That seat is not available any more'; end if;
  else
    nm := coalesce((select display_name from profiles where id = uid), 'Friend');
    select count(*) into taken from trip_members where trip_id = t.id and lower(display_name) = lower(nm);
    if taken > 0 then nm := nm || ' ' || (taken + 1); end if;
    insert into trip_members (trip_id, user_id, display_name) values (t.id, uid, nm);
  end if;

  return jsonb_build_object('ok', true, 'trip_id', t.id, 'name', t.name, 'already', false);
end;
$$;

-- the creator can replace the code (the old code and old QR stop working)
create or replace function public.regenerate_join_code(t bigint)
returns text language plpgsql security definer set search_path = public
as $$
declare new_code text;
begin
  if not exists (select 1 from trips where id = t and created_by = auth.uid()) then
    raise exception 'Only the trip creator can change the code';
  end if;
  new_code := make_join_code();
  update trips set join_code = new_code where id = t;
  return new_code;
end;
$$;

revoke all on function public.make_join_code() from public, anon, authenticated;
revoke all on function public.preview_trip_by_code(text) from public, anon;
revoke all on function public.join_trip_by_code(text, bigint) from public, anon;
revoke all on function public.regenerate_join_code(bigint) from public, anon;
grant execute on function public.preview_trip_by_code(text) to authenticated;
grant execute on function public.join_trip_by_code(text, bigint) to authenticated;
grant execute on function public.regenerate_join_code(bigint) to authenticated;
