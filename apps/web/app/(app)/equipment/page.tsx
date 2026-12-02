import { listBranches, listDepartments, listEquipment, listEquipmentTypes } from '@repair/api';
import { EQUIPMENT_STATUSES, EQUIPMENT_STATUS_LABELS, type EquipmentStatus } from '@repair/core';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { EquipmentImport } from '../../../components/EquipmentImport';
import { EquipmentForm, EquipmentRow } from '../../../components/EquipmentRow';
import { Modal } from '../../../components/Modal';
import { filterEquipment, isFiltered, type EquipmentSearch } from '../../../lib/directory';
import { getSession } from '../../../lib/session';

export default async function EquipmentPage({ searchParams }: { searchParams: Promise<EquipmentSearch> }) {
  const { db, role } = await getSession();
  if (role === 'reporter') redirect('/tickets');
  const search = await searchParams;
  const { q = '', type = '', status = '', branch = '', department = '' } = search;
  const [all, departments, branches, types] = await Promise.all([
    listEquipment(db, { includeInactive: true }),
    listDepartments(db, { includeInactive: true }),
    listBranches(db, { includeInactive: true }),
    listEquipmentTypes(db, { includeInactive: true }),
  ]);
  const items = filterEquipment(all, search);
  const canEditAll = role === 'admin';
  const lookups = { departments, branches, types };

  return (
    <div className="stack">
      <header className="page-head page-head-action">
        <div>
          <div className="eyebrow">{canEditAll ? 'ผู้ดูแลระบบ' : 'งานช่าง'}</div>
          <h1>ทะเบียนทรัพย์สิน</h1>
          <p>
            {canEditAll
              ? 'เพิ่ม แก้ไข และลบอุปกรณ์ที่ลงทะเบียนผิด อุปกรณ์ที่มีใบแจ้งซ่อมหรือแผน PM แล้วลบไม่ได้ ให้เปลี่ยนสถานะเป็น "ปลดระวาง" แทน'
              : 'ช่างเพิ่มอุปกรณ์ใหม่ได้ และแก้ไขได้เฉพาะสถานที่ ผู้ถือครอง แผนก และหมายเหตุ'}{' '}
            สถานะ "กำลังซ่อม" และ "ใช้งาน" เปลี่ยนเองตามใบแจ้งซ่อม ส่วน "ชำรุด" และ "ปลดระวาง" ไม่ถูกเปลี่ยนอัตโนมัติ
          </p>
        </div>
        <div className="head-buttons">
          {canEditAll && (
            <Modal label="นำเข้า CSV" title="นำเข้าอุปกรณ์จาก CSV" description="ดาวน์โหลดแม่แบบ กรอกข้อมูล แล้วเลือกไฟล์เพื่อนำเข้าหลายรายการ">
              <EquipmentImport />
            </Modal>
          )}
          <Modal label="เพิ่มอุปกรณ์" title="เพิ่มอุปกรณ์" description="ลงทะเบียนอุปกรณ์ใหม่ เว้นรหัสทรัพย์สินว่างไว้ ระบบจะออกรหัสให้">
            <EquipmentForm {...lookups} />
          </Modal>
        </div>
      </header>
      <form className="panel row" method="get" aria-label="ค้นหาอุปกรณ์">
        <div className="field">
          <label htmlFor="q">ค้นหา</label>
          <input id="q" name="q" defaultValue={q} type="search" placeholder="รหัส ชื่อ SN ชื่อเครื่อง ยี่ห้อ หรือผู้ใช้งาน" />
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
        <div className="field">
          <label htmlFor="department">แผนก</label>
          <select id="department" name="department" defaultValue={department}>
            <option value="">ทั้งหมด</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
        <div className="actions">
          <button type="submit" className="button">
            ค้นหา
          </button>
          {isFiltered(search) && (
            <Link href="/equipment" className="button button-secondary">
              ล้างตัวกรอง
            </Link>
          )}
        </div>
      </form>
      <p className="muted" role="status">
        พบ {items.length} จาก {all.length} รายการ
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>รหัส</th>
              <th>อุปกรณ์</th>
              <th>ประเภท / รุ่น</th>
              <th>S/N</th>
              <th>ผู้ถือครอง</th>
              <th>ที่ตั้ง</th>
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
            {items.length === 0 && (
              <tr>
                <td colSpan={8} className="muted">
                  ไม่พบอุปกรณ์ที่ตรงกับการค้นหา
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
