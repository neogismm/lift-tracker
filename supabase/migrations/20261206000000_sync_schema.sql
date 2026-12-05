-- Lift Tracker: synced user data. Human/agent docs: docs/database.md.
--
-- Every user-data table has the same shape — one row per app document (the TypeScript types in
-- src/domain/types.ts), owned by one user, with soft deletes so other devices learn about deletions:
--
--   user_id     owner (auth.users.id)
--   id          document key: the item's id; exerciseId for exercise_meta; 'settings' for settings
--   data        the whole document as JSON (camelCase keys, weights in kg, times in ms since epoch)
--   updated_at  the document's own updatedAt (ms epoch, stamped by the client). Newer wins.
--   deleted     tombstone. Deleted rows keep their id with data = {}.
--   synced_at   server time of the last change. Clients pull rows changed since their cursor.
--
-- Clients write only through apply_ops() and read only through pull_changes() (both run as the
-- caller, so RLS applies). Access is invite-only: the signed-in email must be in allowed_users.

-- ---------- Invite list ----------

create table public.allowed_users (
  email text primary key check (email = lower(email)),
  note text,
  added_at timestamptz not null default now()
);
comment on table public.allowed_users is 'Invite list: Google accounts (lower-case email) allowed to use the app. Edit via SQL/Studio.';
alter table public.allowed_users enable row level security;
-- No policies: only the service role / SQL editor can read or change the invite list.

create function public.is_allowed() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.allowed_users a where a.email = lower(coalesce(auth.jwt() ->> 'email', ''))
  )
$$;
revoke all on function public.is_allowed() from public, anon;
grant execute on function public.is_allowed() to authenticated;

-- ---------- Document tables ----------

