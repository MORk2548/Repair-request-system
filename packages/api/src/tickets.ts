import {
  bangkokDayBounds,
  createTicketSchema,
  editTicketSchema,
  onBehalfSchema,
  overdueCutoff,
  reasonSchema,
  resolutionSchema,
  type CreateTicketInput,
  type EditTicketInput,
  type OnBehalfInput,
  type Ticket,
  type TicketSearch,
  type TicketStatus,
} from '@repair/core';
import type { Db } from './client';
import type { TablesInsert } from './database.types';
import { throwDbError } from './errors';
import { escapeRegex, quote } from './postgrest';
import { toComment, toTicket, toTicketEvent, type PhotoKind, type TicketDetail } from './rows';

const SIGNED_URL_SECONDS = 3600;

export async function createTicket(db: Db, raw: CreateTicketInput): Promise<Ticket> {
  const input = createTicketSchema.parse(raw);
  // a retry finds its ticket here; the insert trigger would otherwise use up a ticket number before ON CONFLICT skips the row
  const existing = await db.from('tickets').select().eq('client_request_id', input.clientRequestId).maybeSingle();
  if (existing.error) throwDbError(existing.error);
  if (existing.data) return toTicket(existing.data);

  const row: Omit<TablesInsert<'tickets'>, 'ticket_no'> = {
    client_request_id: input.clientRequestId,
    title: input.title,
    description: input.description,
    location: input.location,
    category_id: input.categoryId,
    priority: input.priority,
    equipment_id: input.equipmentId,
    branch_id: input.branchId,
  };
  // ticket_no has no default because the set_ticket_no trigger fills it, so the generated type wrongly requires it
  const { error } = await db
    .from('tickets')
    .upsert(row as TablesInsert<'tickets'>, { onConflict: 'client_request_id', ignoreDuplicates: true });
  if (error) throwDbError(error);
  const { data, error: selectError } = await db.from('tickets').select().eq('client_request_id', input.clientRequestId).single();
  if (selectError) throwDbError(selectError);
  return toTicket(data);
}

// an admin records a ticket that reached them by phone, in person or by email; it belongs to the reporter
export async function createTicketOnBehalf(db: Db, who: OnBehalfInput, raw: CreateTicketInput): Promise<Ticket> {
  const { reporterId, channel } = onBehalfSchema.parse(who);
  const input = createTicketSchema.parse(raw);
  const { data, error } = await db.rpc('create_ticket_on_behalf', {
    p_reporter_id: reporterId,
    p_channel: channel,
    p_input: {
      client_request_id: input.clientRequestId,
      title: input.title,
      description: input.description,
      location: input.location,
      category_id: input.categoryId,
      priority: input.priority,
      equipment_id: input.equipmentId,
      branch_id: input.branchId,
    },
  });
  if (error) throwDbError(error);
  return toTicket(data);
}

type Cursor = { createdAt: string; id: string };

