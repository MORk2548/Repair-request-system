import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AdminError, BranchInUseError, DuplicateAssetTagError, EquipmentInUseError, adminCreateUser, deleteEquipment, adminSendPasswordReset, adminUpdateUser, saveBranch, saveCategory, saveEquipment, updateEquipmentPlacement, DuplicateSerialError, type Equipment } from '@repair/api';
import type { AdminUser } from '@repair/core';
import type { ReactNode } from 'react';
import { beforeEach, expect, test, vi } from 'vitest';
import { EquipmentForm, EquipmentRow } from './EquipmentRow';
import { InviteUserForm } from './InviteUserForm';
import { LookupRow } from './LookupRow';
import { Toaster } from './Toast';
import { UserRow } from './UserRow';

vi.mock('@repair/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@repair/api')>()),
  adminCreateUser: vi.fn(),
  adminUpdateUser: vi.fn(),
  adminSendPasswordReset: vi.fn(),
  saveBranch: vi.fn(),
  saveCategory: vi.fn(),
  saveDepartment: vi.fn(),
  saveEquipment: vi.fn(),
  deleteEquipment: vi.fn(),
  updateEquipmentPlacement: vi.fn(),
}));
vi.mock('../lib/supabase-browser', () => ({ createBrowserDb: () => ({}) }));
const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const departments = [
  { id: 1, name: 'ฝ่ายไอที', isActive: true },
  { id: 2, name: 'ฝ่ายเก่า', isActive: false },
];

const U1 = '00000000-0000-4000-8000-000000000001';
const user: AdminUser = { id: U1, email: 'tech@test.local', username: 'tech1', displayName: 'ช่างหนึ่ง', role: 'technician', departmentId: 1, branchId: null, isActive: true };

const inTable = (row: ReactNode) =>
  render(
    <table>
      <tbody>{row}</tbody>
    </table>,
  );

beforeEach(() => vi.resetAllMocks());

test('the invite form shows Thai validation messages and does not call adminCreateUser', async () => {
  const u = userEvent.setup();
  render(<InviteUserForm departments={departments} />);
  await u.click(screen.getByRole('button', { name: 'ส่งคำเชิญ' }));

  const email = screen.getByLabelText('อีเมล');
  expect(email.getAttribute('aria-invalid')).toBe('true');
  expect(document.getElementById(email.getAttribute('aria-describedby')!)?.textContent).toBe('กรุณากรอกอีเมลให้ถูกต้อง');
  expect(screen.getByText('กรุณากรอกชื่อ')).toBeTruthy();
  expect(adminCreateUser).not.toHaveBeenCalled();
});

test('inviting a taken email shows the Edge Function message', async () => {
  vi.mocked(adminCreateUser).mockRejectedValue(new AdminError('อีเมลนี้มีผู้ใช้แล้ว', 409));
  const u = userEvent.setup();
  render(<InviteUserForm departments={departments} />);
  await u.type(screen.getByLabelText('อีเมล'), 'Tech@Test.local');
  await u.type(screen.getByLabelText('ชื่อ'), 'ช่างสอง');
  await u.selectOptions(screen.getByLabelText('บทบาท'), 'ช่าง');
  await u.click(screen.getByRole('button', { name: 'ส่งคำเชิญ' }));

  expect((await screen.findByRole('alert')).textContent).toBe('อีเมลนี้มีผู้ใช้แล้ว');
  expect(adminCreateUser).toHaveBeenCalledWith({}, { email: 'tech@test.local', displayName: 'ช่างสอง', role: 'technician', departmentId: null, branchId: null });
  expect((screen.getByLabelText('ชื่อ') as HTMLInputElement).value).toBe('ช่างสอง');
});

test("the admin's own row has no deactivate control and no role select", async () => {
  const u = userEvent.setup();
  inTable(<UserRow user={{ ...user, role: 'admin' }} departments={departments} isSelf />);
  expect(screen.queryByRole('button', { name: 'ปิดใช้งาน' })).toBeNull();

  await u.click(screen.getByRole('button', { name: 'แก้ไข' }));
  expect(screen.queryByLabelText('บทบาท')).toBeNull();
  await u.click(screen.getByRole('button', { name: 'บันทึก' }));
  expect(adminUpdateUser).toHaveBeenCalledWith({}, { userId: U1, displayName: 'ช่างหนึ่ง', departmentId: 1 });
});