create function public.sync_row_guard() returns trigger
language plpgsql set search_path = ''
as $$
begin
  -- A write older than the stored row (e.g. a phone syncing yesterday's offline edit) is skipped,
  -- so the newest edit wins. apply_ops() reports skipped writes as "stale".
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    return null;
  end if;
  new.synced_at := clock_timestamp();
  return new;
end
$$;

create table public.settings (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null default 'settings' check (id = 'settings'),
  data jsonb not null default '{}'::jsonb,
  updated_at bigint not null default 0,
  deleted boolean not null default false,
  synced_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);
comment on table public.settings is 'One row per user: the Settings document (src/domain/types.ts).';

create table public.routines (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at bigint not null default 0,
  deleted boolean not null default false,
  synced_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);
comment on table public.routines is 'Routine documents (templates with days and exercises).';

create table public.workouts (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at bigint not null default 0,
  deleted boolean not null default false,
  synced_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);
comment on table public.workouts is 'Workout documents: logged sessions with exercises and sets (weights in kg).';

create table public.custom_exercises (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at bigint not null default 0,
  deleted boolean not null default false,
  synced_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);
comment on table public.custom_exercises is 'User-created Exercise documents (ids start with custom:).';

create table public.exercise_meta (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at bigint not null default 0,
  deleted boolean not null default false,
  synced_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);
comment on table public.exercise_meta is 'ExerciseMeta documents keyed by exerciseId: notes, weight step, goal.';

create table public.bodyweight (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at bigint not null default 0,
  deleted boolean not null default false,
  synced_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);
comment on table public.bodyweight is 'BodyweightEntry documents, one per calendar day (id bw-YYYY-MM-DD).';

do $$
declare
  t text;
begin
  foreach t in array array['settings', 'routines', 'workouts', 'custom_exercises', 'exercise_meta', 'bodyweight'] loop
    execute format('create index %I on public.%I (user_id, synced_at)', t || '_user_synced_idx', t);
    execute format('create trigger sync_row_guard before insert or update on public.%I for each row execute function public.sync_row_guard()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "owner, invited" on public.%I for all to authenticated '
      'using (user_id = (select auth.uid()) and (select public.is_allowed())) '
      'with check (user_id = (select auth.uid()) and (select public.is_allowed()))', t);
    execute format('alter publication supabase_realtime add table public.%I', t);
  end loop;
end
$$;

-- ---------- Sync API ----------

-- App collection name (the client's DocCollection) → table.
create function public.sync_table(collection text) returns text
language sql immutable set search_path = ''
as $$
  select case collection
    when 'meta' then 'settings'
    when 'routines' then 'routines'
    when 'workouts' then 'workouts'
    when 'exercises' then 'custom_exercises'
    when 'exerciseMeta' then 'exercise_meta'
    when 'bodyweight' then 'bodyweight'
  end
$$;

-- Applies a list of writes for the signed-in user in one transaction. Each op is one of
--   {"type":"set",    "collection":"workouts", "key":"w1", "data":{…full document, incl. updatedAt…}}
--   {"type":"delete", "collection":"workouts", "key":"w1", "at": 1733400000000}   (ms epoch)
--   {"type":"merge",  "collection":"meta",     "key":"settings", "data":{…fields…}}  (null deletes a field)
-- A set/delete older than the stored row is skipped (newest updatedAt wins). Merges always apply,
-- field by field. Returns {"stale":[{"collection","key"},…]} listing the skipped ops so the
-- client can re-pull those documents.
create function public.apply_ops(ops jsonb) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  op jsonb;
  tbl text;
  uid uuid := auth.uid();
  stale jsonb := '[]'::jsonb;
  n int;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if not public.is_allowed() then
    raise exception 'this account is not invited' using errcode = '42501';
  end if;
  if jsonb_typeof(ops) <> 'array' then
    raise exception 'ops must be a JSON array' using errcode = '22023';
  end if;

  for op in select value from jsonb_array_elements(ops) loop
    tbl := public.sync_table(op ->> 'collection');
    if tbl is null then
      raise exception 'unknown collection %', op ->> 'collection' using errcode = '22023';
    end if;
    if coalesce(op ->> 'key', '') = '' then
      raise exception 'op without key' using errcode = '22023';
    end if;

    case op ->> 'type'
      when 'set' then
        if jsonb_typeof(op -> 'data') <> 'object' then
          raise exception 'set op without data object' using errcode = '22023';
        end if;
        execute format(
          'insert into public.%I as t (user_id, id, data, updated_at, deleted) values ($1, $2, $3, $4, false) '
          'on conflict (user_id, id) do update set data = excluded.data, updated_at = excluded.updated_at, deleted = false',
          tbl)
        using uid, op ->> 'key', op -> 'data', coalesce((op -> 'data' ->> 'updatedAt')::bigint, 0);
      when 'delete' then
        execute format(
          'insert into public.%I as t (user_id, id, data, updated_at, deleted) values ($1, $2, ''{}''::jsonb, $3, true) '
          'on conflict (user_id, id) do update set data = ''{}''::jsonb, updated_at = excluded.updated_at, deleted = true',
          tbl)
        using uid, op ->> 'key', coalesce((op ->> 'at')::bigint, 0);
      when 'merge' then
        if tbl <> 'settings' then
          raise exception 'merge is only supported for meta/settings' using errcode = '22023';
        end if;
        if jsonb_typeof(op -> 'data') <> 'object' then
          raise exception 'merge op without data object' using errcode = '22023';
        end if;
        insert into public.settings as t (user_id, id, data, updated_at, deleted)
        values (uid, op ->> 'key', jsonb_strip_nulls(op -> 'data'), coalesce((op -> 'data' ->> 'updatedAt')::bigint, 0), false)
        on conflict (user_id, id) do update
          set data = jsonb_set(
                jsonb_strip_nulls(t.data || (op -> 'data')),
                '{updatedAt}',
                to_jsonb(greatest(t.updated_at, excluded.updated_at))),
              updated_at = greatest(t.updated_at, excluded.updated_at),
              deleted = false;
      else
        raise exception 'unknown op type %', op ->> 'type' using errcode = '22023';
    end case;

    get diagnostics n = row_count;
    if n = 0 then
      stale := stale || jsonb_build_array(jsonb_build_object('collection', op ->> 'collection', 'key', op ->> 'key'));
    end if;
  end loop;

  return jsonb_build_object('stale', stale);
end
$$;
revoke all on function public.apply_ops(jsonb) from public, anon;
grant execute on function public.apply_ops(jsonb) to authenticated;

-- The signed-in user's documents changed since `since` (all live documents when null), across
-- every collection, oldest change first. Rows from the minute before `since` are included again
-- so a write that committed late is never missed: clients must treat re-delivered rows as no-ops.
-- Next cursor = the largest synced_at received (keep the old cursor when nothing came back).
create function public.pull_changes(since timestamptz default null)
returns table (collection text, key text, data jsonb, deleted boolean, synced_at timestamptz)
language plpgsql stable security invoker set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if not public.is_allowed() then
    raise exception 'this account is not invited' using errcode = '42501';
  end if;
  return query
    with changes as (
      select 'meta' as collection, t.id, t.data, t.deleted, t.synced_at from public.settings t where t.user_id = uid
      union all
      select 'routines', t.id, t.data, t.deleted, t.synced_at from public.routines t where t.user_id = uid
      union all
      select 'workouts', t.id, t.data, t.deleted, t.synced_at from public.workouts t where t.user_id = uid
      union all
      select 'exercises', t.id, t.data, t.deleted, t.synced_at from public.custom_exercises t where t.user_id = uid
      union all
      select 'exerciseMeta', t.id, t.data, t.deleted, t.synced_at from public.exercise_meta t where t.user_id = uid
      union all
      select 'bodyweight', t.id, t.data, t.deleted, t.synced_at from public.bodyweight t where t.user_id = uid
    )
    select c.collection, c.id, c.data, c.deleted, c.synced_at
    from changes c
    where (since is null and not c.deleted) or c.synced_at > since - interval '1 minute'
    order by c.synced_at, c.collection, c.id;
end
$$;
revoke all on function public.pull_changes(timestamptz) from public, anon;
grant execute on function public.pull_changes(timestamptz) to authenticated;
