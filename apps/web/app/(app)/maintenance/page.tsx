import { adminListUsers, listCheckTypes, listEquipment, listPlans, listTechnicians } from '@repair/api';
import { bangkokToday } from '@repair/core';
import { redirect } from 'next/navigation';
import { CheckTypeForm, CheckTypeRow, PlanForm, PlanRow, type Person } from '../../../components/Maintenance';
import { Modal } from '../../../components/Modal';
import { getSession } from '../../../lib/session';

export default async function MaintenancePage() {
  const { db, role } = await getSession();
  if (role === 'reporter') redirect('/tickets');
  const isAdmin = role === 'admin';
  const [checkTypes, plans, equipment, people] = await Promise.all([
    listCheckTypes(db, { includeInactive: true }),
    listPlans(db, { today: bangkokToday(new Date()) }),
    isAdmin ? listEquipment(db, { includeInactive: true }) : [],
    isAdmin
      ? adminListUsers(db).then((users) =>
          users.filter((u) => u.isActive && u.role !== 'reporter').map((u): Person => ({ id: u.id, displayName: u.displayName })),
        )
      : listTechnicians(db),
  ]);
  const lookups = { equipment, checkTypes, people };

  return (
    <div className="stack">
      <header className="page-head">
        <div className="eyebrow">{isAdmin ? 'ผู้ดูแลระบบ' : 'งานช่าง'}</div>
        <h1>แผนบำรุงรักษา (PM)</h1>
        <p>
          {isAdmin
            ? 'กำหนดประเภทการตรวจเช็คและแผนตรวจตามรอบของอุปกรณ์ แผนไม่ถูกลบ ให้พักแผนแทนเพื่อเก็บประวัติการตรวจ'
            : 'แผนตรวจเช็คที่คุณรับผิดชอบ บันทึกผลได้จากเมนูปฏิทินงาน'}
        </p>
      </header>

      <section className="stack" aria-labelledby="plans">
        <div className="row between">
          <h2 id="plans">แผน PM</h2>
          {isAdmin && (
            <Modal label="เพิ่มแผน PM" title="เพิ่มแผน PM" description="กำหนดอุปกรณ์ ประเภทการตรวจเช็ค ผู้รับผิดชอบ และรอบการตรวจ">
              <PlanForm {...lookups} />
            </Modal>
          )}
        </div>
        {plans.length === 0 ? (
          <div className="panel empty">
            <p>{isAdmin ? 'ยังไม่มีแผน PM' : 'ยังไม่มีแผนที่คุณรับผิดชอบ'}</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>อุปกรณ์</th>
                  <th>ประเภทการตรวจ</th>
                  <th>ผู้รับผิดชอบ</th>
                  <th>ความถี่</th>
                  <th>รอบถัดไป</th>
                  <th>สถานะ</th>
                  <th>
                    <span className="visually-hidden">จัดการ</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {plans.map((p) => (
                  <PlanRow key={p.id} plan={p} canEdit={isAdmin} {...lookups} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="stack" aria-labelledby="check-types">
        <h2 id="check-types">ประเภทการตรวจเช็ค</h2>
        {isAdmin && (
          <div className="panel">
            <CheckTypeForm />
          </div>
        )}
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ชื่อ</th>
                <th>รายการตรวจ</th>
                <th>สถานะ</th>
                <th>
                  <span className="visually-hidden">จัดการ</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {checkTypes.map((c) => (
                <CheckTypeRow key={c.id} item={c} canEdit={isAdmin} />
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
