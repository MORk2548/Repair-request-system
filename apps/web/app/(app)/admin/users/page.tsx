import { adminListUsers, listBranches, listDepartments } from '@repair/api';
import { InviteUserForm } from '../../../../components/InviteUserForm';
import { UserRow } from '../../../../components/UserRow';
import { getSession } from '../../../../lib/session';

export default async function AdminUsersPage() {
  const { db, user } = await getSession();
  const [users, departments, branches] = await Promise.all([
    adminListUsers(db),
    listDepartments(db, { includeInactive: true }),
    listBranches(db, { includeInactive: true }),
  ]);

  return (
    <div className="stack">
      <header className="page-head">
        <div className="eyebrow">ผู้ดูแลระบบ</div>
        <h1>ผู้ใช้</h1>
        <p>เชิญผู้ใช้ใหม่ทางอีเมล แก้บทบาท แผนก และสาขา หรือปิดใช้งานบัญชี ผู้ใช้ที่ไม่ระบุสาขาคือทีมกลาง ได้รับแจ้งเตือนใบใหม่ทุกสาขา</p>
      </header>
      <InviteUserForm departments={departments.filter((d) => d.isActive)} branches={branches.filter((b) => b.isActive)} />
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>ชื่อ</th>
              <th>อีเมล</th>
              <th>บทบาท</th>
              <th>แผนก</th>
              <th>สาขา</th>
              <th>สถานะ</th>
              <th>
                <span className="visually-hidden">จัดการ</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <UserRow key={u.id} user={u} departments={departments} branches={branches} isSelf={u.id === user.id} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
