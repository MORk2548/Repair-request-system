import { formatThaiDate } from './dates.ts';
import { STATUS_LABELS } from './display.ts';
import { messageFor, type Audience, type NotifyKind } from './notify.ts';

export type Email = { subject: string; text: string; html: string };

const ENTITIES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, (c) => ENTITIES[c]!);

const FOOTER = 'อีเมลนี้ส่งอัตโนมัติ กรุณาอย่าตอบกลับ';

// takes only id, number and title so a description, photo or comment can never reach an email
export function buildEmail(
  kind: NotifyKind,
  t: { id: string; ticketNo: string; title: string },
  baseUrl: string,
  audience: Audience = 'staff',
): Email {
  const m = messageFor(kind, t.ticketNo, audience);
  const link = `${baseUrl.replace(/\/+$/, '')}/tickets/${encodeURIComponent(t.id)}`;
  // a comment or a visit day leaves the status as it was, and its event does not carry it
  const status = kind === 'comment' || kind === 'scheduled' ? null : STATUS_LABELS[kind === 'released' ? 'new' : kind];
  const facts = [`เลขใบ: ${t.ticketNo}`, `หัวข้อ: ${t.title}`, ...(status ? [`สถานะ: ${status}`] : [])];
  const text = [m.body, '', ...facts, '', `ดูใบแจ้งซ่อม: ${link}`, '', FOOTER].join('\n');
  const html = [
    '<!doctype html>',
    '<html lang="th"><head><meta charset="utf-8"></head><body>',
    `<p>${escapeHtml(m.body)}</p>`,
    `<p>${facts.map(escapeHtml).join('<br>')}</p>`,
    `<p><a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>`,
    `<p>${FOOTER}</p>`,
    '</body></html>',
  ].join('\n');
  return { subject: `[แจ้งซ่อม] ${m.title}`, text, html };
}

export type PmReminderRound = { dueDate: string; checkType: string; equipmentLabel: string; overdue: boolean };

// one email per assignee each morning: PM rounds due today or overdue (pm-reminders Edge Function)
export function buildPmReminderEmail(rounds: PmReminderRound[], baseUrl: string): Email {
  const sorted = [...rounds].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const link = `${baseUrl.replace(/\/+$/, '')}/calendar`;
  const line = (r: PmReminderRound) => `${formatThaiDate(r.dueDate)} ${r.checkType} ${r.equipmentLabel} (${r.overdue ? 'เกินกำหนด' : 'วันนี้'})`;
  const title = `งานตรวจเช็ค PM ที่ต้องทำ ${sorted.length} รายการ`;
  const text = [title, '', ...sorted.map(line), '', `บันทึกผลที่ปฏิทินงาน: ${link}`, '', FOOTER].join('\n');
  const html = [
    '<!doctype html>',
    '<html lang="th"><head><meta charset="utf-8"></head><body>',
    `<p>${escapeHtml(title)}</p>`,
    `<ul>${sorted.map((r) => `<li>${escapeHtml(line(r))}</li>`).join('')}</ul>`,
    `<p><a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>`,
    `<p>${FOOTER}</p>`,
    '</body></html>',
  ].join('\n');
  return { subject: `[แจ้งซ่อม] ${title}`, text, html };
}
