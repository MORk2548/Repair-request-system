import { z } from 'zod';

const bangkokYearMonth = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit' });

export function bangkokMonthRange(now: Date): { from: string; to: string } {
  const p = Object.fromEntries(bangkokYearMonth.formatToParts(now).map((x) => [x.type, x.value]));
  const lastDay = new Date(Date.UTC(Number(p.year), Number(p.month), 0)).getUTCDate();
  return { from: `${p.year}-${p.month}-01`, to: `${p.year}-${p.month}-${lastDay}` };
}

// today's date in Bangkok as yyyy-MM-dd (UTC+7 all year)
export const bangkokToday = (now: Date): string => new Date(now.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);

// a yyyy-MM-dd day as dd/MM/yyyy in the Buddhist era
export const formatThaiDate = (day: string): string => {
  const [y, m, d] = day.split('-');
  return `${d}/${m}/${Number(y) + 543}`;
};

const isRealDate = (s: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).toISOString().startsWith(s);
};
export const isoDate = z.string('วันที่ไม่ถูกต้อง').refine(isRealDate, 'วันที่ไม่ถูกต้อง');

export const dateRangeSchema = z
  .object({ from: isoDate, to: isoDate })
  .refine((r) => r.from <= r.to, { message: 'วันที่เริ่มต้นต้องไม่เกินวันที่สิ้นสุด', path: ['from'] });
export type DateRange = z.output<typeof dateRangeSchema>;

// created_at bounds for tickets reported on Bangkok days from..to, both included (UTC+7 all year)
export const bangkokDayBounds = (from: string | undefined, to: string | undefined): { gte?: string; lt?: string } => ({
  ...(from && { gte: new Date(`${from}T00:00:00+07:00`).toISOString() }),
  ...(to && { lt: new Date(Date.parse(`${to}T00:00:00+07:00`) + 86_400_000).toISOString() }),
});
