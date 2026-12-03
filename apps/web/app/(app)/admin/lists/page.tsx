import { listBranches, listCategories, listDepartments, listEquipmentTypes } from '@repair/api';
import Link from 'next/link';
import { LookupForm, LookupRow, type LookupKind } from '../../../../components/LookupRow';
import { getSession } from '../../../../lib/session';

const TABS = [
  { tab: 'branch', label: 'สาขา' },
  { tab: 'department', label: 'แผนก' },
  { tab: 'category', label: 'หมวดหมู่' },
  { tab: 'equipmentType', label: 'ประเภทอุปกรณ์' },
] as const satisfies readonly { tab: LookupKind; label: string }[];

export default async function AdminListsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab: rawTab } = await searchParams;
  const tab: LookupKind = TABS.find((t) => t.tab === rawTab)?.tab ?? 'branch';
  const { db } = await getSession();
  const [branch, department, category, equipmentType] = await Promise.all([
    listBranches(db, { includeInactive: true }),
    listDepartments(db, { includeInactive: true }),
    listCategories(db, { includeInactive: true }),
    listEquipmentTypes(db, { includeInactive: true }),
  ]);
  const lists = { branch, department, category, equipmentType };
  const label = TABS.find((t) => t.tab === tab)!.label;
  const active = lists[tab].filter((i) => i.isActive);
  const inactive = lists[tab].filter((i) => !i.isActive);

  return (
    <div className="stack">
      <header className="page-head">
        <div className="eyebrow">ผู้ดูแลระบบ</div>
        <h1>สาขา แผนก หมวด และประเภทอุปกรณ์</h1>
        <p>รายการที่ปิดใช้งานจะไม่แสดงให้เลือกในฟอร์ม แต่ใบแจ้งซ่อมเดิมยังแสดงชื่อได้ จึงไม่มีการลบ</p>
      </header>

      <nav className="admin-tabs" aria-label="รายการที่จัดการ">
        {TABS.map((t) => (
          <Link key={t.tab} href={`/admin/lists?tab=${t.tab}`} aria-current={t.tab === tab ? 'page' : undefined}>
            {t.label} ({lists[t.tab].length})
          </Link>
        ))}
      </nav>

      <section className="stack" aria-labelledby="list-heading">
        <h2 id="list-heading">{label}</h2>
        <div className="panel">
          <LookupForm key={tab} kind={tab} />
        </div>
        <LookupTable kind={tab} items={active} empty={`ยังไม่มี${label}ที่ใช้งาน`} />
        {inactive.length > 0 && (
          <details className="panel fold">
            <summary>ปิดใช้งาน ({inactive.length})</summary>
            <LookupTable kind={tab} items={inactive} />
          </details>
        )}
      </section>
    </div>
  );
}

type Item = Parameters<typeof LookupRow>[0]['item'];

function LookupTable({ kind, items, empty }: { kind: LookupKind; items: Item[]; empty?: string }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>ชื่อ</th>
            {kind === 'category' && <th>ลำดับ</th>}
            <th>สถานะ</th>
            <th>
              <span className="visually-hidden">จัดการ</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((i) => (
            <LookupRow key={i.id} kind={kind} item={i} />
          ))}
          {items.length === 0 && empty && (
            <tr>
              <td colSpan={kind === 'category' ? 4 : 3} className="muted">
                {empty}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
