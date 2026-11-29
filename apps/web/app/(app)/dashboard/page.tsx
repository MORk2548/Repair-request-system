import { getDashboard } from '@repair/api';
import { thaiMonthLabel } from '@repair/core';
import { CountTable } from '../../../components/CountTable';
import { getSession } from '../../../lib/session';

export default async function DashboardPage() {
  const { db, role } = await getSession();
  const d = await getDashboard(db);
  const cards = [
    { label: 'ทั้งหมด', value: d.total },
    { label: 'รอรับงาน', value: d.waiting },
    { label: 'กำลังซ่อม', value: d.inProgress },
    { label: 'เสร็จสิ้น', value: d.completed },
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
            <span className="stat-label">{c.label}</span>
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