const encodeCursor = (c: Cursor) => btoa(JSON.stringify(c)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function decodeCursor(s: string): Cursor {
  const c: unknown = JSON.parse(atob(s.replace(/-/g, '+').replace(/_/g, '/')));
  if (typeof c !== 'object' || c === null || !('createdAt' in c) || !('id' in c) || typeof c.createdAt !== 'string' || typeof c.id !== 'string') {
    throw new Error('invalid cursor');
  }
  return { createdAt: c.createdAt, id: c.id };
}

export async function listTickets(
  db: Db,
  {
    status,
    statuses,
    assigneeId,
    overdue = false,
    limit = 20,
    cursor,
    q,
    from,
    to,
    categoryId,
    branchId,
  }: { status?: TicketStatus; statuses?: readonly TicketStatus[]; assigneeId?: string; overdue?: boolean; limit?: number; cursor?: string } & TicketSearch,
): Promise<{ items: Ticket[]; nextCursor: string | null }> {
  let query = db.from('tickets').select().order('created_at', { ascending: false }).order('id', { ascending: false }).limit(limit + 1);
  if (status) query = query.eq('status', status);
  if (statuses) query = query.in('status', statuses);
  // core OVERDUE_RULES has one rule, for new tickets
  if (overdue) query = query.eq('status', 'new').lt('created_at', overdueCutoff('new', new Date())!);
  if (assigneeId) query = query.eq('assignee_id', assigneeId);
  if (categoryId) query = query.eq('category_id', categoryId);
  if (branchId) query = query.eq('branch_id', branchId);
  const { gte, lt } = bangkokDayBounds(from, to);
  if (gte) query = query.gte('created_at', gte);
  if (lt) query = query.lt('created_at', lt);
  const text = q?.trim();
  if (text) {
    const pattern = quote(escapeRegex(text));
    query = query.or(`ticket_no.imatch.${pattern},title.imatch.${pattern}`);
  }
  if (cursor) {
    const c = decodeCursor(cursor);
    const at = quote(c.createdAt);
    query = query.or(`created_at.lt.${at},and(created_at.eq.${at},id.lt.${quote(c.id)})`);
  }
  const { data, error } = await query;
  if (error) throwDbError(error);
  const items = data.slice(0, limit).map(toTicket);
  const last = items.at(-1);
  return { items, nextCursor: data.length > limit && last ? encodeCursor({ createdAt: last.createdAt, id: last.id }) : null };
}

export async function getTicket(db: Db, id: string): Promise<TicketDetail | null> {
  const { data, error } = await db
    .from('tickets')
    .select('*, categories(name), branches(name), equipment(asset_tag, name), ticket_attachments(id, storage_path, kind, created_at), ticket_comments(*), ticket_events(*)')
    .eq('id', id)
    .order('created_at', { referencedTable: 'ticket_attachments' })
    .order('id', { referencedTable: 'ticket_attachments' })
    .order('created_at', { referencedTable: 'ticket_comments' })
    .order('id', { referencedTable: 'ticket_comments' })
    .order('created_at', { referencedTable: 'ticket_events' })
    .order('id', { referencedTable: 'ticket_events' })
    .maybeSingle();
  // 22P02: the id is not a uuid, so no ticket has it
  if (error?.code === '22P02') return null;
  if (error) throwDbError(error);
  if (!data) return null;

  const { categories: category, branches: branch, equipment, ticket_attachments: attachments, ticket_comments: comments, ticket_events: events, ...row } = data;
  let urls: string[] = [];
  if (attachments.length > 0) {
    const signed = await db.storage.from('ticket-photos').createSignedUrls(attachments.map((a) => a.storage_path), SIGNED_URL_SECONDS);
    if (signed.error) throwDbError(signed.error);
    urls = signed.data.map((s) => {
      if (!s.signedUrl) throw new Error(s.error ?? `no signed url for ${s.path}`);
      return s.signedUrl;
    });
  }
  const people = await db.rpc('ticket_people', { p_ticket_id: row.id });
  if (people.error) throwDbError(people.error);
  return {
    ...toTicket(row),
    categoryName: category?.name ?? null,
    branchName: branch?.name ?? null,
    equipment: equipment && { assetTag: equipment.asset_tag, name: equipment.name },
    people: Object.fromEntries(people.data.map((p) => [p.id, p.display_name])),
    phones: Object.fromEntries(people.data.flatMap((p) => (p.phone ? [[p.id, p.phone]] : []))),
    photos: attachments.map((a, i) => ({ id: a.id, url: urls[i]!, kind: a.kind as PhotoKind })),
    comments: comments.map(toComment),
    // a comment event only exists to notify; the comment itself is in comments
    events: events.filter((e) => e.action !== 'comment').map(toTicketEvent),
  };
}

// an admin, or the reporter while the ticket is new (update_ticket_details in 0028_edit_ticket.sql)
export async function updateTicketDetails(db: Db, a: { ticketId: string; expectedVersion: number } & EditTicketInput): Promise<Ticket> {
  const input = editTicketSchema.parse(a);
  const { data, error } = await db.rpc('update_ticket_details', {
    p_ticket_id: a.ticketId,
    p_expected_version: a.expectedVersion,
    p_title: input.title,
    p_description: input.description,
    p_category_id: input.categoryId,
    p_priority: input.priority,
    p_location: input.location,
  });
  if (error) throwDbError(error);
  return toTicket(data);
}

// date null clears the visit day
export async function scheduleTicket(db: Db, a: { ticketId: string; expectedVersion: number; date: string | null }): Promise<Ticket> {
  const { data, error } = await db.rpc('schedule_ticket', {
    p_ticket_id: a.ticketId,
    p_expected_version: a.expectedVersion,
    // the generated type omits null for a plain sql argument
    p_date: a.date as string,
  });
  if (error) throwDbError(error);
  return toTicket(data);
}

export async function transitionTicket(
  db: Db,
  a: {
    ticketId: string;
    to: TicketStatus;
    expectedVersion: number;
    assigneeId?: string;
    resolution?: string;
    cost?: number | null;
    // the reason a move in REASON_PROMPTS needs (a reopen, a pause, a return to the queue); the RPC takes it in p_resolution
    reason?: string;
  },
): Promise<Ticket> {
  const { data, error } = await db.rpc('transition_ticket', {
    p_ticket_id: a.ticketId,
    p_to: a.to,
    p_expected_version: a.expectedVersion,
    ...(a.assigneeId !== undefined && { p_assignee: a.assigneeId }),
    ...(a.resolution !== undefined && { p_resolution: resolutionSchema.parse(a.resolution) }),
    ...(a.cost != null && { p_cost: a.cost }),
    ...(a.reason !== undefined && { p_resolution: reasonSchema('เหตุผล').parse(a.reason) }),
  });
  if (error) throwDbError(error);
  return toTicket(data);
}

export async function reassignTicket(
  db: Db,
  a: { ticketId: string; expectedVersion: number; assigneeId: string; reason: string },
): Promise<Ticket> {
  const { data, error } = await db.rpc('reassign_ticket', {
    p_ticket_id: a.ticketId,
    p_expected_version: a.expectedVersion,
    p_assignee: a.assigneeId,
    p_reason: a.reason,
  });
  if (error) throwDbError(error);
  return toTicket(data);
}

// Admin only. The ticket, its events, comments, attachment rows and notifications go in one transaction; the
// photo files go after it, because Storage is not part of that transaction. A failure there only leaves files
// no ticket points at, so it is logged instead of reported as a failed delete.
export async function deleteTicket(db: Db, ticketId: string): Promise<void> {
  const { data: paths, error } = await db.rpc('delete_ticket', { p_ticket_id: ticketId });
  if (error) throwDbError(error);
  if (paths.length === 0) return;
  const removed = await db.storage.from('ticket-photos').remove(paths);
  if (removed.error) console.warn('deleteTicket: photo files left behind', removed.error.message);
}
