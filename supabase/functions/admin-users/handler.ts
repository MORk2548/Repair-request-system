import { adminUsersRequestSchema, type AdminUser, type UpdateUserInput } from '../../../packages/core/src/admin.ts';
import type { Role } from '../../../packages/core/src/status.ts';

export type Profile = Omit<AdminUser, 'email'>;

export type Deps = {
  getCaller(token: string): Promise<{ id: string; role: Role; isActive: boolean } | null>;
  listUsers(): Promise<{ id: string; email: string }[]>;
  listProfiles(): Promise<Profile[]>;
  inviteUser(email: string, redirectTo: string): Promise<{ id: string } | 'email_taken'>;
  // an invited user picks their own username on /set-password
  upsertProfile(profile: Omit<Profile, 'isActive' | 'username'>): Promise<Profile>;
  updateProfile(userId: string, patch: Omit<UpdateUserInput, 'userId'>): Promise<Profile | null | 'username_taken'>;
  setBan(userId: string, banned: boolean): Promise<void>;
  deleteUser(userId: string): Promise<void>;
  // tickets the user is assigned and has not finished, and active PM plans they are responsible for
  openWork(userId: string): Promise<{ ticketNos: string[]; planCount: number }>;
  sendPasswordReset(email: string, redirectTo: string): Promise<void>;
  audit(entry: AuditEntry): Promise<void>;
  inviteRedirectTo: string;
};

export type AuditEntry = {
  actorId: string;
  action: 'user.create' | 'user.update' | 'user.password_reset';
  targetId: string;
  detail: Record<string, unknown>;
};

export type Result = { status: number; body: unknown };

const isLocal = (url: URL) => url.hostname === 'localhost' || url.hostname === '127.0.0.1';
const parseUrl = (s: string) => {
  try {
    return new URL(s);
  } catch {
    return null;
  }
};

