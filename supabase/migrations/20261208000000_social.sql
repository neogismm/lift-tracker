-- Lift Tracker: profiles and friends. Human/agent docs: docs/database.md ("Friends").
--
-- A user who wants to use friends creates a profile (unique username, display name). Profiles marked
-- `discoverable` are listed in Discover; anyone can find any profile by its exact username. A friend
-- request becomes a mutual friendship when the other person accepts it. Friends can read each other's
-- finished workouts (without notes) and custom exercises — never settings, routines, bodyweight,
-- exercise notes/goals, or unfinished workouts.
--
-- The tables are not exposed to API roles at all (RLS on, no policies, no grants). Clients go through
-- the security-definer functions below, which check auth.uid() and the friendship themselves. The
-- document tables keep their "owner only" policies: friend reads never touch the sync API.

-- ---------- Tables ----------

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  username text not null,
  display_name text not null default '',
  avatar_url text,
  discoverable boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_username_format check (username ~ '^[a-z0-9_]{3,20}$'),
  constraint profiles_display_name_length check (char_length(display_name) <= 50)
);
create unique index profiles_username_key on public.profiles (username);
comment on table public.profiles is 'Public profile for friends: one per user who opted in. Written only through save_my_profile().';
comment on column public.profiles.username is 'Unique handle: 3-20 of a-z, 0-9, _ (stored lowercase).';
comment on column public.profiles.display_name is 'Name shown to others (max 50 chars). May be empty; clients fall back to the username.';
comment on column public.profiles.avatar_url is 'Copied from the Google account (auth metadata) on save; never client-supplied.';
comment on column public.profiles.discoverable is 'Listed in Discover/search. False = findable only by exact username.';

create table public.friendships (
  requester uuid not null references auth.users (id) on delete cascade,
  addressee uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  primary key (requester, addressee),
  check (requester <> addressee)
);
-- One row per pair, whichever direction it was sent in.
create unique index friendships_pair_key on public.friendships (least(requester, addressee), greatest(requester, addressee));
create index friendships_addressee_idx on public.friendships (addressee);
comment on table public.friendships is 'Friend requests (pending) and mutual friendships (accepted). A declined/cancelled request or an unfriend deletes the row.';
comment on column public.friendships.accepted_at is 'When the addressee accepted (null while pending).';

-- Friends' feeds sort workouts by the document's startedAt (ms epoch).
create index workouts_user_started_idx on public.workouts (user_id, ((data ->> 'startedAt')::bigint) desc) where not deleted;

alter table public.profiles enable row level security;
alter table public.friendships enable row level security;
revoke all on table public.profiles, public.friendships from anon, authenticated;

-- ---------- Internal helpers (not callable through the API) ----------

create function public.social_uid() returns uuid
language plpgsql stable set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  return uid;
end
$$;

create function public.social_require_profile(uid uuid) returns void
language plpgsql stable set search_path = ''
as $$
begin
  if not exists (select 1 from public.profiles p where p.user_id = uid) then
    raise exception 'profile_required' using errcode = '22023', hint = 'Create a profile first.';
  end if;
end
$$;

create function public.are_friends(a uuid, b uuid) returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and ((f.requester = a and f.addressee = b) or (f.requester = b and f.addressee = a))
  )
$$;

-- 'friends' | 'outgoing' (I asked) | 'incoming' (they asked) | 'none', as seen by `me`.
create function public.social_relation(me uuid, other uuid) returns text
language sql stable set search_path = ''
as $$
  select coalesce((
    select case
      when f.status = 'accepted' then 'friends'
      when f.requester = me then 'outgoing'
      else 'incoming'
    end
    from public.friendships f
    where (f.requester = me and f.addressee = other) or (f.requester = other and f.addressee = me)
  ), 'none')
$$;

-- A workout document as friends see it: no workout or exercise notes.
create function public.social_public_workout(doc jsonb) returns jsonb
language sql immutable set search_path = ''
as $$
  select case
    when jsonb_typeof(doc -> 'exercises') = 'array' then
      jsonb_set(doc - 'notes', '{exercises}', coalesce((
        select jsonb_agg(e.value - 'notes' order by e.ord)
        from jsonb_array_elements(doc -> 'exercises') with ordinality as e(value, ord)
      ), '[]'::jsonb))
    else doc - 'notes'
  end
$$;

revoke all on function public.social_uid(), public.social_require_profile(uuid), public.are_friends(uuid, uuid),
  public.social_relation(uuid, uuid), public.social_public_workout(jsonb) from public, anon, authenticated;

-- ---------- API (signed-in users) ----------

create function public.get_my_profile()
returns table (user_id uuid, username text, display_name text, avatar_url text, discoverable boolean)
language plpgsql stable security definer set search_path = ''
as $$
declare
  uid uuid := public.social_uid();
begin
  return query
    select p.user_id, p.username, p.display_name, p.avatar_url, p.discoverable
    from public.profiles p where p.user_id = uid;
