import { listBranches, listDepartments, listEquipment, listEquipmentTypes } from '@repair/api';
import { EQUIPMENT_STATUSES, EQUIPMENT_STATUS_LABELS, type EquipmentStatus } from '@repair/core';
import { redirect } from 'next/navigation';
import { EquipmentImport } from '../../../components/EquipmentImport';
import { EquipmentForm, EquipmentRow } from '../../../components/EquipmentRow';
import { getSession } from '../../../lib/session';

type Search = { q?: string; type?: string; status?: string; branch?: string };

export default async function EquipmentPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { db, role } = await getSession();
  if (role === 'reporter') redirect('/tickets');
  const { q = '', type = '', status = '', branch = '' } = await searchParams;
  const [all, departments, branches, types] = await Promise.all([
    listEquipment(db, { includeInactive: true }),
    listDepartments(db, { includeInactive: true }),
    listBranches(db, { includeInactive: true }),
    listEquipmentTypes(db, { includeInactive: true }),
  ]);
  const text = q.trim().toLowerCase();
  const items = all.filter(
    (e) =>
      (!text || [e.assetTag, e.name, e.serialNo, e.hostName, e.brand, e.model, e.userName].some((v) => v?.toLowerCase().includes(text))) &&
      (!type || e.typeId === Number(type)) &&
      (!status || e.status === status) &&
      (!branch || e.branchId === Number(branch)),
  );
  const canEditAll = role === 'admin';
  const lookups = { departments, branches, types };

  return (
    <div className="stack">
      <header className="page-head">
        <div className="eyebrow">{canEditAll ? 'ผู้ดูแลระบบ' : 'งานช่าง'}</div>
        <h1>ทะเบียนทรัพย์สิน</h1>
        <p>
          {canEditAll
            ? 'เพิ่ม แก้ไข และลบอุปกรณ์ที่ลงทะเบียนผิด อุปกรณ์ที่มีใบแจ้งซ่อมหรือแผน PM แล้วลบไม่ได้ ให้เปลี่ยนสถานะเป็น "ปลดระวาง" แทน'
            : 'ช่างเพิ่มอุปกรณ์ใหม่ได้ และแก้ไขได้เฉพาะสถานที่ ผู้ถือครอง แผนก และหมายเหตุ'}{' '}
          สถานะ "กำลังซ่อม" และ "ใช้งาน" เปลี่ยนเองตามใบแจ้งซ่อม ส่วน "ชำรุด" และ "ปลดระวาง" ไม่ถูกเปลี่ยนอัตโนมัติ
        </p>
      </header>
      <details className="panel">
        <summary>เพิ่มอุปกรณ์</summary>
        <EquipmentForm {...lookups} />
      </details>
      {canEditAll && (
        <div className="panel">
          <EquipmentImport />
        </div>
      )}
      <form className="panel row" method="get" aria-label="ค้นหาอุปกรณ์">
        <div className="field">
          <label htmlFor="q">ค้นหา</label>
          <input id="q" name="q" defaultValue={q} placeholder="รหัส ชื่อ SN ชื่อเครื่อง ยี่ห้อ หรือผู้ใช้งาน" />
        </div>
        <div className="field">
          <label htmlFor="type">ประเภท</label>
          <select id="type" name="type" defaultValue={type}>
            <option value="">ทั้งหมด</option>
            {types.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="status">สถานะ</label>
          <select id="status" name="status" defaultValue={status}>
            <option value="">ทั้งหมด</option>
            {EQUIPMENT_STATUSES.map((s: EquipmentStatus) => (
              <option key={s} value={s}>
                {EQUIPMENT_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </div>
        {branches.length > 0 && (
          <div className="field">
            <label htmlFor="branch">สาขา</label>
            <select id="branch" name="branch" defaultValue={branch}>
              <option value="">ทั้งหมด</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="actions">
          <button type="submit" className="button">
            ค้นหา
          </button>
        </div>
      </form>
      <p className="muted" role="status">
        พบ {items.length} จาก {all.length} รายการ
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>รหัสทรัพย์สิน</th>
              <th>ชื่อ</th>
              <th>ประเภท</th>
              <th>ยี่ห้อ รุ่น</th>
              <th>SN</th>
              <th>ผู้ใช้งาน</th>
              <th>สถานที่</th>
              <th>สถานะ</th>
              <th>
                <span className="visually-hidden">จัดการ</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((e) => (
              <EquipmentRow key={e.id} equipment={e} canEditAll={canEditAll} {...lookups} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
