// CSV files for Excel: a BOM so Thai text opens as UTF-8, CRLF lines, RFC 4180 quoting, and a leading ' on text that
// starts with = + - @, tab or CR so a spreadsheet shows it instead of running it as a formula.
const cell = (v: string | number | null | undefined): string => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return String(v);
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const toCsv = (rows: ReadonlyArray<ReadonlyArray<string | number | null | undefined>>): string =>
  '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';

export type PmReportRound = { assigneeId: string; assignee: string; status: 'done' | 'pending'; result: 'pass' | 'fail' | null; onTime: boolean };
export type PmSummaryRow = {
  assigneeId: string;
  assignee: string;
  total: number;
  done: number;
  onTime: number;
  pass: number;
  fail: number;
  pending: number;
  // rounds recorded on or before their due day, as a whole percent of all rounds
  percent: number;
};

export function summarizePm(rounds: ReadonlyArray<PmReportRound>): PmSummaryRow[] {
  const by = new Map<string, PmSummaryRow>();
  for (const r of rounds) {
    const s = by.get(r.assigneeId) ?? { assigneeId: r.assigneeId, assignee: r.assignee, total: 0, done: 0, onTime: 0, pass: 0, fail: 0, pending: 0, percent: 0 };
    s.total++;
    if (r.status === 'done') s.done++;
    else s.pending++;
    if (r.onTime) s.onTime++;
    if (r.result === 'pass') s.pass++;
    if (r.result === 'fail') s.fail++;
    by.set(r.assigneeId, s);
  }
  return [...by.values()].map((s) => ({ ...s, percent: Math.round((s.onTime / s.total) * 100) }));
}
