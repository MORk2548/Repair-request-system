-- Prints the statements a restore needs that `db dump` leaves out: the pg_cron jobs and the policies on
-- storage.objects (photo access). backup.ps1 saves them as extras.sql; each one replaces what it creates, so the
-- file can run again.
-- The policies name tables and functions without a schema, and schema.sql empties search_path, so the file sets it.
select stmt from (
  select 0 as part, 'set search_path = public, extensions;' as stmt, '' as k
  union all
  select 1, format(
    'drop policy if exists %I on %I.%I; create policy %I on %I.%I as %s for %s to %s%s%s;',
    policyname, schemaname, tablename, policyname, schemaname, tablename, permissive, cmd,
    (select string_agg(quote_ident(r), ', ') from unnest(roles) r),
    coalesce(' using (' || qual || ')', ''),
    coalesce(' with check (' || with_check || ')', '')
  ), policyname
  from pg_policies where schemaname = 'storage'
  union all
  select 2, format('select cron.schedule(%L, %L, %L);', jobname, schedule, command), jobname
  from cron.job
) s order by part, k;
