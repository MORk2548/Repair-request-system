import { getInspection, listCategories, listCheckTypes, listPlans } from '@repair/api';
import { PM_EARLY_DAYS, bangkokToday, formatThaiDate, formatThaiDateTime, pmOccurrencesBetween } from '@repair/core';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { InspectionForm } from '../../../../components/InspectionForm';
import { getSession } from '../../../../lib/session';

export default async function InspectPage({ searchParams }: { searchParams: Promise<{ plan?: string; due?: string }> }) {
  const { db, role } = await getSession();
  if (role === 'reporter') redirect('/tickets');
  const { plan: planParam, due = '' } = await searchParams;
  const today = bangkokToday(new Date());
  const [plans, checkTypes, categories] = await Promise.all([listPlans(db, { today }), listCheckTypes(db, { includeInactive: true }), listCategories(db)]);
  const plan = plans.find((p) => p.id === Number(planParam));
  if (!plan || !/^\d{4}-\d{2}-\d{2}$/.test(due)) notFound();
  const isRound = pmOccurrencesBetween(plan, due, due).length === 1;
  const items = checkTypes.find((c) => c.id === plan.checkTypeId)?.items ?? [];
  const saved = await getInspection(db, plan.id, due);
  const tooEarly = due > formatDay(Date.parse(`${today}T00:00:00Z`) + PM_EARLY_DAYS * 86_400_000);

  return (
    <div className="stack">
      <p>
        <Link className="button button-secondary" href="/maintenance">กลับไปที่แผนบำรุงรักษา</Link>
      </p>
      <header className="page-head">
        <div className="eyebrow">ตรวจเช็ค PM</div>
        <h1>{plan.checkTypeName}</h1>
        <p>
          {plan.equipmentLabel} · รอบวันที่ {formatThaiDate(due)} · ผู้รับผิดชอบ {plan.assigneeName}
        </p>
      </header>
      {saved ? (
        <section className="panel stack" aria-labelledby="saved">
          <h2 id="saved">ผลตรวจรอบนี้: {saved.result === 'pass' ? 'ผ่าน' : 'ไม่ผ่าน'}</h2>
          <ol>
            {saved.results.map((r) => (
              <li key={r.item}>
                {r.item}: {r.ok ? 'ผ่าน' : 'ไม่ผ่าน'}
              </li>
            ))}
          </ol>
          {saved.note && <p>หมายเหตุ: {saved.note}</p>}
          <p className="muted">
            บันทึกโดย {saved.inspectorName} เมื่อ {formatThaiDateTime(saved.inspectedAt)}
          </p>
          {saved.ticketId && (
            <p>
              ใบแจ้งซ่อม <Link href={`/tickets/${saved.ticketId}`}>{saved.ticketNo}</Link>
            </p>
          )}
        </section>
      ) : !isRound ? (
        <p className="alert alert-error">วันที่ไม่ตรงกับรอบของแผน</p>
      ) : tooEarly ? (
        <p className="alert alert-warning">บันทึกผลล่วงหน้าได้ไม่เกิน {PM_EARLY_DAYS} วันก่อนวันครบกำหนด</p>
      ) : (
        <InspectionForm planId={plan.id} dueDate={due} items={items} categories={categories} />
      )}
    </div>
  );
}

const formatDay = (t: number) => new Date(t).toISOString().slice(0, 10);
