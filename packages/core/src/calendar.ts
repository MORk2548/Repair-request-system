// Days for the work calendar (yyyy-MM-dd, Bangkok days). Weeks start on Sunday, as Thai wall calendars do.
export const CALENDAR_VIEWS = ['month', 'week', 'list'] as const;
export type CalendarView = (typeof CALENDAR_VIEWS)[number];
export const CALENDAR_VIEW_LABELS: Readonly<Record<CalendarView, string>> = { month: 'เดือน', week: 'สัปดาห์', list: 'กำหนดการ' };

const DAY_MS = 86_400_000;
const time = (d: string) => Date.parse(`${d}T00:00:00Z`);
const day = (t: number) => new Date(t).toISOString().slice(0, 10);

export const addDays = (d: string, n: number): string => day(time(d) + n * DAY_MS);

export const weekDays = (d: string): string[] => {
  const sunday = addDays(d, -new Date(time(d)).getUTCDay());
  return Array.from({ length: 7 }, (_, i) => addDays(sunday, i));
};

export function monthGrid(d: string): string[][] {
  const first = `${d.slice(0, 7)}-01`;
  const [y, m] = first.split('-').map(Number) as [number, number];
  const last = day(Date.UTC(y, m, 0));
  const weeks: string[][] = [];
  for (let start = weekDays(first)[0]!; start <= last; start = addDays(start, 7)) weeks.push(weekDays(start));
  return weeks;
}

const LIST_DAYS = 30;

export function calendarRange(view: CalendarView, anchor: string): { from: string; to: string } {
  if (view === 'week') {
    const w = weekDays(anchor);
    return { from: w[0]!, to: w[6]! };
  }
  if (view === 'list') return { from: anchor, to: addDays(anchor, LIST_DAYS - 1) };
  const g = monthGrid(anchor);
  return { from: g[0]![0]!, to: g.at(-1)![6]! };
}

export function shiftAnchor(view: CalendarView, anchor: string, step: 1 | -1): string {
  if (view === 'week') return addDays(anchor, 7 * step);
  if (view === 'list') return addDays(anchor, LIST_DAYS * step);
  const [y, m] = anchor.split('-').map(Number) as [number, number];
  return day(Date.UTC(y, m - 1 + step, 1));
}
