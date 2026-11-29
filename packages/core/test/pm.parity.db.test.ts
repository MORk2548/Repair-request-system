import { expect, test } from 'vitest';
import pg from 'pg';
import { PM_UNITS, pmOccurrencesBetween, type PmSchedule } from '../src/index';

// pm_due_dates() in 0020_pm_plans.sql must list the same rounds as pmOccurrencesBetween for any schedule and range
test('pm_due_dates in the database equals pmOccurrencesBetween', async () => {
  const client = new pg.Client(process.env.SUPABASE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres');
  await client.connect();
  try {
    const starts = ['2026-01-31', '2026-02-28', '2028-02-29', '2026-03-30', '2026-11-15', '2026-12-31'];
    const ranges = [
      ['2025-12-01', '2026-01-30'],
      ['2026-01-01', '2026-12-31'],
      ['2027-02-01', '2027-03-31'],
      ['2028-01-15', '2029-06-30'],
    ] as const;
    const mismatches: string[] = [];
    for (const startDate of starts)
      for (const unit of PM_UNITS)
        for (const every of [1, 2, 3, 7, 13])
          for (const [from, to] of ranges) {
            const plan: PmSchedule = { startDate, unit, every };
            const { rows } = await client.query<{ d: string }>(
              "select to_char(d, 'YYYY-MM-DD') as d from public.pm_due_dates($1, $2, $3, $4, $5) as d",
              [startDate, unit, every, from, to],
            );
            const db = rows.map((r) => r.d);
            const core = pmOccurrencesBetween(plan, from, to);
            if (JSON.stringify(db) !== JSON.stringify(core)) mismatches.push(`${startDate} ${every} ${unit} ${from}..${to}: db ${db} core ${core}`);
          }
    expect(mismatches).toEqual([]);
  } finally {
    await client.end();
  }
});
