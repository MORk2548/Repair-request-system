import { listBranches, listCategories, listTickets } from '@repair/api';
import {
  FINISHED_STATUSES,
  OPEN_STATUSES,
  OPEN_WORK_LIMIT,
  STATUS_LABELS,
  TICKET_STATUSES,
  openWorkPage,
  parseRowId,
  ticketSearchSchema,
  type TicketSearch,
  type TicketStatus,
} from '@repair/core';
import Link from 'next/link';
import { AwaitingConfirmation } from '../../../components/AwaitingConfirmation';
import { TicketTable } from '../../../components/TicketTable';
import { getSession } from '../../../lib/session';

type Search = { cursor?: string; page?: string; tab?: string; status?: string; q?: string; from?: string; to?: string; category?: string; branch?: string };

const TABS = [
  { tab: 'mine', label: 'งานของฉัน' },
  { tab: 'queue', label: 'คิวใบใหม่' },
  { tab: 'history', label: 'ประวัติงาน' },
] as const;

const HEADS = {
  reporter: { eyebrow: 'ระบบแจ้งซ่อม', title: 'ใบแจ้งซ่อมของฉัน', intro: 'ใบแจ้งซ่อมที่คุณส่ง เรียงจากใบล่าสุด' },
  technician: { eyebrow: 'งานช่าง', title: 'ใบแจ้งซ่อม', intro: 'งานที่ได้รับมอบหมาย และใบใหม่ที่รอช่างรับ' },
  admin: { eyebrow: 'ผู้ดูแลระบบ', title: 'ใบแจ้งซ่อม', intro: 'ใบแจ้งซ่อมทั้งหมด ค้นหาและกรองตามสถานะ หมวด สาขา และวันที่แจ้งได้' },
};

const href = (params: Record<string, string | undefined>) => {
  const query = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => e[1] !== undefined)).toString();
  return query ? `/tickets?${query}` : '/tickets';
};

export default async function TicketsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { cursor, page: rawPage, tab: rawTab, status: rawStatus, ...raw } = await searchParams;
  const { db, user, role } = await getSession();
  // everyone searches by number or title; only an admin, who sees every ticket, gets the other filters
  const parsed = ticketSearchSchema.safeParse(
    role === 'admin' ? { q: raw.q, from: raw.from, to: raw.to, categoryId: raw.category, branchId: raw.branch } : { q: raw.q },
  );
  const search: TicketSearch = parsed.success ? parsed.data : {};
  const searchError = parsed.success ? null : (parsed.error.issues[0]?.message ?? 'ตัวกรองไม่ถูกต้อง');
  const searching = Object.values(search).some((v) => v !== undefined);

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
  // a technician's open work is ordered as a whole and paged with ?page=; everything else pages newest first by cursor
  const openTab = tab === 'mine' || tab === 'queue';
  const [list, done, categories, branches] = await Promise.all([
    // shortcut: open work past OPEN_WORK_LIMIT tickets is left out; order in SQL if one queue ever grows that large
    listTickets(db, { ...filter, ...search, ...(openTab ? { limit: OPEN_WORK_LIMIT } : cursor ? { cursor } : {}) }),
    // RLS gives a reporter only their own tickets
    role === 'reporter' ? listTickets(db, { status: 'done', limit: 50 }) : null,
    role === 'admin' ? listCategories(db, { includeInactive: true }) : [],
    role === 'admin' ? listBranches(db, { includeInactive: true }) : [],
  ]);
  const now = new Date();
  const open = openTab ? openWorkPage(list.items, now, parseRowId(rawPage)) : null;
  const items = open ? open.items : list.items;
  const nextCursor = open ? null : list.nextCursor;
  const keep = {
    tab,
    status: overdue ? 'overdue' : status,
    q: search.q,
    from: search.from,
    to: search.to,
    category: search.categoryId?.toString(),
    branch: search.branchId?.toString(),
  };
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
            <Link key={t.tab} href={href({ tab: t.tab, q: search.q })} aria-current={t.tab === tab ? 'page' : undefined}>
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
      <form method="get" className="panel no-print" role="search" aria-label="ค้นหาใบแจ้งซ่อม">
        {keep.tab && <input type="hidden" name="tab" value={keep.tab} />}
        {keep.status && <input type="hidden" name="status" value={keep.status} />}
        <div className="row">
          <div className="field">
            <label htmlFor="q">ค้นหา</label>
            <input id="q" name="q" type="search" defaultValue={search.q ?? ''} placeholder="เลขใบหรือหัวข้อ" maxLength={100} />
          </div>
          {role === 'admin' && (
            <>
              <div className="field">
                <label htmlFor="category">หมวดหมู่</label>
                <select id="category" name="category" defaultValue={search.categoryId ?? ''}>
                  <option value="">ทุกหมวด</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              {branches.length > 0 && (
                <div className="field">
                  <label htmlFor="branch">สาขา</label>
                  <select id="branch" name="branch" defaultValue={search.branchId ?? ''}>
                    <option value="">ทุกสาขา</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="field">
                <label htmlFor="from">แจ้งตั้งแต่วันที่</label>
                <input id="from" name="from" type="date" defaultValue={search.from ?? ''} />
              </div>
              <div className="field">
                <label htmlFor="to">ถึงวันที่</label>
                <input id="to" name="to" type="date" defaultValue={search.to ?? ''} />
              </div>
            </>
          )}
        </div>
        {searchError && (
          <p role="alert" className="alert alert-error">
            {searchError} จึงแสดงทั้งหมดโดยไม่กรอง
          </p>
        )}
        <div className="actions">
          <button type="submit" className="button">
            ค้นหา
          </button>
          {searching && (
            <Link className="button button-secondary" href={href({ tab: keep.tab, status: keep.status })}>
              ล้างการค้นหา
            </Link>
          )}
        </div>
      </form>
      <TicketTable
        items={items}
        now={now}
        empty={
          searching ? (
            <p>ไม่พบใบแจ้งซ่อมที่ตรงกับการค้นหา</p>
          ) : tab === 'mine' ? (
            <>
              <p>ไม่มีงานค้างที่มอบหมายให้คุณ</p>
              <Link className="button button-secondary" href={href({ tab: 'queue' })}>ดูคิวใบใหม่ที่รอช่างรับ</Link>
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
      {open && open.pages > 1 && (
        <nav className="pager" aria-label="หน้า">
          {open.page > 1 && (
            <Link className="button button-secondary" href={href({ ...keep, page: open.page > 2 ? String(open.page - 1) : undefined })}>
              ก่อนหน้า
            </Link>
          )}
          <span>
            หน้า {open.page} จาก {open.pages}
          </span>
          {open.page < open.pages && (
            <Link className="button button-secondary" href={href({ ...keep, page: String(open.page + 1) })}>
              ถัดไป
            </Link>
          )}
        </nav>
      )}
      {!open && (cursor || nextCursor) && (
        <nav className="pager" aria-label="หน้า">
          {cursor && <Link className="button button-secondary" href={href(keep)}>หน้าแรก</Link>}
          {nextCursor && <Link className="button button-secondary" href={href({ ...keep, cursor: nextCursor })}>ถัดไป</Link>}
        </nav>
      )}
    </>
  );
}
