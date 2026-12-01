import { listTickets } from '@repair/api';
import { FINISHED_STATUSES, OPEN_STATUSES, STATUS_LABELS, TICKET_STATUSES, compareOpenFirst, type TicketStatus } from '@repair/core';
import Link from 'next/link';
import { AwaitingConfirmation } from '../../../components/AwaitingConfirmation';
import { TicketTable } from '../../../components/TicketTable';
import { getSession } from '../../../lib/session';

type Search = { cursor?: string; tab?: string; status?: string };

const TABS = [
  { tab: 'mine', label: 'งานของฉัน' },
  { tab: 'queue', label: 'คิวใบใหม่' },
  { tab: 'history', label: 'ประวัติงาน' },
] as const;

const HEADS = {
  reporter: { eyebrow: 'ระบบแจ้งซ่อม', title: 'ใบแจ้งซ่อมของฉัน', intro: 'ใบแจ้งซ่อมที่คุณส่ง เรียงจากใบล่าสุด' },
  technician: { eyebrow: 'งานช่าง', title: 'ใบแจ้งซ่อม', intro: 'งานที่ได้รับมอบหมาย และใบใหม่ที่รอช่างรับ' },
  admin: { eyebrow: 'ผู้ดูแลระบบ', title: 'ใบแจ้งซ่อม', intro: 'ใบแจ้งซ่อมทั้งหมด กรองตามสถานะได้' },
};

const href = (params: Record<string, string | undefined>) => {
  const query = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => e[1] !== undefined)).toString();
  return query ? `/tickets?${query}` : '/tickets';
};

export default async function TicketsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { cursor, tab: rawTab, status: rawStatus } = await searchParams;
  const { db, user, role } = await getSession();

  const tab = role === 'technician' ? (TABS.find((t) => t.tab === rawTab)?.tab ?? 'mine') : undefined;
  const overdue = role === 'admin' && rawStatus === 'overdue';
  const status = role === 'admin' && TICKET_STATUSES.includes(rawStatus as TicketStatus) ? (rawStatus as TicketStatus) : undefined;
  const filter =
    tab === 'queue'
      ? { status: 'new' as const }
      : tab
        ? { assigneeId: user.id, statuses: tab === 'mine' ? OPEN_STATUSES : FINISHED_STATUSES }
        : overdue
          ? { overdue }
          : status
            ? { status }
            : {};
  const [page, done] = await Promise.all([
    listTickets(db, { ...filter, ...(cursor ? { cursor } : {}) }),
    // RLS gives a reporter only their own tickets
    role === 'reporter' ? listTickets(db, { status: 'done', limit: 50 }) : null,
  ]);
  const { nextCursor } = page;
  const now = new Date();
  // a technician works through open tickets first; ordering applies within the page, paging stays newest first
  const items = tab ? [...page.items].sort(compareOpenFirst(now)) : page.items;
  const keep = { tab, status: overdue ? 'overdue' : status };
  const head = HEADS[role];

  return (
    <>
      <header className="page-head">
        <div className="eyebrow">{head.eyebrow}</div>
        <h1>{head.title}</h1>
        <p>{head.intro}</p>
      </header>
      {done && <AwaitingConfirmation items={done.items} />}
      {tab && (
        <nav className="admin-tabs" aria-label="มุมมองใบแจ้งซ่อม">
          {TABS.map((t) => (
            <Link key={t.tab} href={href({ tab: t.tab })} aria-current={t.tab === tab ? 'page' : undefined}>
              {t.label}
            </Link>
          ))}
        </nav>
      )}
      {role === 'admin' && (
        <nav className="admin-tabs" aria-label="กรองตามสถานะ">
          <Link href="/tickets" aria-current={status || overdue ? undefined : 'page'}>
            ทั้งหมด
          </Link>
          <Link href={href({ status: 'overdue' })} aria-current={overdue ? 'page' : undefined}>
            เกินกำหนด
          </Link>
          {TICKET_STATUSES.map((s) => (
            <Link key={s} href={href({ status: s })} aria-current={s === status ? 'page' : undefined}>
              {STATUS_LABELS[s]}
            </Link>
          ))}
        </nav>
      )}
      <TicketTable
        items={items}
        now={now}
        empty={
          tab === 'mine' ? (
            <>
              <p>ไม่มีงานค้างที่มอบหมายให้คุณ</p>
              <Link href={href({ tab: 'queue' })}>ดูคิวใบใหม่ที่รอช่างรับ</Link>
            </>
          ) : tab === 'queue' ? (
            <p>ไม่มีใบใหม่รอรับงาน</p>
          ) : tab === 'history' ? (
            <p>ยังไม่มีงานที่จบแล้ว</p>
          ) : overdue ? (
            <p>ไม่มีใบที่รอรับงานเกิน 1 วัน</p>
          ) : status ? (
            <p>ไม่มีใบแจ้งซ่อมในสถานะ "{STATUS_LABELS[status]}"</p>
          ) : (
            <>
              <p>ยังไม่มีใบแจ้งซ่อม</p>
              <Link className="button" href="/tickets/new">
                แจ้งซ่อมใบแรก
              </Link>
            </>
          )
        }
      />
      {(cursor || nextCursor) && (
        <nav className="pager" aria-label="หน้า">
          {cursor && <Link href={href(keep)}>หน้าแรก</Link>}
          {nextCursor && <Link href={href({ ...keep, cursor: nextCursor })}>ถัดไป</Link>}
        </nav>
      )}
    </>
  );
}
