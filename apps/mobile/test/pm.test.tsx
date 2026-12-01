import { getCalendar, listCategories, listCheckTypes, listPlans, recordInspection, InspectionError } from '@repair/api';
import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import PmScreen from '../app/(tabs)/pm';
import InspectScreen from '../app/pm/[plan]';

jest.mock('@repair/api', () => ({
  getCalendar: jest.fn(),
  listPlans: jest.fn(),
  listCheckTypes: jest.fn(),
  listCategories: jest.fn(),
  recordInspection: jest.fn(),
  InspectionError: class InspectionError extends Error {
    reason: string;
    constructor(why: string) {
      super(why);
      this.reason = why;
    }
  },
}));
jest.mock('../lib/supabase', () => ({ db: {} }));
const mockRouter = { push: jest.fn(), back: jest.fn() };
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => ({ plan: '7', due: '2026-11-30' }),
  useFocusEffect: (effect: () => void) => require('react').useEffect(effect, [effect]),
  Stack: { Screen: () => null },
}));

const round = (planId: number, dueDate: string, status: 'done' | 'overdue' | 'due') => ({
  planId,
  dueDate,
  equipmentLabel: `AC-000${planId} แอร์`,
  branchId: null,
  checkType: 'ล้างแอร์',
  assigneeId: 'me',
  assigneeName: 'กิตติพงษ์',
  status,
  result: null,
});

const plan = {
  id: 7,
  equipmentId: 1,
  equipmentLabel: 'AC-0007 แอร์',
  checkTypeId: 3,
  checkTypeName: 'ล้างแอร์',
  assigneeId: 'me',
  assigneeName: 'กิตติพงษ์',
  unit: 'month' as const,
  every: 1,
  startDate: '2026-01-30',
  note: null,
  isActive: true,
  nextDue: '2026-12-30',
};

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(listPlans).mockResolvedValue([plan]);
  jest.mocked(listCheckTypes).mockResolvedValue([{ id: 3, name: 'ล้างแอร์', items: ['ฟิลเตอร์สะอาด', 'น้ำไม่หยด'], isActive: true }]);
  jest.mocked(listCategories).mockResolvedValue([{ id: 2, name: 'เครื่องปรับอากาศ', sortOrder: 1, isActive: true, color: '#3366ff' }]);
});

test('the PM tab lists the rounds still to record, overdue first, and opens one', async () => {
  jest.mocked(getCalendar).mockResolvedValue({
    tickets: [],
    warranties: [],
    pm: [round(2, '2026-12-03', 'due'), round(1, '2026-11-20', 'overdue'), round(3, '2026-11-25', 'done')],
  });
  const user = userEvent.setup();
  await render(<PmScreen />);
  const rows = await screen.findAllByRole('button', { name: /ล้างแอร์/ });
  expect(rows.map((r) => r.props.accessibilityLabel)).toEqual([
    'ล้างแอร์ AC-0001 แอร์ เกินกำหนด 20/11/2569',
    'ล้างแอร์ AC-0002 แอร์ ครบกำหนด 03/12/2569',
  ]);
  await user.press(rows[0]!);
  expect(mockRouter.push).toHaveBeenCalledWith('/pm/1?due=2026-11-20');
});

test('the PM tab says when nothing is left to record', async () => {
  jest.mocked(getCalendar).mockResolvedValue({ tickets: [], warranties: [], pm: [] });
  await render(<PmScreen />);
  expect(await screen.findByText('ไม่มีงาน PM ที่ต้องบันทึกผล')).toBeTruthy();
});

test('recording needs every item answered, then saves a passing round', async () => {
  jest.mocked(recordInspection).mockResolvedValue({ result: 'pass', ticketId: null, ticketNo: null });
  const user = userEvent.setup();
  await render(<InspectScreen />);
  await screen.findByText('AC-0007 แอร์ · รอบวันที่ 30/11/2569');
  await user.press(screen.getByRole('button', { name: 'บันทึกผลตรวจ' }));
  expect(await screen.findByText('กรุณาบันทึกผลให้ครบทุกข้อ')).toBeTruthy();
  expect(recordInspection).not.toHaveBeenCalled();

  for (const item of ['1. ฟิลเตอร์สะอาด', '2. น้ำไม่หยด']) await user.press(screen.getAllByRole('radio', { name: 'ผ่าน' })[item.startsWith('1') ? 0 : 1]!);
  await user.type(screen.getByLabelText('หมายเหตุ'), 'เรียบร้อย');
  await user.press(screen.getByRole('button', { name: 'บันทึกผลตรวจ' }));
  expect(recordInspection).toHaveBeenCalledWith({}, { planId: 7, dueDate: '2026-11-30', results: [true, true], note: 'เรียบร้อย' });
  expect(await screen.findByText('บันทึกผลแล้ว: ผ่าน')).toBeTruthy();
});

test('a failed item can open a ticket, which needs a symptom and a category', async () => {
  jest.mocked(recordInspection).mockResolvedValue({ result: 'fail', ticketId: 't-9', ticketNo: 'RQ-2611-0009' });
  const user = userEvent.setup();
  await render(<InspectScreen />);
  await screen.findByText('AC-0007 แอร์ · รอบวันที่ 30/11/2569');
  await user.press(screen.getAllByRole('radio', { name: 'ผ่าน' })[0]!);
  await user.press(screen.getAllByRole('radio', { name: 'ไม่ผ่าน' })[1]!);
  await user.press(screen.getByRole('button', { name: 'บันทึกผลตรวจ' }));
  expect(await screen.findByText('กรุณากรอกอาการสำหรับใบแจ้งซ่อม')).toBeTruthy();
  expect(recordInspection).not.toHaveBeenCalled();

  await user.type(screen.getByLabelText('อาการสำหรับใบแจ้งซ่อม'), 'น้ำแอร์หยด');
  await user.press(screen.getByRole('radio', { name: 'เครื่องปรับอากาศ' }));
  await user.press(screen.getByRole('button', { name: 'บันทึกผลตรวจ' }));
  expect(recordInspection).toHaveBeenCalledWith({}, { planId: 7, dueDate: '2026-11-30', results: [true, false], note: '', ticket: { title: 'น้ำแอร์หยด', categoryId: 2 } });
  await user.press(await screen.findByRole('button', { name: 'เปิดใบแจ้งซ่อม RQ-2611-0009' }));
  expect(mockRouter.push).toHaveBeenCalledWith('/tickets/t-9');
});

test('a refusal from the database shows its Thai reason', async () => {
  jest.mocked(recordInspection).mockRejectedValue(new InspectionError('already_recorded'));
  const user = userEvent.setup();
  await render(<InspectScreen />);
  await screen.findByText('AC-0007 แอร์ · รอบวันที่ 30/11/2569');
  for (const r of screen.getAllByRole('radio', { name: 'ผ่าน' })) await user.press(r);
  await user.press(screen.getByRole('button', { name: 'บันทึกผลตรวจ' }));
  await waitFor(() => expect(screen.getByText('รอบนี้บันทึกผลไปแล้ว')).toBeTruthy());
});
