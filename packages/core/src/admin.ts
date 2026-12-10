import { z } from 'zod';
import { ROLES, type Role } from './status.ts';
import { requiredText } from './ticket.ts';

export const EQUIPMENT_STATUSES = ['active', 'under_repair', 'defect', 'retired'] as const;
export type EquipmentStatus = (typeof EQUIPMENT_STATUSES)[number];

const departmentId = z.int().positive().nullable();
const branchId = z.int().positive().nullable();
const displayName = requiredText('ชื่อ', 1, 100);
const optionalText = (label: string, max: number) =>
  z
    .string()
    .trim()
    .max(max, `${label}ยาวได้ไม่เกิน ${max} ตัวอักษร`)
    .nullable()
    .transform((s) => s || null);

export const usernameSchema = z
  .string('กรุณากรอกชื่อผู้ใช้')
  .trim()
  .toLowerCase()
  .min(1, 'กรุณากรอกชื่อผู้ใช้')
  .regex(/^[a-z0-9._-]{3,30}$/, 'ชื่อผู้ใช้ใช้ได้เฉพาะ a-z 0-9 . _ - ยาว 3–30 ตัว');

export const createUserSchema = z.object({
  email: z.string('กรุณากรอกอีเมล').trim().toLowerCase().pipe(z.email('กรุณากรอกอีเมลให้ถูกต้อง')),
  displayName,
  role: z.enum(ROLES, 'กรุณาเลือกบทบาท'),
  departmentId,
  branchId: branchId.default(null),
});
export type CreateUserInput = z.output<typeof createUserSchema>;

export const updateUserSchema = z.object({
  // guid, not uuid: Postgres takes any hex id, and the seed users' 5eed0000-… ids have no RFC version digit
  userId: z.guid(),
  displayName: displayName.optional(),
  role: z.enum(ROLES, 'กรุณาเลือกบทบาท').optional(),
  departmentId: departmentId.optional(),
  branchId: branchId.optional(),
  username: usernameSchema.optional(),
  isActive: z.boolean().optional(),
});
export type UpdateUserInput = z.output<typeof updateUserSchema>;

// the body of a request to the admin-users Edge Function
export const adminUsersRequestSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('list') }),
  createUserSchema.extend({ action: z.literal('create') }),
  updateUserSchema.extend({ action: z.literal('update') }),
  z.object({ action: z.literal('sendPasswordReset'), userId: z.guid() }),
]);
export type AdminUsersRequest = z.output<typeof adminUsersRequestSchema>;

export type AdminUser = {
  id: string;
  email: string;
  username: string | null;
  displayName: string;
  role: Role;
  departmentId: number | null;
  branchId: number | null;
  isActive: boolean;
};

export const departmentSchema = z.object({
  name: requiredText('ชื่อแผนก', 1, 100),
  isActive: z.boolean(),
});
export type DepartmentInput = z.output<typeof departmentSchema>;

export const equipmentTypeSchema = z.object({
  name: requiredText('ชื่อประเภท', 1, 80),
  isActive: z.boolean(),
});
export type EquipmentTypeInput = z.output<typeof equipmentTypeSchema>;

export const branchSchema = z.object({
  name: requiredText('ชื่อสาขา', 1, 80),
  isActive: z.boolean(),
});
export type BranchInput = z.output<typeof branchSchema>;

export const categorySchema = z.object({
  name: requiredText('ชื่อหมวด', 1, 100),
  sortOrder: z.int('ลำดับต้องเป็นจำนวนเต็ม'),
  isActive: z.boolean(),
  // the dashboard colors each category with it; left out, the stored color stays
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'สีต้องอยู่ในรูปแบบ #RRGGBB')
    .optional(),
});
export type CategoryInput = z.output<typeof categorySchema>;

// yyyy-MM-dd in the Christian era, a real day; blank is none
const optionalDate = z
  .string()
  .trim()
  .nullable()
  .default(null)
  .refine((s) => !s || (/^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s)), 'วันที่ต้องอยู่ในรูปแบบ ปปปป-ดด-วว (ค.ศ.)')
  .transform((s) => s || null);

const registerText = (label: string, max: number) => optionalText(label, max).default(null);

export const equipmentSchema = z.object({
  // blank gets the next AST-00001 tag in the database
  assetTag: z.string().trim().max(50, 'รหัสทรัพย์สินยาวได้ไม่เกิน 50 ตัวอักษร').default(''),
  name: requiredText('ชื่ออุปกรณ์', 1, 120),
  typeId: z.int().positive().nullable().default(null),
  brand: registerText('ยี่ห้อ', 100),
  model: registerText('รุ่นเครื่อง', 100),
  serialNo: registerText('หมายเลขเครื่อง', 100),
  hostName: registerText('ชื่อเครื่อง', 100),
  monitorModel: registerText('รุ่นจอ', 100),
  monitorSerialNo: registerText('หมายเลขจอ', 100),
  userName: registerText('ผู้ใช้งาน', 100),
  departmentId,
  branchId: branchId.default(null),
  installLocation: registerText('สถานที่ติดตั้ง', 100),
  purchaseDate: optionalDate,
  warrantyExpiresOn: optionalDate,
  note: registerText('หมายเหตุ', 500),
  status: z.enum(EQUIPMENT_STATUSES),
});
// what a technician may change on existing equipment (equipment_before_write in 0018_equipment_register.sql)
export const technicianEquipmentSchema = z.object({
  installLocation: registerText('สถานที่ติดตั้ง', 100),
  userName: registerText('ผู้ใช้งาน', 100),
  departmentId,
  note: registerText('หมายเหตุ', 500),
});
export type TechnicianEquipmentInput = z.input<typeof technicianEquipmentSchema>;
export type EquipmentInput = z.input<typeof equipmentSchema>;


// profiles_phone_check in 0030_profile_phone.sql holds the same phone rule
const PHONE = /^[0-9+() -]{9,20}$/;
const PHONE_RULE = 'เบอร์โทรใช้ได้เฉพาะตัวเลข เว้นวรรค ขีด วงเล็บ หรือ + ยาว 9–20 ตัว';

// what a user changes about themself on /account
export const myProfileSchema = z.object({
  displayName,
  phone: z
    .string()
    .trim()
    .transform((s) => s || null)
    .refine((s) => s === null || PHONE.test(s), PHONE_RULE),
});

// what an invited user gives on /set-password; profiles_username_check in 0046_username.sql holds the same rule
export const profileSetupSchema = z.object({
  username: usernameSchema,
  phone: z.string('กรุณากรอกเบอร์โทร').trim().min(1, 'กรุณากรอกเบอร์โทร').regex(PHONE, PHONE_RULE),
});
export type ProfileSetupInput = z.output<typeof profileSetupSchema>;
export type MyProfileInput = z.input<typeof myProfileSchema>;
