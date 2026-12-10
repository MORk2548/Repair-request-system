import { getAccount } from '@repair/api';
import { ROLE_LABELS, formatThaiDateTime } from '@repair/core';
import Link from 'next/link';
import { ChangePasswordForm } from '../../../components/ChangePasswordForm';
import { ProfileForm } from '../../../components/ProfileForm';
import { getSession } from '../../../lib/session';

export default async function AccountPage() {
  const { db, user, role } = await getSession();
  const [account, { data: auth }] = await Promise.all([getAccount(db, user.id), db.auth.getUser()]);
  const lastSignIn = auth.user?.last_sign_in_at;
  const item = (label: string, value: string) => (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );

  return (
    <>
      <header className="page-head">
        <div className="eyebrow">บัญชีของฉัน</div>
        <h1>{account?.displayName ?? user.email}</h1>
        <p>ข้อมูลบัญชีของคุณ แก้ชื่อและเบอร์โทรได้เอง หากต้องการแก้บทบาท แผนก หรือสาขา กรุณาติดต่อผู้ดูแลระบบ</p>
      </header>
      <section className="panel">
        <dl className="detail-grid">
          {item('ชื่อผู้ใช้', account?.username ?? '-')}
          {item('อีเมล', user.email ?? '-')}
          {item('บทบาท', ROLE_LABELS[role])}
          {item('แผนก', account?.departmentName ?? '-')}
          {item('สาขา', account?.branchName ?? '-')}
          {item('เป็นสมาชิกตั้งแต่', account ? formatThaiDateTime(account.createdAt) : '-')}
          {item('เข้าสู่ระบบล่าสุด', lastSignIn ? formatThaiDateTime(lastSignIn) : '-')}
        </dl>
        <p>
          <Link className="button button-secondary" href="/settings">ตั้งค่าการแสดงผล</Link>
        </p>
      </section>
      {account && <ProfileForm key={`${account.displayName}|${account.phone}`} userId={user.id} displayName={account.displayName} phone={account.phone} />}
      {user.email && <ChangePasswordForm email={user.email} />}
    </>
  );
}
