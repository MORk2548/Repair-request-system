import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CheckTypeInUseError, DuplicatePlanError, saveCheckType, savePlan, type Equipment, type Plan } from '@repair/api';
import { beforeEach, expect, test, vi } from 'vitest';
import { CheckTypeForm, CheckTypeRow, PlanForm, PlanRow } from './Maintenance';

vi.mock('@repair/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@repair/api')>()), saveCheckType: vi.fn(), savePlan: vi.fn() }));
vi.mock('../lib/supabase-browser', () => ({ createBrowserDb: () => ({}) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

beforeEach(() => vi.resetAllMocks());

const T1 = '5eed0000-0000-0000-0000-000000000002';
const equipment = [{ id: 1, assetTag: 'AST-00001', name: 'PC บัญชี', status: 'active' } as Equipment];
const checkTypes = [{ id: 2, name: 'ตรวจคอม', items: ['ล้างฝุ่น'], isActive: true }];
const people = [{ id: T1, displayName: 'กิตติพงษ์' }];
const inTable = (row: React.ReactNode) => render(<table><tbody>{row}</tbody></table>);

test('a check type takes one item per line and drops blank lines', async () => {
  vi.mocked(saveCheckType).mockResolvedValue({ id: 3, name: 'Backup', items: ['สำรอง', 'ทดสอบ'], isActive: true });
  const u = userEvent.setup();
  render(<CheckTypeForm />);
  await u.click(screen.getByRole('button', { name: 'เพิ่มประเภทการตรวจ' }));
  expect(screen.getByText('กรุณากรอกชื่อประเภทการตรวจ')).toBeTruthy();
  await u.type(screen.getByLabelText('ชื่อประเภทการตรวจ'), 'Backup');
  await u.type(screen.getByLabelText('รายการตรวจ (บรรทัดละ 1 ข้อ)'), 'สำรอง{enter}{enter}ทดสอบ');
  await u.click(screen.getByRole('button', { name: 'เพิ่มประเภทการตรวจ' }));
  await waitFor(() => expect(saveCheckType).toHaveBeenCalledWith({}, { id: undefined, name: 'Backup', items: ['สำรอง', 'ทดสอบ'], isActive: true }));
});

test('closing a check type that has active plans explains why', async () => {
  vi.mocked(saveCheckType).mockRejectedValue(new CheckTypeInUseError('check_type_in_use'));
  const u = userEvent.setup();
  inTable(<CheckTypeRow item={checkTypes[0]!} canEdit />);
  await u.click(screen.getByRole('button', { name: 'ปิดใช้งาน' }));
  expect((await screen.findByRole('alert')).textContent).toBe('ประเภทการตรวจนี้ยังมีแผนที่ใช้งานอยู่ พักแผนเหล่านั้นก่อนปิด');
});

test('a plan needs equipment, a check type, an assignee and a start date, and refuses a second active one', async () => {
  vi.mocked(savePlan).mockRejectedValue(new DuplicatePlanError('dup'));
  const u = userEvent.setup();
  render(<PlanForm equipment={equipment} checkTypes={checkTypes} people={people} />);
  await u.click(screen.getByRole('button', { name: 'เพิ่มแผน PM' }));
  expect(screen.getByText('กรุณาเลือกอุปกรณ์')).toBeTruthy();
  await u.selectOptions(screen.getByLabelText('อุปกรณ์'), 'AST-00001 PC บัญชี');
  await u.selectOptions(screen.getByLabelText('ประเภทการตรวจ'), 'ตรวจคอม');
  await u.selectOptions(screen.getByLabelText('ผู้รับผิดชอบ'), 'กิตติพงษ์');
  await u.type(screen.getByLabelText('วันเริ่ม'), '2026-11-01');
  await u.click(screen.getByRole('button', { name: 'เพิ่มแผน PM' }));
  expect((await screen.findByRole('alert')).textContent).toBe('อุปกรณ์นี้มีแผนประเภทการตรวจนี้ที่ใช้งานอยู่แล้ว');
  expect(savePlan).toHaveBeenCalledWith({}, expect.objectContaining({ equipmentId: 1, checkTypeId: 2, assigneeId: T1, unit: 'month', every: 1, startDate: '2026-11-01' }));
});

test('a plan row shows the next round and pauses the plan', async () => {
  vi.mocked(savePlan).mockResolvedValue({} as never);
  const plan: Plan = {
    id: 9, equipmentId: 1, equipmentLabel: 'AST-00001 PC บัญชี', checkTypeId: 2, checkTypeName: 'ตรวจคอม', assigneeId: T1, assigneeName: 'กิตติพงษ์',
    unit: 'week', every: 2, startDate: '2026-11-02', note: null, isActive: true, nextDue: '2026-11-30',
  };
  const u = userEvent.setup();
  inTable(<PlanRow plan={plan} canEdit equipment={equipment} checkTypes={checkTypes} people={people} />);
  expect(screen.getByRole('row').textContent).toContain('ทุก 2 สัปดาห์');
  expect(screen.getByRole('row').textContent).toContain('30/11/2569');
  await u.click(screen.getByRole('button', { name: 'พักแผน' }));
  await waitFor(() => expect(savePlan).toHaveBeenCalledWith({}, expect.objectContaining({ id: 9, isActive: false })));
});
