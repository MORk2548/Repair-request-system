import { adminListUsers, listBranches, listDepartments } from '@repair/api';
import { ROLES, ROLE_LABELS } from '@repair/core';
import Link from 'next/link';
import { InviteUserForm } from '../../../../components/InviteUserForm';
import { Modal } from '../../../../components/Modal';
import { UserRow } from '../../../../components/UserRow';
import { filterUsers, isFiltered, type UserSearch } from '../../../../lib/directory';
import { getSession } from '../../../../lib/session';

export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<UserSearch> }) {
  const search = await searchParams;
  const { q = '', role = '', department = '', branch = '', active = '' } = search;
  const { db, user } = await getSession();
  const [users, departments, branches] = await Promise.all([
    adminListUsers(db),
    listDepartments(db, { includeInactive: true }),
    listBranches(db, { includeInactive: true }),
  ]);
  const shown = filterUsers(users, search);
  const activeUsers = shown.filter((u) => u.isActive);
  const inactiveUsers = shown.filter((u) => !u.isActive);
  const rowProps = { departments, branches, selfId: user.id };

  return (
    <div className="stack">
      <header className="page-head page-head-action">
        <div>
          <div className="eyebrow">ผู้ดูแลระบบ</div>
          <h1>ผู้ใช้</h1>
          <p>เชิญผู้ใช้ใหม่ทางอีเมล แก้บทบาท แผนก และสาขา หรือปิดใช้งานบัญชี ผู้ใช้ที่ไม่ระบุสาขาคือทีมกลาง ได้รับแจ้งเตือนใบใหม่ทุกสาขา</p>
        </div>
        <Modal label="เพิ่มผู้ใช้งาน" title="เพิ่มผู้ใช้งาน" description="ส่งคำเชิญทางอีเมล ผู้ใช้ตั้งรหัสผ่านเองจากลิงก์ในอีเมล">
          <InviteUserForm departments={departments.filter((d) => d.isActive)} branches={branches.filter((b) => b.isActive)} />
        </Modal>
      </header>
      <form className="panel row" method="get" aria-label="ค้นหาผู้ใช้">
        <div className="field">
          <label htmlFor="q">ค้นหา</label>
          <input id="q" name="q" type="search" defaultValue={q} placeholder="ชื่อ ชื่อผู้ใช้ หรืออีเมล" />
        </div>
        <div className="field">
          <label htmlFor="role">บทบาท</label>
          <select id="role" name="role" defaultValue={role}>
            <option value="">ทั้งหมด</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </div>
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
        {branches.length > 0 && (
          <div className="field">
            <label htmlFor="branch">สาขา</label>
            <select id="branch" name="branch" defaultValue={branch}>
              <option value="">ทั้งหมด</option>
              <option value="none">ไม่ระบุ (ทีมกลาง)</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="field">
          <label htmlFor="active">สถานะ</label>
          <select id="active" name="active" defaultValue={active}>
            <option value="">ทั้งหมด</option>
            <option value="active">ใช้งาน</option>
            <option value="inactive">ปิดใช้งาน</option>
          </select>
        </div>
        <div className="actions">
          <button type="submit" className="button">
            ค้นหา
          </button>
          {isFiltered(search) && (
            <Link href="/admin/users" className="button button-secondary">
              ล้างตัวกรอง
            </Link>
          )}
        </div>
      </form>
      <p className="muted" role="status">
        พบ {shown.length} จาก {users.length} คน
      </p>
      {active !== 'inactive' && <UsersTable users={activeUsers} empty="ไม่พบผู้ใช้ที่ตรงกับการค้นหา" {...rowProps} />}
      {inactiveUsers.length > 0 && (
        <details className="panel fold" open={active === 'inactive'}>
          <summary>บัญชีที่ปิดใช้งาน ({inactiveUsers.length})</summary>
          <UsersTable users={inactiveUsers} {...rowProps} />
        </details>
      )}
    </div>
  );
}

type UsersTableProps = {
  users: Awaited<ReturnType<typeof adminListUsers>>;
  departments: Awaited<ReturnType<typeof listDepartments>>;
  branches: Awaited<ReturnType<typeof listBranches>>;
  selfId: string;
  empty?: string;
};

function UsersTable({ users, departments, branches, selfId, empty }: UsersTableProps) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>ชื่อ</th>
            <th>ชื่อผู้ใช้</th>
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
            <UserRow key={u.id} user={u} departments={departments} branches={branches} isSelf={u.id === selfId} />
          ))}
          {users.length === 0 && empty && (
            <tr>
              <td colSpan={7} className="muted">
                {empty}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