test('deactivating a user waits for the in-page confirmation', async () => {
  vi.mocked(adminUpdateUser).mockResolvedValue({ ...user, isActive: false });
  const u = userEvent.setup();
  inTable(<UserRow user={user} departments={departments} isSelf={false} />);

  await u.click(screen.getByRole('button', { name: 'ปิดใช้งาน' }));
  expect(adminUpdateUser).not.toHaveBeenCalled();
  expect(screen.getByText('ยืนยันปิดใช้งาน ช่างหนึ่ง หรือไม่')).toBeTruthy();

  await u.click(screen.getByRole('button', { name: 'ยืนยัน' }));
  expect(adminUpdateUser).toHaveBeenCalledWith({}, { userId: U1, isActive: false });
  await waitFor(() => expect(router.refresh).toHaveBeenCalled());
});

test('switching a category off saves it with isActive false', async () => {
  vi.mocked(saveCategory).mockResolvedValue({ id: 4, name: 'ประปา', sortOrder: 2, isActive: false, color: '#0E7490' });
  const u = userEvent.setup();
  inTable(<LookupRow kind="category" item={{ id: 4, name: 'ประปา', sortOrder: 2, isActive: true }} />);

  await u.click(screen.getByRole('button', { name: 'ปิดใช้งาน' }));
  expect(saveCategory).toHaveBeenCalledWith({}, { id: 4, name: 'ประปา', sortOrder: 2, isActive: false });
  await waitFor(() => expect(router.refresh).toHaveBeenCalled());
});

test('a duplicate asset tag is shown on the asset tag field', async () => {
  vi.mocked(saveEquipment).mockRejectedValue(new DuplicateAssetTagError('duplicate key'));
  const u = userEvent.setup();
  render(<EquipmentForm departments={departments} />);
  await u.type(screen.getByLabelText('รหัสทรัพย์สิน'), 'AC-0001');
  await u.type(screen.getByLabelText('ชื่ออุปกรณ์'), 'front 01');
  await u.type(screen.getByLabelText('หมายเลขจอ (SN)'), '6CM4191G2Y');
  await u.type(screen.getByLabelText('ผู้ใช้งาน'), 'พี่มณี');
  await u.click(screen.getByRole('button', { name: 'เพิ่มอุปกรณ์' }));

  const tag = screen.getByLabelText('รหัสทรัพย์สิน');
  await waitFor(() => expect(tag.getAttribute('aria-invalid')).toBe('true'));
  expect(document.getElementById(tag.getAttribute('aria-describedby')!)?.textContent).toBe('รหัสทรัพย์สินนี้มีอยู่แล้ว');
  expect(saveEquipment).toHaveBeenCalledWith({}, expect.objectContaining({ assetTag: 'AC-0001', serialNo: null, monitorSerialNo: '6CM4191G2Y', userName: 'พี่มณี', status: 'active' }));
  expect(router.refresh).not.toHaveBeenCalled();
});

test('a saved row confirms it in the page toast after its edit form closes', async () => {
  vi.mocked(saveCategory).mockResolvedValue({ id: 4, name: 'ประปา', sortOrder: 2, isActive: false, color: '#0E7490' });
  const u = userEvent.setup();
  render(<Toaster />);
  inTable(<LookupRow kind="category" item={{ id: 4, name: 'ประปา', sortOrder: 2, isActive: true }} />);
  await u.click(screen.getByRole('button', { name: 'ปิดใช้งาน' }));
  await waitFor(() => expect(screen.getByRole('status').textContent).toBe('ปิดใช้งาน ประปา แล้ว'));
});

const branches = [
  { id: 5, name: 'สาขา 2', isActive: true },
  { id: 6, name: 'สาขาเก่า', isActive: false },
];

test('the invite form sends the chosen branch', async () => {
  vi.mocked(adminCreateUser).mockResolvedValue({ ...user, id: U1 });
  const u = userEvent.setup();
  render(<InviteUserForm departments={departments} branches={branches.filter((b) => b.isActive)} />);
  await u.type(screen.getByLabelText('อีเมล'), 'new@test.local');
  await u.type(screen.getByLabelText('ชื่อ'), 'ช่างสาม');
  await u.selectOptions(screen.getByLabelText('สาขา'), 'สาขา 2');
  await u.click(screen.getByRole('button', { name: 'ส่งคำเชิญ' }));
  await waitFor(() => expect(adminCreateUser).toHaveBeenCalledWith({}, expect.objectContaining({ branchId: 5 })));
});

