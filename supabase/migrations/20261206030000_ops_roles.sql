-- Database logins for people/agents and for backups. Passwords are set out of band on the hosted
-- project (never in git); locally these roles exist without a login. See docs/database.md.
--   lift_agent   read everything + write app data in public (npm run db). No DDL, no auth writes.
--   lift_backup  read-only, used by .github/workflows/db-backup.yml (pg_dump).
-- Both bypass RLS: they act for the operator across all users, never for an app user.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'lift_agent') then
    create role lift_agent nologin bypassrls;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'lift_backup') then
    create role lift_backup nologin bypassrls;
  end if;
end
$$;

grant pg_read_all_data to lift_agent, lift_backup;
grant usage on schema public, reporting to lift_agent, lift_backup;

grant insert, update, delete on all tables in schema public to lift_agent;
alter default privileges for role postgres in schema public grant insert, update, delete on tables to lift_agent;

-- The reporting views call helper functions, which are checked against the querying role.
grant execute on all functions in schema reporting to lift_agent, lift_backup;
alter default privileges for role postgres in schema reporting grant execute on functions to lift_agent, lift_backup;

comment on role lift_agent is 'Login for npm run db / agents: read everything, write app data in public. No DDL.';
comment on role lift_backup is 'Read-only login for the daily GitHub Actions backup (pg_dump).';
