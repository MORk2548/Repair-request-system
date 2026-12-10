import { notifyKind, type JobRun, type NotifyKind, type Role, type Ticket, type TicketEventAction } from '@repair/core';
import type { Tables } from './database.types';

export type Comment = { id: number; ticketId: string; authorId: string; body: string; createdAt: string };

export type TicketEvent = {
  id: number;
  ticketId: string;
  actorId: string | null;
  action: TicketEventAction;
  fromStatus: Ticket['status'] | null;
  toStatus: Ticket['status'] | null;
  detail: string | null;
  createdAt: string;
};

export type PhotoKind = 'before' | 'after';
export type Photo = { id: number; url: string; kind: PhotoKind };

export type TicketDetail = Ticket & {
  categoryName: string | null;
  branchName: string | null;
  equipment: { assetTag: string; name: string } | null;
  // display name by profile id, for the reporter, assignee, comment authors and event actors
  people: Record<string, string>;
  // phone by profile id, only for those people who entered one
  phones: Record<string, string>;
  photos: Photo[];
  comments: Comment[];
  events: TicketEvent[];
};

export const toTicket = (r: Tables<'tickets'>): Ticket => ({
  id: r.id,
  ticketNo: r.ticket_no,
  title: r.title,
  description: r.description,
  categoryId: r.category_id,
  equipmentId: r.equipment_id,
  branchId: r.branch_id,
  priority: r.priority,
  location: r.location,
  status: r.status,
  reporterId: r.reporter_id,
  assigneeId: r.assignee_id,
  resolution: r.resolution,
  resolvedAt: r.resolved_at,
  repairCost: r.repair_cost,
  scheduledOn: r.scheduled_on,
  stageStartedAt: r.stage_started_at,
  version: r.version,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export const toComment = (r: Tables<'ticket_comments'>): Comment => ({
  id: r.id,
  ticketId: r.ticket_id,
  authorId: r.author_id,
  body: r.body,
  createdAt: r.created_at,
});

export const toTicketEvent = (r: Tables<'ticket_events'>): TicketEvent => ({
  id: r.id,
  ticketId: r.ticket_id,
  actorId: r.actor_id,
  action: r.action,
  fromStatus: r.from_status,
  toStatus: r.to_status,
  detail: r.detail,
  createdAt: r.created_at,
});

export type Category = { id: number; name: string; sortOrder: number; isActive: boolean; color: string };
export type Department = { id: number; name: string; isActive: boolean };
export type Branch = { id: number; name: string; isActive: boolean };
export type EquipmentType = { id: number; name: string; isActive: boolean };
export type Equipment = {
  id: number;
  assetTag: string;
  name: string;
  typeId: number | null;
  brand: string | null;
  hostName: string | null;
  purchaseDate: string | null;
  warrantyExpiresOn: string | null;
  note: string | null;
  model: string | null;
  serialNo: string | null;
  monitorModel: string | null;
  monitorSerialNo: string | null;
  userName: string | null;
  departmentId: number | null;
  branchId: number | null;
  installLocation: string | null;
  status: Tables<'equipment'>['status'];
};
export type Technician = { id: string; displayName: string };
// username is null until an invited user picks one on /set-password
export type Profile = { id: string; displayName: string; username: string | null; role: Role; branchId: number | null };

export type Account = Profile & { phone: string | null; departmentName: string | null; branchName: string | null; createdAt: string };

export const toCategory = (r: Tables<'categories'>): Category => ({
  id: r.id,
  name: r.name,
  sortOrder: r.sort_order,
  isActive: r.is_active,
  color: r.color,
});

export const toDepartment = (r: Tables<'departments'>): Department => ({ id: r.id, name: r.name, isActive: r.is_active });

export const toBranch = (r: Tables<'branches'>): Branch => ({ id: r.id, name: r.name, isActive: r.is_active });

export const toEquipmentType = (r: Tables<'equipment_types'>): EquipmentType => ({ id: r.id, name: r.name, isActive: r.is_active });

export const toEquipment = (r: Tables<'equipment'>): Equipment => ({
  id: r.id,
  assetTag: r.asset_tag,
  name: r.name,
  typeId: r.type_id,
  brand: r.brand,
  hostName: r.host_name,
  purchaseDate: r.purchase_date,
  warrantyExpiresOn: r.warranty_expires_on,
  note: r.note,
  model: r.model,
  serialNo: r.serial_no,
  monitorModel: r.monitor_model,
  monitorSerialNo: r.monitor_serial_no,
  userName: r.user_name,
  departmentId: r.department_id,
  branchId: r.branch_id,
  installLocation: r.install_location,
  status: r.status,
});

export const toAccount = (
  r: Pick<Tables<'profiles'>, 'id' | 'display_name' | 'username' | 'phone' | 'role' | 'branch_id' | 'created_at'> & {
    departments: Pick<Tables<'departments'>, 'name'> | null;
    branches: Pick<Tables<'branches'>, 'name'> | null;
  },
): Account => ({
  ...toProfile(r),
  phone: r.phone,
  departmentName: r.departments?.name ?? null,
  branchName: r.branches?.name ?? null,
  createdAt: r.created_at,
});

export const toProfile = (r: Pick<Tables<'profiles'>, 'id' | 'display_name' | 'username' | 'role' | 'branch_id'>): Profile => ({
  id: r.id,
  displayName: r.display_name,
  username: r.username,
  role: r.role,
  branchId: r.branch_id,
});

// views report every column nullable; technician_options only selects not-null profile columns
// job_health() returns job_runs rows; the generated function type marks every column not null, the table is right
export const toJobRun = (r: Tables<'job_runs'>): JobRun => ({ job: r.job, lastOkAt: r.last_ok_at, lastError: r.last_error, lastErrorAt: r.last_error_at });

export const toTechnician =(r: Tables<'technician_options'>): Technician => ({ id: r.id!, displayName: r.display_name! });

export type Notification = {
  id: number;
  ticketId: string;
  ticketNo: string;
  title: string;
  kind: NotifyKind;
  createdAt: string;
  readAt: string | null;
};

type NotificationRow = Pick<Tables<'notifications'>, 'id' | 'read_at'> & {
  ticket_events: Pick<Tables<'ticket_events'>, 'ticket_id' | 'action' | 'to_status' | 'created_at'> & {
    tickets: Pick<Tables<'tickets'>, 'ticket_no' | 'title'>;
  };
};

// the trigger only queues status and comment events, so every notification has a kind
export const toNotification = (r: NotificationRow): Notification => ({
  id: r.id,
  ticketId: r.ticket_events.ticket_id,
  ticketNo: r.ticket_events.tickets.ticket_no,
  title: r.ticket_events.tickets.title,
  kind: notifyKind(r.ticket_events.action, r.ticket_events.to_status)!,
  createdAt: r.ticket_events.created_at,
  readAt: r.read_at,
});
