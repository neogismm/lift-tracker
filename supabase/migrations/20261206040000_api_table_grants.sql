-- Signed-in users reach the six document tables only through apply_ops/pull_changes, which run as
-- the caller (security invoker), plus Realtime, which checks SELECT. Hosted projects no longer
-- grant new public tables to the API roles automatically (the local stack still does), so state the
-- grants explicitly: least privilege for `authenticated`, nothing for `anon`. RLS ("owner only")
-- still limits every row to its owner. Tombstones are updates, so DELETE is not needed.
do $$
declare
  t text;
begin
  foreach t in array array['settings', 'routines', 'workouts', 'custom_exercises', 'exercise_meta', 'bodyweight'] loop
    execute format('revoke all on table public.%I from anon, authenticated', t);
    execute format('grant select, insert, update on table public.%I to authenticated', t);
  end loop;
end
$$;
