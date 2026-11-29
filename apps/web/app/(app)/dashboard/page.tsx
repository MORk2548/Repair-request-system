import { getDashboard } from '@repair/api';
import { thaiMonthLabel } from '@repair/core';
import { CountTable } from '../../../components/CountTable';
import { getSession } from '../../../lib/session';

const WRENCH =
  'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z';

export default async function DashboardPage() {
  const { db, role } = await getSession();
  const d = await getDashboard(db);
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
      <section className="stack" aria-labelledby="by-month">
        <h2 id="by-month">ใบแจ้งซ่อมรายเดือน (6 เดือนล่าสุด)</h2>
        <CountTable
          caption="จำนวนใบแจ้งซ่อมตามเดือนที่แจ้ง"
          heading="เดือน"
          total={d.monthly.reduce((n, m) => n + m.count, 0)}
          rows={d.monthly.map((m) => ({ key: m.month, label: thaiMonthLabel(m.month), count: m.count }))}
        />
      </section>
      <section className="stack" aria-labelledby="by-category">
        <h2 id="by-category">ตามหมวดหมู่</h2>
        {d.byCategory.length === 0 ? (
          <div className="panel empty">
            <p>ยังไม่มีใบแจ้งซ่อม</p>
          </div>
        ) : (
          <CountTable
            caption="จำนวนใบแจ้งซ่อมตามหมวดหมู่"
            heading="หมวดหมู่"
            total={d.total}
            sorted
            rows={d.byCategory.map((c) => ({ key: c.name, label: c.name, count: c.count, color: c.color }))}
          />
        )}
      </section>
    </div>
  );
}
