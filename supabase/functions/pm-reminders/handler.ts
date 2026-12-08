import { errorText, recordRun, type RecordRun } from '../_shared/jobRun.ts';
import { secretMatches } from '../_shared/secret.ts';
import { buildPmReminderEmail, type Email, type PmReminderRound } from '../../../packages/core/src/email.ts';

export type DueRound = PmReminderRound & { assigneeId: string };

export type Deps = {
  listDue(): Promise<DueRound[]>;
  getEmail(userId: string): Promise<string | null>;
  sendEmail(to: string, mail: Email, idempotencyKey: string): Promise<void>;
  webBaseUrl: string;
  emailEnabled: boolean;
  // Bangkok day of this run; part of the idempotency key, so a repeated run on the same day sends nothing new
  today: string;
  recordRun: RecordRun;
};

type Counts = { sent: number; failed: number; skipped: number };

export async function remind(deps: Deps): Promise<Counts> {
  const counts: Counts = { sent: 0, failed: 0, skipped: 0 };
  const byAssignee = new Map<string, PmReminderRound[]>();
  for (const { assigneeId, ...round } of await deps.listDue()) byAssignee.set(assigneeId, [...(byAssignee.get(assigneeId) ?? []), round]);
  // one assignee's failure never stops the others
  await Promise.all(
    [...byAssignee].map(async ([userId, rounds]) => {
      try {
        const to = await deps.getEmail(userId);
        if (!to) return void counts.skipped++;
        await deps.sendEmail(to, buildPmReminderEmail(rounds, deps.webBaseUrl), `pm:${deps.today}:${userId}`);
        counts.sent++;
      } catch (e) {
        console.error('pm reminder', userId, e);
        counts.failed++;
      }
    }),
  );
  return counts;
}

export async function handle(secret: string | null, expectedSecret: string | undefined, deps: Deps): Promise<{ status: number; body: unknown }> {
  if (!expectedSecret || !secret || !secretMatches(secret, expectedSecret)) return { status: 401, body: { error: 'unauthorized' } };
  if (!deps.emailEnabled) {
    await recordRun(deps.recordRun);
    return { status: 200, body: { sent: 0, failed: 0, skipped: 0, emailDisabled: true } };
  }
  try {
    const counts = await remind(deps);
    await recordRun(deps.recordRun, counts.failed > 0 ? `${counts.failed} email(s) failed` : undefined);
    return { status: 200, body: counts };
  } catch (e) {
    console.error('pm reminders', e);
    await recordRun(deps.recordRun, errorText(e));
    return { status: 500, body: { error: 'reminders failed' } };
  }
}