// only the web app may call this from a browser; while it runs locally, so may any local port (dev servers, e2e)
export function corsHeaders(origin: string | null, webBaseUrl: string): Record<string, string> {
  const web = new URL(webBaseUrl);
  const from = origin ? parseUrl(origin) : null;
  const allowed = from !== null && (from.origin === web.origin || (isLocal(web) && isLocal(from)));
  return {
    ...(allowed && { 'Access-Control-Allow-Origin': from.origin }),
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

const fail = (status: number, error: string): Result => ({ status, body: { error } });

// the change has already happened by now, so a lost audit row is logged rather than reported as a failed change
const record = (deps: Deps, entry: AuditEntry) => deps.audit(entry).catch((e: unknown) => console.error('audit', entry.action, e));

const openWorkMessage = ({ ticketNos, planCount }: { ticketNos: string[]; planCount: number }, before: string) => {
  const parts = [ticketNos.length > 0 && `งาน ${ticketNos.join(', ')}`, planCount > 0 && `แผน PM ${planCount} แผน`].filter(Boolean);
  return parts.length === 0 ? null : `ผู้ใช้นี้ยังรับผิดชอบ${parts.join(' และ')} กรุณาส่งต่อก่อน${before}`;
};

export async function handle(request: { token: string | null; body: unknown }, deps: Deps): Promise<Result> {
  if (!request.token) return fail(401, 'กรุณาเข้าสู่ระบบ');
  const caller = await deps.getCaller(request.token);
  if (!caller) return fail(401, 'กรุณาเข้าสู่ระบบ');
  if (caller.role !== 'admin' || !caller.isActive) return fail(403, 'คุณไม่มีสิทธิ์ทำรายการนี้');

  const parsed = adminUsersRequestSchema.safeParse(request.body);
  if (!parsed.success) return fail(400, parsed.error.issues[0]?.message ?? 'ข้อมูลไม่ถูกต้อง');
  const input = parsed.data;

  try {
    if (input.action === 'list') {
      const [users, profiles] = await Promise.all([deps.listUsers(), deps.listProfiles()]);
      const emails = new Map(users.map((u) => [u.id, u.email]));
      return { status: 200, body: profiles.map((p): AdminUser => ({ ...p, email: emails.get(p.id) ?? '' })) };
    }

    if (input.action === 'create') {
      // Auth answers a second invite to a not-yet-confirmed address by re-sending it, not with an error
      const users = await deps.listUsers();
      if (users.some((u) => u.email.toLowerCase() === input.email)) return fail(409, 'อีเมลนี้มีผู้ใช้แล้ว');
      const invited = await deps.inviteUser(input.email, deps.inviteRedirectTo);
      if (invited === 'email_taken') return fail(409, 'อีเมลนี้มีผู้ใช้แล้ว');
      let profile: Profile;
      try {
        profile = await deps.upsertProfile({ id: invited.id, displayName: input.displayName, role: input.role, departmentId: input.departmentId, branchId: input.branchId });
      } catch (e) {
        // an Auth user without a profile could sign in yet use nothing, and would block inviting the address again
        await deps.deleteUser(invited.id);
        throw e;
      }
      await record(deps, {
        actorId: caller.id,
        action: 'user.create',
        targetId: profile.id,
        detail: { email: input.email, role: input.role, departmentId: input.departmentId, branchId: input.branchId },
      });
      return { status: 200, body: { ...profile, email: input.email } satisfies AdminUser };
    }

    if (input.action === 'sendPasswordReset') {
      const email = (await deps.listUsers()).find((u) => u.id === input.userId)?.email;
      if (!email) return fail(404, 'ไม่พบผู้ใช้');
      await deps.sendPasswordReset(email, deps.inviteRedirectTo);
      await record(deps, { actorId: caller.id, action: 'user.password_reset', targetId: input.userId, detail: {} });
      return { status: 200, body: { email } };
    }

    const { action: _, userId, ...patch } = input;
    if (userId === caller.id && (patch.isActive === false || (patch.role !== undefined && patch.role !== 'admin'))) {
      return fail(400, 'ไม่สามารถปิดบัญชีหรือเปลี่ยนบทบาทของตัวเองได้');
    }
    // a reporter cannot see or act on tickets assigned to them, so their work must move first
    const leaving = patch.isActive === false ? 'ปิดบัญชี' : patch.role === 'reporter' ? 'เปลี่ยนเป็นผู้แจ้ง' : null;
    if (leaving) {
      const blocked = openWorkMessage(await deps.openWork(userId), leaving);
      if (blocked) return fail(409, blocked);
    }
    const previousRole = patch.role === 'reporter' ? (await deps.listProfiles()).find((p) => p.id === userId)?.role : undefined;
    // Auth goes first: until the profile follows, the user is banned yet active or unbanned yet inactive,
    // and either way RLS gives them nothing, so no failure below can let an inactive user in
    const undoBan = () =>
      patch.isActive === undefined ? Promise.resolve() : deps.setBan(userId, patch.isActive).catch((e: unknown) => console.error('undo ban', userId, e));
    if (patch.isActive !== undefined) await deps.setBan(userId, !patch.isActive);
    let profile: Profile | null | 'username_taken';
    try {
      profile = await deps.updateProfile(userId, patch);
    } catch (e) {
      await undoBan();
      throw e;
    }
    if (!profile || profile === 'username_taken') {
      await undoBan();
      return profile ? fail(409, 'ชื่อผู้ใช้นี้มีคนใช้แล้ว') : fail(404, 'ไม่พบผู้ใช้');
    }
    // the first check and the write are two calls, so work assigned in between is caught here and the change undone
    if (leaving) {
      const blocked = openWorkMessage(await deps.openWork(userId), leaving);
      if (blocked) {
        await deps.updateProfile(userId, {
          ...(patch.isActive === false && { isActive: true }),
          ...(previousRole && { role: previousRole }),
        });
        await undoBan();
        return fail(409, blocked);
      }
    }
    await record(deps, { actorId: caller.id, action: 'user.update', targetId: userId, detail: patch });
    return { status: 200, body: profile };
  } catch (e) {
    console.error(e);
    return fail(500, 'ทำรายการไม่สำเร็จ กรุณาลองอีกครั้ง');
  }
}