end
$$;

-- Creates or updates the caller's profile. Raises 23505 'username_taken' or 22023 'username_invalid'.
create function public.save_my_profile(p_username text, p_display_name text, p_discoverable boolean)
returns table (user_id uuid, username text, display_name text, avatar_url text, discoverable boolean)
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := public.social_uid();
  handle text := lower(btrim(coalesce(p_username, '')));
  name text := left(btrim(coalesce(p_display_name, '')), 50);
  avatar text;
begin
  if handle !~ '^[a-z0-9_]{3,20}$' then
    raise exception 'username_invalid' using errcode = '22023', hint = 'Use 3-20 letters, numbers or _.';
  end if;
  if exists (select 1 from public.profiles p where p.username = handle and p.user_id <> uid) then
    raise exception 'username_taken' using errcode = '23505';
  end if;
  select case
           when u.raw_user_meta_data ->> 'avatar_url' ~ '^https://' then u.raw_user_meta_data ->> 'avatar_url'
           when u.raw_user_meta_data ->> 'picture' ~ '^https://' then u.raw_user_meta_data ->> 'picture'
         end
    into avatar from auth.users u where u.id = uid;

  begin
    insert into public.profiles as p (user_id, username, display_name, avatar_url, discoverable)
    values (uid, handle, name, avatar, coalesce(p_discoverable, true))
    on conflict on constraint profiles_pkey do update
      set username = excluded.username,
          display_name = excluded.display_name,
          avatar_url = excluded.avatar_url,
          discoverable = excluded.discoverable,
          updated_at = now();
  exception when unique_violation then
    raise exception 'username_taken' using errcode = '23505';
  end;

  return query
    select p.user_id, p.username, p.display_name, p.avatar_url, p.discoverable
    from public.profiles p where p.user_id = uid;
end
$$;

