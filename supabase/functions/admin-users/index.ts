import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, handle, type Deps, type Profile } from './handler.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
// ||, not ??: an empty secret would make every request throw in new URL()
const webBaseUrl = Deno.env.get('WEB_BASE_URL') || 'http://localhost:3000';

type ProfileRow = {
  id: string;
  username: string | null;
  display_name: string;
  role: Profile['role'];
  department_id: number | null;
  branch_id: number | null;
  is_active: boolean;
};
const PROFILE_COLUMNS = 'id, username, display_name, role, department_id, branch_id, is_active';
const toProfile = (r: ProfileRow): Profile => ({
  id: r.id,
  username: r.username,
  displayName: r.display_name,
  role: r.role,
  departmentId: r.department_id,
  branchId: r.branch_id,
  isActive: r.is_active,
});

const must = <T>(r: { data: T; error: unknown }): T => {
  if (r.error) throw r.error;
  return r.data;
};

const deps: Deps = {
  async getCaller(token) {
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data.user) return null;
    const row = must(await admin.from('profiles').select('role, is_active').eq('id', data.user.id).maybeSingle());
    return row && { id: data.user.id, role: row.role, isActive: row.is_active };
  },
  async listUsers() {
    const perPage = 1000;
    const users: { id: string; email: string }[] = [];
    for (let page = 1; ; page++) {
      const batch = must(await admin.auth.admin.listUsers({ page, perPage })).users;
      users.push(...batch.map((u) => ({ id: u.id, email: u.email ?? '' })));
      if (batch.length < perPage) return users;
    }
  },
  // page by page like listUsers: PostgREST returns at most max_rows (1000) rows per request
  async listProfiles() {
    const perPage = 1000;
    const rows: ProfileRow[] = [];
    for (let from = 0; ; from += perPage) {
      const batch = must(await admin.from('profiles').select(PROFILE_COLUMNS).order('display_name').order('id').range(from, from + perPage - 1));
      rows.push(...batch);
      if (batch.length < perPage) return rows.map(toProfile);
    }
  },
  async inviteUser(email, redirectTo) {
    const { data, error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo });
    if (error?.code === 'email_exists') return 'email_taken';
    if (error) throw error;
    return { id: data.user.id };
  },
  async upsertProfile(p) {
    const row = { id: p.id, display_name: p.displayName, role: p.role, department_id: p.departmentId, branch_id: p.branchId };
    return toProfile(must(await admin.from('profiles').upsert(row).select(PROFILE_COLUMNS).single()));
  },
  async updateProfile(userId, patch) {
    const row = {
      ...(patch.displayName !== undefined && { display_name: patch.displayName }),
      ...(patch.username !== undefined && { username: patch.username }),
      ...(patch.role !== undefined && { role: patch.role }),
      ...(patch.departmentId !== undefined && { department_id: patch.departmentId }),
      ...(patch.branchId !== undefined && { branch_id: patch.branchId }),
      ...(patch.isActive !== undefined && { is_active: patch.isActive }),
    };
    const { data, error } = await admin.from('profiles').update(row).eq('id', userId).select(PROFILE_COLUMNS).maybeSingle();
    if (error?.code === '23505' && error.message.includes('profiles_username_key')) return 'username_taken';
    if (error) throw error;
    return data && toProfile(data);
  },
  async setBan(userId, banned) {
    must(await admin.auth.admin.updateUserById(userId, { ban_duration: banned ? '876000h' : 'none' }));
  },
  async deleteUser(userId) {
    must(await admin.auth.admin.deleteUser(userId));
  },
  async openWork(userId) {
    const tickets = must(
      await admin.from('tickets').select('ticket_no').eq('assignee_id', userId).in('status', ['assigned', 'in_progress', 'on_hold']).order('ticket_no'),
    );
    const { count, error } = await admin.from('maintenance_plans').select('id', { count: 'exact', head: true }).eq('assignee_id', userId).eq('is_active', true);
    if (error) throw error;
    return { ticketNos: tickets.map((t) => t.ticket_no as string), planCount: count ?? 0 };
  },
  async sendPasswordReset(email, redirectTo) {
    must(await admin.auth.resetPasswordForEmail(email, { redirectTo }));
  },
  async audit(e) {
    must(await admin.from('admin_audit_log').insert({ actor_id: e.actorId, action: e.action, target_id: e.targetId, detail: e.detail }));
  },
  inviteRedirectTo: `${webBaseUrl}/auth/confirm`,
};

Deno.serve(async (req) => {
  const cors = corsHeaders(req.headers.get('Origin'), webBaseUrl);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') || null;
  const body: unknown = await req.json().catch(() => null);
  const result = await handle({ token, body }, deps);
  return Response.json(result.body, { status: result.status, headers: cors });
});
