-- The dashboard: four counts, tickets per category and per month for the last six Bangkok months, over the tickets
-- the caller may see. security invoker, so RLS (can_see_ticket_row) does the filtering.
alter table public.categories add column color text not null default '#2563EB' check (color ~ '^#[0-9A-Fa-f]{6}$');
grant insert (color), update (color) on public.categories to authenticated;

update public.categories set color = case name
  when 'ไฟฟ้า' then '#B45309'
  when 'ประปา' then '#0E7490'
  when 'เครื่องปรับอากาศ' then '#1D4ED8'
  when 'เฟอร์นิเจอร์' then '#047857'
  when 'เครือข่าย' then '#7C3AED'
  else '#475569'
end;

create function public.dashboard_summary() returns jsonb
language sql stable security invoker set search_path = '' as $$
  with t as (
    select status, category_id, created_at from public.tickets
  ), months as (
    select pg_catalog.to_char(pg_catalog.date_trunc('month', pg_catalog.now() at time zone 'Asia/Bangkok') - (i || ' months')::interval, 'YYYY-MM') as month, i
    from pg_catalog.generate_series(5, 0, -1) as i
  )
  select pg_catalog.jsonb_build_object(
    'total', (select pg_catalog.count(*) from t),
    'waiting', (select pg_catalog.count(*) from t where status in ('new', 'assigned')),
    'in_progress', (select pg_catalog.count(*) from t where status = 'in_progress'),
    'completed', (select pg_catalog.count(*) from t where status in ('done', 'closed')),
    'by_category', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('name', c.name, 'color', c.color, 'count', n) order by n desc, c.name)
      from (select category_id, pg_catalog.count(*) as n from t group by category_id) g
      join public.categories c on c.id = g.category_id
    ), '[]'::jsonb),
    'monthly', (
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'month', m.month,
        'count', (select pg_catalog.count(*) from t where pg_catalog.to_char(t.created_at at time zone 'Asia/Bangkok', 'YYYY-MM') = m.month)
      ) order by m.i desc)
      from months m
    )
  )
$$;
revoke execute on function public.dashboard_summary() from public, anon;
grant execute on function public.dashboard_summary() to authenticated;