-- Profiles the caller can see, excluding themselves. Empty query: discoverable profiles, newest
-- first (the "who's here" list). Otherwise: discoverable profiles whose username starts with or name
-- contains the query, any profile whose username is exactly the query, and anyone the caller is
-- already connected to. Requires the caller to have a profile.
create function public.search_profiles(p_query text default '', p_limit int default 30)
returns table (user_id uuid, username text, display_name text, avatar_url text, relation text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  uid uuid := public.social_uid();
  q text := lower(btrim(coalesce(p_query, '')));
  pattern text;
begin
  perform public.social_require_profile(uid);
  q := ltrim(q, '@');
  pattern := replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_');
  return query
    select p.user_id, p.username, p.display_name, p.avatar_url, public.social_relation(uid, p.user_id)
    from public.profiles p
    where p.user_id <> uid
      and (
        (q = '' and p.discoverable)
        or (q <> '' and (
          p.username = q
          or ((p.discoverable or public.social_relation(uid, p.user_id) <> 'none')
              and (p.username like pattern || '%' or lower(p.display_name) like '%' || pattern || '%'))
        ))
      )
    order by (p.username = q) desc, p.created_at desc
    limit least(greatest(coalesce(p_limit, 30), 1), 100);
end
$$;

-- Everyone the caller is connected to: friends and pending requests either way.
create function public.list_connections()
returns table (user_id uuid, username text, display_name text, avatar_url text, relation text, since timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
declare
  uid uuid := public.social_uid();
begin
  return query
    select p.user_id, p.username, p.display_name, p.avatar_url,
           case when f.status = 'accepted' then 'friends' when f.requester = uid then 'outgoing' else 'incoming' end,
           coalesce(f.accepted_at, f.created_at)
    from public.friendships f
    join public.profiles p on p.user_id = case when f.requester = uid then f.addressee else f.requester end
    where f.requester = uid or f.addressee = uid
    order by coalesce(f.accepted_at, f.created_at) desc;
end
$$;

-- Sends a request (or accepts theirs, if they already asked). Returns the new relation.
create function public.send_friend_request(p_user uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := public.social_uid();
  rel text;
begin
  perform public.social_require_profile(uid);
  if p_user is null or p_user = uid or not exists (select 1 from public.profiles p where p.user_id = p_user) then
    raise exception 'not_found' using errcode = '22023';
  end if;
  rel := public.social_relation(uid, p_user);
  if rel = 'incoming' then
    update public.friendships set status = 'accepted', accepted_at = now()
    where requester = p_user and addressee = uid;
    return 'friends';
  end if;
  if rel <> 'none' then
    return rel;
  end if;
  if (select count(*) from public.friendships f where f.requester = uid and f.status = 'pending') >= 50 then
    raise exception 'too_many_requests' using errcode = '22023', hint = 'Wait for some requests to be answered.';
  end if;
  insert into public.friendships (requester, addressee) values (uid, p_user)
  on conflict do nothing;
  return public.social_relation(uid, p_user);
end
$$;

-- Accepts (true) or declines (false) a request the caller received. Returns the new relation.
create function public.respond_friend_request(p_user uuid, p_accept boolean)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := public.social_uid();
begin
  if p_accept then
    update public.friendships set status = 'accepted', accepted_at = now()
    where requester = p_user and addressee = uid and status = 'pending';
  else
    delete from public.friendships where requester = p_user and addressee = uid and status = 'pending';
  end if;
  return public.social_relation(uid, p_user);
end
$$;

-- Unfriend, cancel an outgoing request, or decline an incoming one.
create function public.remove_connection(p_user uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := public.social_uid();
begin
  delete from public.friendships
  where (requester = uid and addressee = p_user) or (requester = p_user and addressee = uid);
end
$$;

-- A profile the caller may see (connected, discoverable, or self), with the relation. Empty otherwise.
create function public.get_profile(p_user uuid)
returns table (user_id uuid, username text, display_name text, avatar_url text, relation text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  uid uuid := public.social_uid();
begin
  return query
    select p.user_id, p.username, p.display_name, p.avatar_url,
           case when p.user_id = uid then 'self' else public.social_relation(uid, p.user_id) end
    from public.profiles p
    where p.user_id = p_user
      and (p.user_id = uid or p.discoverable or public.social_relation(uid, p.user_id) <> 'none');
end
$$;

-- A friend's finished workouts (newest first, notes removed). Raises 42501 'not_friends' otherwise.
create function public.friend_workouts(p_user uuid, p_limit int default 1000)
returns table (id text, data jsonb)
language plpgsql stable security definer set search_path = ''
as $$
declare
  uid uuid := public.social_uid();
begin
  if not public.are_friends(uid, p_user) then
    raise exception 'not_friends' using errcode = '42501';
  end if;
  return query
    select w.id, public.social_public_workout(w.data)
    from public.workouts w
    where w.user_id = p_user and not w.deleted and (w.data ->> 'endedAt') is not null
    order by (w.data ->> 'startedAt')::bigint desc
    limit least(greatest(coalesce(p_limit, 1000), 1), 5000);
end
$$;

-- Custom exercises of one friend (p_user) or of every friend (null), so their workouts show names.
create function public.friend_exercises(p_user uuid default null)
returns table (user_id uuid, id text, data jsonb)
language plpgsql stable security definer set search_path = ''
as $$
declare
  uid uuid := public.social_uid();
begin
  if p_user is not null and not public.are_friends(uid, p_user) then
    raise exception 'not_friends' using errcode = '42501';
  end if;
  return query
    select e.user_id, e.id, e.data
    from public.custom_exercises e
    where not e.deleted
      and (case when p_user is null then public.are_friends(uid, e.user_id) else e.user_id = p_user end);
end
$$;

-- Friends' finished workouts across all friends, newest first. Page with p_before = the last row's
-- started_at (ms epoch).
create function public.friend_feed(p_before bigint default null, p_limit int default 30)
returns table (user_id uuid, username text, display_name text, avatar_url text, id text, started_at bigint, data jsonb)
language plpgsql stable security definer set search_path = ''
as $$
declare
  uid uuid := public.social_uid();
begin
  return query
    with friends as (
      select case when f.requester = uid then f.addressee else f.requester end as friend_id
      from public.friendships f
      where f.status = 'accepted' and (f.requester = uid or f.addressee = uid)
    )
    select p.user_id, p.username, p.display_name, p.avatar_url, w.id,
           (w.data ->> 'startedAt')::bigint, public.social_public_workout(w.data)
    from friends fr
    join public.profiles p on p.user_id = fr.friend_id
    join public.workouts w on w.user_id = fr.friend_id
    where not w.deleted and (w.data ->> 'endedAt') is not null
      and (p_before is null or (w.data ->> 'startedAt')::bigint < p_before)
    order by (w.data ->> 'startedAt')::bigint desc, w.id
    limit least(greatest(coalesce(p_limit, 30), 1), 100);
end
$$;

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.get_my_profile()',
    'public.save_my_profile(text, text, boolean)',
    'public.search_profiles(text, int)',
    'public.list_connections()',
    'public.send_friend_request(uuid)',
    'public.respond_friend_request(uuid, boolean)',
    'public.remove_connection(uuid)',
    'public.get_profile(uuid)',
    'public.friend_workouts(uuid, int)',
    'public.friend_exercises(uuid)',
    'public.friend_feed(bigint, int)'
  ] loop
    execute format('revoke all on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated', fn);
  end loop;
end
$$;

comment on function public.save_my_profile(text, text, boolean) is 'Create/update the caller''s profile. Errors: 22023 username_invalid, 23505 username_taken.';
comment on function public.search_profiles(text, int) is 'Discover/search profiles visible to the caller, with relation (none|friends|outgoing|incoming). Needs a profile.';
comment on function public.friend_workouts(uuid, int) is 'A friend''s finished workouts, notes removed. 42501 not_friends otherwise.';
comment on function public.friend_feed(bigint, int) is 'All friends'' finished workouts, newest first; page with p_before = last started_at (ms).';
