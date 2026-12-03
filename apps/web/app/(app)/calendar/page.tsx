import { getCalendar, listBranches } from '@repair/api';
import {
  CALENDAR_VIEWS,
  CALENDAR_VIEW_LABELS,
  STATUS_LABELS,
  TICKET_STATUSES,
  bangkokToday,
  calendarRange,
  formatThaiDate,
  monthGrid,
  overdueLabel,
  shiftAnchor,
  weekDays,
  type CalendarView,
  type TicketStatus,
} from '@repair/core';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSession } from '../../../lib/session';

type Search = { view?: string; date?: string; q?: string; branch?: string; status?: string; assignee?: string; f?: string; t?: string; p?: string; w?: string };

const WEEKDAYS = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
const PM_LABELS = { done: 'ตรวจแล้ว', overdue: 'เกินกำหนด', due: 'ยังไม่ถึงกำหนด' } as const;

export default async function CalendarPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { db, role } = await getSession();
  if (role === 'reporter') redirect('/tickets');
  const sp = await searchParams;
  const today = bangkokToday(new Date());
  const view: CalendarView = CALENDAR_VIEWS.includes(sp.view as CalendarView) ? (sp.view as CalendarView) : 'month';
  const anchor = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? '') ? sp.date! : today;
  // the filter form sends f=1; without it every layer is on
  const layer = (v: string | undefined) => !sp.f || v === '1';
  const layers = { tickets: layer(sp.t), pm: layer(sp.p), warranty: layer(sp.w) };
  const range = calendarRange(view, anchor);
  const [data, branches] = await Promise.all([getCalendar(db, range), listBranches(db)]);

  const q = (sp.q ?? '').trim().toLowerCase();
  const branch = sp.branch ? Number(sp.branch) : null;
  const status = TICKET_STATUSES.includes(sp.status as TicketStatus) ? (sp.status as TicketStatus) : null;
  const hit = (...texts: string[]) => !q || texts.some((t) => t.toLowerCase().includes(q));
  const inBranch = (b: number | null) => branch === null || b === branch;
  const tickets = layers.tickets
    ? data.tickets.filter((t) => hit(t.ticketNo, t.title) && inBranch(t.branchId) && (!status || t.status === status))
    : [];
  const pm = layers.pm ? data.pm.filter((p) => hit(p.equipmentLabel, p.checkType) && inBranch(p.branchId) && (!sp.assignee || p.assigneeId === sp.assignee)) : [];
  const warranties = layers.warranty ? data.warranties.filter((w) => hit(w.assetTag, w.name) && inBranch(w.branchId)) : [];
  const assignees = [...new Map(data.pm.map((p) => [p.assigneeId, p.assigneeName])).entries()];

  const keep = { view, q: sp.q, branch: sp.branch, status: sp.status, assignee: sp.assignee, f: sp.f, t: sp.t, p: sp.p, w: sp.w };
  const href = (over: Record<string, string | undefined>) => {
    const params = new URLSearchParams(Object.entries({ ...keep, ...over }).filter((e): e is [string, string] => !!e[1]));
    return `/calendar?${params}`;
  };
  const now = new Date();

  // a grid cell shows the first few items of a day; the list view has them all
  const GRID_LIMIT = 4;
  const dayItems = (d: string, limit = Infinity) => {
    const items = dayItemList(d);
    return (
      <ul className="cal-items">
        {items.slice(0, limit)}
        {items.length > limit && (
          <li>
            <Link className="cal-more" href={href({ view: 'list', date: d })}>
              +{items.length - limit} รายการ
            </Link>
          </li>
        )}
      </ul>
    );
  };
  const dayItemList = (d: string) => [
      ...tickets
        .filter((t) => t.day === d)
        .map((t) => {
          const late = overdueLabel(t, now);
          return (
            <li key={t.id}>
              <Link className={`cal-item ${late ? 'cal-late' : t.scheduledOn ? 'cal-scheduled' : `status-${t.status}`}`} href={`/tickets/${t.id}`}>
                {t.scheduledOn && 'นัดซ่อม '}
                {t.ticketNo} {t.title}
                <span className="visually-hidden"> ({late ?? STATUS_LABELS[t.status]})</span>
              </Link>
            </li>
          );
        }),
      ...pm
        .filter((p) => p.dueDate === d)
        .map((p) => (
          <li key={`${p.planId}-${p.dueDate}`}>
            <Link className={`cal-item cal-pm-${p.status}`} href={`/maintenance/inspect?plan=${p.planId}&due=${p.dueDate}`}>
              PM {p.checkType} · {p.equipmentLabel}
              <span className="visually-hidden"> ({PM_LABELS[p.status]})</span>
            </Link>
          </li>
        )),
      ...warranties
        .filter((w) => w.day === d)
        .map((w) => (
          <li key={`w-${w.equipmentId}`}>
            <Link className="cal-item cal-warranty" href={`/equipment/${w.equipmentId}`}>
              หมดประกัน {w.assetTag} {w.name}
            </Link>
          </li>
        )),
  ];

  const grid = (weeks: string[][]) => (
    <div className="cal-scroll">
      <table className="calendar">
        <caption className="visually-hidden">ปฏิทินงาน {formatThaiDate(range.from)} ถึง {formatThaiDate(range.to)}</caption>
        <thead>
          <tr>
            {WEEKDAYS.map((w) => (
              <th key={w} scope="col">
                {w}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]}>
              {week.map((d) => (
                <td key={d} className={[d.slice(0, 7) !== anchor.slice(0, 7) && view === 'month' ? 'cal-other' : '', d === today ? 'cal-today' : ''].join(' ').trim() || undefined}>
                  <div className="cal-day" aria-label={formatThaiDate(d)}>
                    {Number(d.slice(8))}
                  </div>
                  {dayItems(d, GRID_LIMIT)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const listDays = [...new Set([...tickets.map((t) => t.day), ...pm.map((p) => p.dueDate), ...warranties.map((w) => w.day)])].sort();

  return (
    <div className="stack">
      <header className="page-head">
        <div className="eyebrow">{role === 'admin' ? 'ผู้ดูแลระบบ' : 'งานช่าง'}</div>
        <h1>ปฏิทินงาน</h1>
        <p>งานซ่อมตามวันนัดเข้าซ่อม (ใบที่ยังไม่นัดอยู่ที่วันที่แจ้ง) รอบตรวจเช็ค PM ตามวันครบกำหนด{role === 'technician' ? ' (เฉพาะแผนของคุณ)' : ''} และวันหมดประกันของอุปกรณ์</p>
      </header>

      <form className="panel cal-filters" method="get" aria-label="กรองปฏิทิน">
        <input type="hidden" name="view" value={view} />
        <input type="hidden" name="date" value={anchor} />
        <input type="hidden" name="f" value="1" />
        <fieldset className="cal-layers">
          <legend>แสดง</legend>
          <label className="choice">
            <input type="checkbox" name="t" value="1" defaultChecked={layers.tickets} /> งานซ่อม
          </label>
          <label className="choice">
            <input type="checkbox" name="p" value="1" defaultChecked={layers.pm} /> ตรวจเช็ค PM
          </label>
          <label className="choice">
            <input type="checkbox" name="w" value="1" defaultChecked={layers.warranty} /> วันหมดประกัน
          </label>
        </fieldset>
        <div className="field">
          <label htmlFor="q">ค้นหา</label>
          <input id="q" name="q" defaultValue={sp.q ?? ''} placeholder="เลขที่ใบ อุปกรณ์ หรือหัวข้อ" />
        </div>
        {branches.length > 0 && (
          <div className="field">
            <label htmlFor="branch">สาขา</label>
            <select id="branch" name="branch" defaultValue={sp.branch ?? ''}>
              <option value="">ทั้งหมด</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="field">
          <label htmlFor="status">สถานะงานซ่อม</label>
          <select id="status" name="status" defaultValue={sp.status ?? ''}>
            <option value="">ทั้งหมด</option>
            {TICKET_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </div>
        {role === 'admin' && (
          <div className="field">
            <label htmlFor="assignee">ผู้รับผิดชอบ PM</label>
            <select id="assignee" name="assignee" defaultValue={sp.assignee ?? ''}>
              <option value="">ทั้งหมด</option>
              {assignees.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </div>
        )}
        <button type="submit" className="button">
          แสดงผล
        </button>
      </form>

      <section className="cal-board" aria-labelledby="cal-range">
        <div className="cal-toolbar">
          <h2 id="cal-range">
            {formatThaiDate(range.from)} – {formatThaiDate(range.to)}
          </h2>
          <nav className="cal-step" aria-label="เลื่อนช่วงเวลา">
            <Link href={href({ date: shiftAnchor(view, anchor, -1) })}>‹ ก่อนหน้า</Link>
            <Link href={href({ date: today })}>วันนี้</Link>
            <Link href={href({ date: shiftAnchor(view, anchor, 1) })}>ถัดไป ›</Link>
          </nav>
          <span className="cal-step" role="group" aria-label="มุมมอง">
            {CALENDAR_VIEWS.map((v) => (
              <Link key={v} href={href({ view: v, date: anchor })} aria-current={v === view ? 'page' : undefined}>
                {CALENDAR_VIEW_LABELS[v]}
              </Link>
            ))}
          </span>
        </div>

        {view === 'month' && grid(monthGrid(anchor))}
        {view === 'week' && grid([weekDays(anchor)])}
        {view === 'list' &&
          (listDays.length === 0 ? (
            <p className="cal-empty">ไม่มีรายการในช่วงนี้</p>
          ) : (
            <ol className="cal-list">
              {listDays.map((d) => (
                <li key={d}>
                  <h3 className={d === today ? 'cal-today' : undefined}>{formatThaiDate(d)}</h3>
                  {dayItems(d)}
                </li>
              ))}
            </ol>
          ))}

        <ul className="cal-legend" aria-label="คำอธิบายสี">
          <li><span className="cal-item cal-scheduled">นัดซ่อม</span></li>
          <li><span className="cal-item cal-late">รอรับงานเกิน 1 วัน</span></li>
          <li><span className="cal-item cal-pm-overdue">PM เกินกำหนด</span></li>
          <li><span className="cal-item cal-pm-due">PM ยังไม่ถึงกำหนด</span></li>
          <li><span className="cal-item cal-pm-done">PM ตรวจแล้ว</span></li>
          <li><span className="cal-item cal-warranty">วันหมดประกัน</span></li>
        </ul>
      </section>
    </div>
  );
}

