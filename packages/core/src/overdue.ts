import { OPEN_STATUSES, type TicketStatus } from './status.ts';
import type { Ticket } from './ticket.ts';

const HOUR_MS = 60 * 60 * 1000;

// One row per status that can run late: overdue once `hours` have passed since `since`. A ticket back in the queue
// counts from its report; accepted work from when it reached its status or technician. SQL copy: public.ticket_overdue.
export const OVERDUE_RULES: Readonly<
  Partial<Record<TicketStatus, { hours: number; label: string; since: 'createdAt' | 'stageStartedAt' }>>
> = {
  new: { hours: 24, label: 'รอรับงานเกิน 1 วัน', since: 'createdAt' },
  assigned: { hours: 24, label: 'รับงานแล้วยังไม่เริ่มเกิน 1 วัน', since: 'stageStartedAt' },
  in_progress: { hours: 72, label: 'ซ่อมนานเกิน 3 วัน', since: 'stageStartedAt' },
};

const OPEN: ReadonlySet<TicketStatus> = new Set(OPEN_STATUSES);

// tickets of this status whose rule's `since` is before the returned instant are overdue
export const overdueCutoff = (status: TicketStatus, now: Date): string | null => {
  const rule = OVERDUE_RULES[status];
  return rule ? new Date(now.getTime() - rule.hours * HOUR_MS).toISOString() : null;
};

export const overdueLabel = (t: Pick<Ticket, 'status' | 'createdAt' | 'stageStartedAt'>, now: Date): string | null => {
  const rule = OVERDUE_RULES[t.status];
  const cutoff = overdueCutoff(t.status, now);
  return rule && cutoff !== null && Date.parse(t[rule.since]) < Date.parse(cutoff) ? rule.label : null;
};

type Sortable = Pick<Ticket, 'status' | 'priority' | 'createdAt' | 'stageStartedAt'>;

// open work first (overdue, then urgent, then oldest); finished tickets after it, newest first
export const compareOpenFirst =
  (now: Date) =>
  (a: Sortable, b: Sortable): number => {
    const rank = (t: Sortable) => (OPEN.has(t.status) ? 0 : 1);
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    const at = Date.parse(a.createdAt);
    const bt = Date.parse(b.createdAt);
    if (rank(a) === 1) return bt - at;
    const flags = (t: Sortable) => [overdueLabel(t, now) ? 0 : 1, t.priority === 'urgent' ? 0 : 1] as const;
    const [ao, au] = flags(a);
    const [bo, bu] = flags(b);
    return ao - bo || au - bu || at - bt;
  };

export const OPEN_WORK_LIMIT = 500;
const PAGE_SIZE = 20;

// Open work is bounded, so a technician's tab loads it whole and orders it once; paging after ordering keeps an overdue
// ticket on page 1 however old it is. `page` comes from parseRowId (null when missing or malformed).
export function openWorkPage<T extends Sortable>(items: readonly T[], now: Date, page: number | null): { items: T[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const current = Math.min(page ?? 1, pages);
  const start = (current - 1) * PAGE_SIZE;
  return { items: [...items].sort(compareOpenFirst(now)).slice(start, start + PAGE_SIZE), page: current, pages };
}
