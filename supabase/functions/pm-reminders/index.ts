import { createClient } from 'npm:@supabase/supabase-js@2';
import { bangkokToday } from '../../../packages/core/src/dates.ts';
import { sendViaResend } from '../notify-ticket-event/email.ts';
import { handle, type Deps } from './handler.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const resendKey = Deno.env.get('RESEND_API_KEY') ?? '';
const emailFrom = Deno.env.get('EMAIL_FROM') ?? '';
const resendUrl = Deno.env.get('RESEND_API_URL');

const deps: Deps = {
  async listDue() {
    const { data, error } = await admin.rpc('pm_due_for_reminder');
    if (error) throw error;
    return (data as { assignee_id: string; due_date: string; equipment_label: string; check_type: string; overdue: boolean }[]).map((r) => ({
      assigneeId: r.assignee_id,
      dueDate: r.due_date,
      equipmentLabel: r.equipment_label,
      checkType: r.check_type,
      overdue: r.overdue,
    }));
  },
  async getEmail(userId) {
    const { data: profile } = await admin.from('profiles').select('is_active').eq('id', userId).maybeSingle();
    if (!profile?.is_active) return null;
    const { data, error } = await admin.auth.admin.getUserById(userId);
    if (error) throw error;
    return data.user?.email ?? null;
  },
  sendEmail: (to, mail, key) => sendViaResend(fetch, { ...(resendUrl && { apiUrl: resendUrl }), apiKey: resendKey, from: emailFrom }, to, mail, key),
  webBaseUrl: Deno.env.get('WEB_BASE_URL') ?? 'http://localhost:3000',
  emailEnabled: resendKey !== '' && emailFrom !== '',
  today: bangkokToday(new Date()),
  async recordRun(error) {
    const res = await admin.rpc('record_job_run', { p_job: 'pm-reminders', ...(error !== undefined && { p_error: error }) });
    if (res.error) throw res.error;
  },
};

Deno.serve(async (req) => {
  // the day is read per request; the worker may live past midnight
  const result = await handle(req.headers.get('x-webhook-secret'), Deno.env.get('NOTIFY_WEBHOOK_SECRET'), { ...deps, today: bangkokToday(new Date()) });
  if (result.status === 200) console.log('pm reminders', result.body);
  return Response.json(result.body, { status: result.status });
});