test('a user row shows the branch and the edit form changes it', async () => {
  vi.mocked(adminUpdateUser).mockResolvedValue(user);
  const u = userEvent.setup();
  inTable(<UserRow user={{ ...user, branchId: 6 }} departments={departments} branches={branches} isSelf={false} />);
  expect(screen.getByText('สาขาเก่า')).toBeTruthy();
  await u.click(screen.getByRole('button', { name: 'แก้ไข' }));
  await u.selectOptions(screen.getByLabelText('สาขา'), 'ไม่ระบุ (ทีมกลาง)');
  await u.click(screen.getByRole('button', { name: 'บันทึก' }));
  await waitFor(() => expect(adminUpdateUser).toHaveBeenCalledWith({}, expect.objectContaining({ userId: U1, branchId: null })));
});

test('closing a branch that still has users explains why in Thai', async () => {
  vi.mocked(saveBranch).mockRejectedValue(new BranchInUseError('branch_in_use'));
  const u = userEvent.setup();
  inTable(<LookupRow kind="branch" item={{ id: 5, name: 'สาขา 2', isActive: true }} />);
  await u.click(screen.getByRole('button', { name: 'ปิดใช้งาน' }));
  expect((await screen.findByRole('alert')).textContent).toBe('สาขานี้ยังมีผู้ใช้ที่ใช้งานอยู่ ย้ายผู้ใช้ไปสาขาอื่นก่อนปิด');
});

test('an admin sends another user a password reset link', async () => {
  vi.mocked(adminSendPasswordReset).mockResolvedValue({ email: user.email });
  const u = userEvent.setup();
  render(
    <>
      <table>
        <tbody>
          <UserRow user={user} departments={departments} isSelf={false} />
        </tbody>
      </table>
      <Toaster />
    </>,
  );
  await u.click(screen.getByRole('button', { name: 'ส่งลิงก์ตั้งรหัสผ่านใหม่ให้ ช่างหนึ่ง' }));
  expect(adminSendPasswordReset).toHaveBeenCalledWith({}, U1);
  expect((await screen.findByText('ส่งลิงก์ตั้งรหัสผ่านใหม่ไปที่ tech@test.local แล้ว')).textContent).toBeTruthy();
});

test('deactivating a user with open work shows the reason from the Edge Function', async () => {
  vi.mocked(adminUpdateUser).mockRejectedValue(new AdminError('ผู้ใช้นี้ยังรับผิดชอบงาน RQ-2611-0001 กรุณาส่งต่อก่อนปิดบัญชี', 409));
  const u = userEvent.setup();
  inTable(<UserRow user={user} departments={departments} isSelf={false} />);
  await u.click(screen.getByRole('button', { name: 'ปิดใช้งาน' }));
  await u.click(screen.getByRole('button', { name: 'ยืนยัน' }));
  expect((await screen.findByRole('alert')).textContent).toBe('ผู้ใช้นี้ยังรับผิดชอบงาน RQ-2611-0001 กรุณาส่งต่อก่อนปิดบัญชี');
});

const pc: Equipment = {
  id: 7, assetTag: 'AST-00007', name: 'front 01', typeId: null, brand: 'Dell', hostName: null, purchaseDate: null, warrantyExpiresOn: null,
  note: null, model: 'OptiPlex', serialNo: 'SN1', monitorModel: null, monitorSerialNo: null, userName: 'พี่มณี', departmentId: 1,
  branchId: null, installLocation: 'ห้อง 1', status: 'active',
};

test('a technician edits only where the equipment is and who holds it', async () => {
  vi.mocked(updateEquipmentPlacement).mockResolvedValue(pc);
  const u = userEvent.setup();
  inTable(<EquipmentRow equipment={pc} canEditAll={false} departments={departments} />);
  await u.click(screen.getByRole('button', { name: 'แก้ไข AST-00007' }));
  expect(screen.queryByLabelText('ยี่ห้อ')).toBeNull();
  await u.clear(screen.getByLabelText('สถานที่ติดตั้ง'));
  await u.type(screen.getByLabelText('สถานที่ติดตั้ง'), 'ห้อง 9');
  await u.click(screen.getByRole('button', { name: 'บันทึก' }));
  await waitFor(() =>
    expect(updateEquipmentPlacement).toHaveBeenCalledWith({}, 7, { installLocation: 'ห้อง 9', userName: 'พี่มณี', departmentId: 1, note: null }),
  );
  expect(saveEquipment).not.toHaveBeenCalled();
});

