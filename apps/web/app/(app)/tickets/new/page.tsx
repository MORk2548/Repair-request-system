import { listBranches, listCategories } from '@repair/api';
import { TicketForm } from '../../../../components/TicketForm';
import { getSession } from '../../../../lib/session';

export default async function NewTicketPage() {
  const { db, profile } = await getSession();
  const [categories, branches] = await Promise.all([listCategories(db), listBranches(db)]);
  return (
    <>
      <header className="page-head">
        <div className="eyebrow">ระบบแจ้งซ่อม</div>
        <h1>แจ้งซ่อม</h1>
        <p>บอกอาการและสถานที่ให้ช่างหาเจอ แนบรูปได้ถ้ามี</p>
      </header>
      <TicketForm categories={categories} branches={branches} defaultBranchId={profile?.branchId ?? null} />
    </>
  );
}
