import Link from 'next/link';
import { getDashboard, getJobHealth, listTickets } from '@repair/api';
import { OPEN_STATUSES, compareOpenFirst, thaiMonthLabel } from '@repair/core';
import { CategoryDonut } from '../../../components/CategoryDonut';
import { CountTable } from '../../../components/CountTable';
import { JobHealthAlert } from '../../../components/JobHealthAlert';
import { MonthBars } from '../../../components/MonthBars';
import { TicketTable } from '../../../components/TicketTable';
import { getSession } from '../../../lib/session';

const WRENCH =
  'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z';

export default async function DashboardPage() {
  const { db, role } = await getSession();
  const now = new Date();
  // shortcut: ranks the 50 newest open tickets plus the 5 oldest overdue ones; an older urgent ticket can be missed, page through /tickets if that matters
  const [d, open, overdue, jobs] = await Promise.all([
    getDashboard(db),
    listTickets(db, { statuses: OPEN_STATUSES, limit: 50 }),
    listTickets(db, { overdue: true, limit: 5 }),
    role === 'admin' ? getJobHealth(db) : null,
  ]);
  const seen = new Set(open.items.map((t) => t.id));
  const urgent = [...open.items, ...overdue.items.filter((t) => !seen.has(t.id))].sort(compareOpenFirst(now)).slice(0, 5);
  const months = d.monthly.map((m) => ({ key: m.month, label: thaiMonthLabel(m.month), count: m.count }));
  const cards = [
    { label: 'ทั้งหมด', value: d.total, tone: 'blue', icon: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01' },
    { label: 'รอรับงาน', value: d.waiting, tone: 'amber', icon: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z' },
    { label: 'กำลังซ่อม', value: d.inProgress, tone: 'violet', icon: WRENCH },
    { label: 'เสร็จสิ้น', value: d.completed, tone: 'green', icon: 'M5 12.5 9.2 17 19 7' },
  ];
  return (
    <div className="stack">
      <header className="page-head">
        <div className="eyebrow">ภาพรวม</div>
        <h1>ภาพรวมงานซ่อม</h1>
        <p>{role === 'reporter' ? 'นับเฉพาะใบแจ้งซ่อมของคุณ' : 'นับใบแจ้งซ่อมทั้งหมดที่คุณเห็นได้'} รอรับงานคือใบใหม่และใบที่มอบหมายแล้ว เสร็จสิ้นคือแก้ไขเสร็จและปิดงานแล้ว</p>
      </header>
      {jobs && <JobHealthAlert runs={jobs} now={now} />}
      <ul className="stat-cards" aria-label="สรุปจำนวนใบแจ้งซ่อม">
        {cards.map((c) => (
          <li key={c.label} className="panel stat-card">
            <span className="stat-top">
              <span className="stat-label">{c.label}</span>
              <span className={`stat-icon ${c.tone}`} aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none">
                  <path d={c.icon} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
            </span>
            <strong className="stat-value">{c.value}</strong>
          </li>
        ))}
      </ul>
      <div className="dash-grid">
        <section className="panel dash-panel" aria-labelledby="by-category">
          <h2 id="by-category">งานซ่อมตามหมวดหมู่</h2>
          <p className="dash-sub">สัดส่วนใบแจ้งซ่อมทั้งหมด</p>
          {d.byCategory.length === 0 ? <p className="empty">ยังไม่มีใบแจ้งซ่อม</p> : <CategoryDonut slices={d.byCategory} />}
        </section>
        <section className="panel dash-panel" aria-labelledby="by-month">
          <h2 id="by-month">แนวโน้มงานซ่อม</h2>
          <p className="dash-sub">จำนวนใบแจ้งซ่อมย้อนหลัง 6 เดือน</p>
          <MonthBars months={months} />
          <div className="visually-hidden">
            <CountTable caption="จำนวนใบแจ้งซ่อมตามเดือนที่แจ้ง" heading="เดือน" total={months.reduce((n, m) => n + m.count, 0)} rows={months} />
          </div>
        </section>
      </div>
      <section className="stack" aria-labelledby="urgent">
        <div className="dash-head">
          <div>
            <h2 id="urgent">งานค้างที่ควรจัดการก่อน</h2>
            <p className="dash-sub">งานเกินกำหนด งานด่วน และงานเก่าแสดงก่อน</p>
          </div>
          <Link href="/tickets" className="button button-secondary">
            ดูทั้งหมด <span aria-hidden="true">→</span>
          </Link>
        </div>
        <TicketTable items={urgent} now={now} empty={<p>ไม่มีงานค้าง</p>} />
      </section>
    </div>
  );
}