test('a duplicate serial number is shown on its field', async () => {
  vi.mocked(saveEquipment).mockRejectedValue(new DuplicateSerialError('dup'));
  const u = userEvent.setup();
  render(<EquipmentForm departments={departments} />);
  await u.type(screen.getByLabelText('ชื่ออุปกรณ์'), 'pc');
  await u.type(screen.getByLabelText('หมายเลขเครื่อง (SN)'), 'SN1');
  await u.click(screen.getByRole('button', { name: 'เพิ่มอุปกรณ์' }));
  await waitFor(() => expect(screen.getByText('หมายเลขเครื่องนี้มีอยู่แล้ว')).toBeTruthy());
  expect(saveEquipment).toHaveBeenCalledWith({}, expect.objectContaining({ assetTag: '', serialNo: 'SN1' }));
});

test('an admin deletes equipment only after confirming', async () => {
  vi.mocked(deleteEquipment).mockResolvedValue(undefined);
  const u = userEvent.setup();
  inTable(<EquipmentRow equipment={pc} canEditAll departments={departments} />);
  render(<Toaster />);
  await u.click(screen.getByRole('button', { name: 'ลบ AST-00007' }));
  expect(deleteEquipment).not.toHaveBeenCalled();
  await u.click(screen.getByRole('button', { name: 'ยกเลิก' }));
  await u.click(screen.getByRole('button', { name: 'ลบ AST-00007' }));
  await u.click(screen.getByRole('button', { name: 'ยืนยันลบ AST-00007' }));
  expect(deleteEquipment).toHaveBeenCalledWith({}, 7);
  expect(await screen.findByText('ลบอุปกรณ์ AST-00007 แล้ว')).toBeTruthy();
  expect(router.refresh).toHaveBeenCalled();
});

test('equipment with repair history cannot be deleted and says to retire it', async () => {
  vi.mocked(deleteEquipment).mockRejectedValue(new EquipmentInUseError('equipment_in_use'));
  const u = userEvent.setup();
  inTable(<EquipmentRow equipment={pc} canEditAll departments={departments} />);
  await u.click(screen.getByRole('button', { name: 'ลบ AST-00007' }));
  await u.click(screen.getByRole('button', { name: 'ยืนยันลบ AST-00007' }));
  expect((await screen.findByRole('alert')).textContent).toBe('ลบไม่ได้ เพราะมีใบแจ้งซ่อมหรือแผน PM แล้ว ให้เปลี่ยนสถานะเป็นปลดระวางแทน');
});

test('a technician sees no delete button', () => {
  inTable(<EquipmentRow equipment={pc} canEditAll={false} departments={departments} />);
  expect(screen.queryByRole('button', { name: 'ลบ AST-00007' })).toBeNull();
});

test('a user row shows the username, or that an invited user has not picked one yet', () => {
  inTable(
    <>
      <UserRow user={user} departments={departments} isSelf={false} />
      <UserRow user={{ ...user, id: 'u2', username: null }} departments={departments} isSelf={false} />
    </>,
  );
  expect(screen.getByText('tech1')).toBeTruthy();
  expect(screen.getByText('ยังไม่ตั้ง')).toBeTruthy();
});

test('an admin changes a username, and a taken one shows the Edge Function message', async () => {
  vi.mocked(adminUpdateUser).mockRejectedValue(new AdminError('ชื่อผู้ใช้นี้มีคนใช้แล้ว', 409));
  const u = userEvent.setup();
  inTable(<UserRow user={user} departments={departments} isSelf={false} />);
  await u.click(screen.getByRole('button', { name: 'แก้ไข' }));
  const field = screen.getByLabelText('ชื่อผู้ใช้');
  await u.clear(field);
  await u.type(field, 'Tech.One');
  await u.click(screen.getByRole('button', { name: 'บันทึก' }));

  expect((await screen.findByRole('alert')).textContent).toBe('ชื่อผู้ใช้นี้มีคนใช้แล้ว');
  expect(adminUpdateUser).toHaveBeenCalledWith({}, expect.objectContaining({ userId: U1, username: 'Tech.One' }));
});

test('an admin may change only the case of a username', async () => {
  vi.mocked(adminUpdateUser).mockResolvedValue(undefined as never);
  const u = userEvent.setup();
  inTable(<UserRow user={user} departments={departments} isSelf={false} />);
  await u.click(screen.getByRole('button', { name: 'แก้ไข' }));
  const field = screen.getByLabelText('ชื่อผู้ใช้');
  await u.clear(field);
  await u.type(field, 'Tech1');
  await u.click(screen.getByRole('button', { name: 'บันทึก' }));

  await vi.waitFor(() => expect(adminUpdateUser).toHaveBeenCalledWith({}, expect.objectContaining({ username: 'Tech1' })));
});
