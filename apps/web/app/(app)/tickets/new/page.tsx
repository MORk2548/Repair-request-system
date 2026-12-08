import { adminListUsers, getEquipment, listBranches, listCategories } from '@repair/api';
import { parseRowId } from '@repair/core';
import { TicketForm } from '../../../../components/TicketForm';
import { getSession } from '../../../../lib/session';

export default async function NewTicketPage({ searchParams }: { searchParams: Promise<{ equipment?: string }> }) {
  const { db, user, profile, role } = await getSession();
  const isAdmin = role === 'admin';
  const equipmentId = parseRowId((await searchParams).equipment);
  const [categories, branches, users, scanned] = await Promise.all([
    listCategories(db),
    listBranches(db),
    isAdmin ? adminListUsers(db) : [],
    equipmentId ? getEquipment(db, equipmentId) : null,
  ]);
  // a label left on a retired machine opens an empty form
  const equipment = scanned?.status === 'retired' ? undefined : (scanned ?? undefined);
  // an admin records tickets that arrive by phone, in person or by email, for any active user but themself
  const reporters = isAdmin
    ? users.filter((u) => u.isActive && u.id !== user.id).map((u) => ({ id: u.id, displayName: u.displayName, branchId: u.branchId }))
    : undefined;
  return (
    <>
      <header className="page-head">
        <div className="eyebrow">ระบบแจ้งซ่อม</div>
        <h1>{isAdmin ? 'เปิดงานแทนผู้แจ้ง' : 'แจ้งซ่อม'}</h1>
        <p>
          {isAdmin
            ? 'บันทึกงานที่รับแจ้งทางโทรศัพท์ มาแจ้งด้วยตนเอง หรืออีเมล ใบแจ้งซ่อมเป็นของผู้แจ้ง และผู้แจ้งได้รับแจ้งเตือน'
            : 'บอกอาการและสถานที่ให้ช่างหาเจอ แนบรูปได้ถ้ามี'}
        </p>
      </header>
      <TicketForm categories={categories} branches={branches} defaultBranchId={profile?.branchId ?? null} {...(reporters && { reporters })} {...(equipment && { equipment })} />
    </>
  );
}
