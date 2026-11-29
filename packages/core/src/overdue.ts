import type { TicketStatus } from './status.ts';
import type { Ticket } from './ticket.ts';

const HOUR_MS = 60 * 60 * 1000;

// One row per status that can run late. A ticket is overdue once it has waited in that status longer than `hours`
// since it was reported.
export const OVERDUE_RULES: Readonly<Partial<Record<TicketStatus, { hours: number; label: string }>>> = {
  new: { hours: 24, label: 'รอรับงานเกิน 1 วัน' },
};

const OPEN: ReadonlySet<TicketStatus> = new Set(['new', 'assigned', 'in_progress']);

// tickets of this status created before the returned instant are overdue (for a created_at < cutoff query)
export const overdueCutoff = (status: TicketStatus, now: Date): string | null => {
  const rule = OVERDUE_RULES[status];
  return rule ? new Date(now.getTime() - rule.hours * HOUR_MS).toISOString() : null;
};

export const overdueLabel = (t: Pick<Ticket, 'status' | 'createdAt'>, now: Date): string | null => {
  const cutoff = overdueCutoff(t.status, now);
  return cutoff !== null && Date.parse(t.createdAt) < Date.parse(cutoff) ? OVERDUE_RULES[t.status]!.label : null;
};

type Sortable = Pick<Ticket, 'status' | 'priority' | 'createdAt'>;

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
