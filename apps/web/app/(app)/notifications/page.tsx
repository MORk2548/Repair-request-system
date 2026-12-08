import { countUnread, listNotifications } from '@repair/api';
import Link from 'next/link';
import { NotificationList } from '../../../components/NotificationList';
import { getSession } from '../../../lib/session';

const PAGE = 20;
const FILTERS = { unread: 'ยังไม่อ่าน', all: 'ทั้งหมด' } as const;
type Filter = keyof typeof FILTERS;

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ filter?: string; before?: string }> }) {
  const { db } = await getSession();
  const params = await searchParams;
  // a number past what JavaScript holds exactly would reach the bigint column changed or out of range
  const before = /^\d+$/.test(params.before ?? '') && Number.isSafeInteger(Number(params.before)) ? Number(params.before) : undefined;
  // with nothing to read, opening on an empty "unread" tab would hide the history
  const filter: Filter = params.filter === 'unread' || params.filter === 'all' ? params.filter : (await countUnread(db)) > 0 ? 'unread' : 'all';
  const { items, nextCursor } = await listNotifications(db, { limit: PAGE, before, unreadOnly: filter === 'unread' });

  return (
    <>
      <header className="page-head">
        <div className="eyebrow">ระบบแจ้งซ่อม</div>
        <h1>การแจ้งเตือน</h1>
        <p>ความเคลื่อนไหวของใบแจ้งซ่อมที่เกี่ยวกับคุณ รวมเป็นแถวละใบงาน</p>
      </header>
      <nav className="admin-tabs" aria-label="กรองการแจ้งเตือน">
        {(Object.keys(FILTERS) as Filter[]).map((f) => (
          <Link key={f} href={`/notifications?filter=${f}`} aria-current={f === filter ? 'page' : undefined}>
            {FILTERS[f]}
          </Link>
        ))}
      </nav>
      <NotificationList
        items={items}
        now={new Date().toISOString()}
        empty={filter === 'unread' ? 'ไม่มีการแจ้งเตือนที่ยังไม่อ่าน' : 'ยังไม่มีการแจ้งเตือน'}
      />
      {(before !== undefined || nextCursor) && (
        <nav className="pager" aria-label="หน้า">
          {before !== undefined && (
            <Link className="button button-secondary" href={`/notifications?filter=${filter}`}>
              ล่าสุด
            </Link>
          )}
          {nextCursor && (
            <Link className="button button-secondary" href={`/notifications?filter=${filter}&before=${nextCursor}`}>
              เก่ากว่า
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
