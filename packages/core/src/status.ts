export const ROLES = ['reporter', 'technician', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export const TICKET_STATUSES = ['new', 'assigned', 'in_progress', 'on_hold', 'done', 'closed', 'cancelled'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

// work still waiting on someone, and work that has ended; together they are every status
export const OPEN_STATUSES = ['new', 'assigned', 'in_progress', 'on_hold'] as const satisfies readonly TicketStatus[];
export const FINISHED_STATUSES = ['done', 'closed', 'cancelled'] as const satisfies readonly TicketStatus[];

export type Transition = { from: TicketStatus; to: TicketStatus; role: Role };

// One row per (from, to, role); status_transitions (seeded in 0003_transition.sql, extended in 0032_hold_release_cancel.sql)
// must match (parity.db.test.ts).
export const TRANSITIONS: ReadonlyArray<Transition> = [
  { from: 'new', to: 'assigned', role: 'admin' },
  { from: 'new', to: 'assigned', role: 'technician' },
  { from: 'new', to: 'cancelled', role: 'reporter' },
  { from: 'new', to: 'cancelled', role: 'admin' },
  { from: 'assigned', to: 'in_progress', role: 'technician' },
  { from: 'assigned', to: 'in_progress', role: 'admin' },
  { from: 'assigned', to: 'cancelled', role: 'admin' },
  // returning a ticket to the queue clears its assignee
  { from: 'assigned', to: 'new', role: 'technician' },
  { from: 'assigned', to: 'new', role: 'admin' },
  { from: 'in_progress', to: 'done', role: 'technician' },
  { from: 'in_progress', to: 'done', role: 'admin' },
  { from: 'in_progress', to: 'on_hold', role: 'technician' },
  { from: 'in_progress', to: 'on_hold', role: 'admin' },
  { from: 'in_progress', to: 'cancelled', role: 'admin' },
  { from: 'on_hold', to: 'in_progress', role: 'technician' },
  { from: 'on_hold', to: 'in_progress', role: 'admin' },
  { from: 'on_hold', to: 'cancelled', role: 'admin' },
  { from: 'done', to: 'closed', role: 'reporter' },
  { from: 'done', to: 'closed', role: 'admin' },
  { from: 'done', to: 'in_progress', role: 'reporter' },
  { from: 'done', to: 'in_progress', role: 'admin' },
];

const REASSIGNABLE_STATUSES: ReadonlySet<TicketStatus> = new Set(['assigned', 'in_progress', 'on_hold']);
const REASSIGNING_ROLES: ReadonlySet<Role> = new Set(['technician', 'admin']);

export const canTransition = (from: TicketStatus, to: TicketStatus, role: Role): boolean =>
  TRANSITIONS.some((t) => t.from === from && t.to === to && t.role === role);

export const nextStatuses = (from: TicketStatus, role: Role): TicketStatus[] => [
  ...new Set(TRANSITIONS.filter((t) => t.from === from && t.role === role).map((t) => t.to)),
];

export const canReassign = (status: TicketStatus, role: Role): boolean =>
  REASSIGNABLE_STATUSES.has(status) && REASSIGNING_ROLES.has(role);
