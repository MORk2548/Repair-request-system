import { render, screen, waitFor } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import type { Ticket } from '@repair/core';
import { beforeEach, expect, test, vi } from 'vitest';
import { attachPhoto, createTicket, createTicketOnBehalf, listEquipment } from '@repair/api';
import { shrinkPhotos } from '../lib/photos';
import { TicketForm } from './TicketForm';

vi.mock('@repair/api', () => ({ createTicket: vi.fn(), createTicketOnBehalf: vi.fn(), attachPhoto: vi.fn(), listEquipment: vi.fn() }));
vi.mock('../lib/photos', () => ({ shrinkPhotos: vi.fn() }));
vi.mock('../lib/supabase-browser', () => ({ createBrowserDb: () => ({}) }));
const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const categories = [
  { id: 1, name: 'ไฟฟ้า', sortOrder: 1, isActive: true, color: '#2563EB' },
  { id: 3, name: 'เครื่องปรับอากาศ', sortOrder: 3, isActive: true, color: '#2563EB' },
];

const ticket = { id: 't-1', ticketNo: 'RQ-2611-0001' } as Ticket;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(listEquipment).mockResolvedValue([]);
  vi.mocked(shrinkPhotos).mockImplementation(async (files) => files);
});

const setup = () => {
  const user = userEvent.setup();
  render(<TicketForm categories={categories} />);
  return user;
};

async function fill(user: UserEvent) {
  await user.type(screen.getByLabelText('หัวข้อ'), 'แอร์ไม่เย็น');
  await user.type(screen.getByLabelText('รายละเอียด'), 'ห้องประชุม 2 แอร์ไม่เย็น');
  await user.selectOptions(screen.getByLabelText('หมวดหมู่'), 'เครื่องปรับอากาศ');
  await user.type(screen.getByLabelText('สถานที่'), 'ตึก A ชั้น 3');
}

const png = (name: string) => new File(['x'], name, { type: 'image/png' });
const submitButton = () => screen.getByRole('button', { name: 'ส่งใบแจ้งซ่อม' });
const requestIds = () => vi.mocked(createTicket).mock.calls.map(([, input]) => input.clientRequestId);

test('shows Thai validation message for empty title and does not call createTicket', async () => {
  const user = setup();
  await user.click(submitButton());

  const title = screen.getByLabelText('หัวข้อ');
  expect(title.getAttribute('aria-invalid')).toBe('true');
  expect(document.getElementById(title.getAttribute('aria-describedby')!)?.textContent).toBe('กรุณากรอกหัวข้อ');
  expect(screen.getByText('กรุณาเลือกหมวดหมู่')).toBeTruthy();
  expect(createTicket).not.toHaveBeenCalled();
});

test('double click on submit calls createTicket once and the button stays disabled while sending', async () => {
  let resolve!: (t: Ticket) => void;
  vi.mocked(createTicket).mockReturnValue(new Promise((r) => (resolve = r)));
  const user = setup();
  await fill(user);

  await user.dblClick(submitButton());
  expect(createTicket).toHaveBeenCalledTimes(1);
  expect((submitButton() as HTMLButtonElement).disabled).toBe(true);

  resolve(ticket);
  await waitFor(() => expect(router.push).toHaveBeenCalledWith('/tickets'));
  expect(createTicket).toHaveBeenCalledTimes(1);
});

test('a failed createTicket keeps the typed title and the retry reuses the same clientRequestId', async () => {
  vi.mocked(createTicket).mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(ticket);
  const user = setup();
  await fill(user);

  await user.click(submitButton());
  expect(await screen.findByText('ส่งใบแจ้งซ่อมไม่สำเร็จ กรุณาลองอีกครั้ง')).toBeTruthy();
  expect((screen.getByLabelText('หัวข้อ') as HTMLInputElement).value).toBe('แอร์ไม่เย็น');

  await user.click(submitButton());
  await waitFor(() => expect(router.push).toHaveBeenCalledWith('/tickets'));
  expect(requestIds()).toHaveLength(2);
  expect(requestIds()[1]).toBe(requestIds()[0]);
});

test('photo upload failure keeps the ticket and shows retry button', async () => {
  vi.mocked(createTicket).mockResolvedValue(ticket);
  vi.mocked(attachPhoto)
    .mockResolvedValueOnce({ id: 1 })
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValueOnce({ id: 2 });
  const user = setup();
  await fill(user);
  await user.upload(screen.getByLabelText('รูป'), [png('a.png'), png('b.png')]);

  await user.click(submitButton());
  expect(await screen.findByText('สร้างใบแจ้งซ่อมแล้ว แต่อัปโหลดรูปไม่สำเร็จ')).toBeTruthy();
  expect(router.push).not.toHaveBeenCalled();

  await user.click(screen.getByRole('button', { name: 'ลองอัปโหลดรูปอีกครั้ง' }));
  await waitFor(() => expect(router.push).toHaveBeenCalledWith('/tickets'));
  expect(vi.mocked(attachPhoto).mock.calls.map(([, id, file]) => [id, file.name])).toEqual([
    ['t-1', 'a.png'],
    ['t-1', 'b.png'],
    ['t-1', 'b.png'],
  ]);
  expect(createTicket).toHaveBeenCalledTimes(1);
});

test('picking equipment fills the location, which stays editable', async () => {
  vi.mocked(listEquipment).mockResolvedValue([
    { id: 7, assetTag: 'AC-0001', name: 'แอร์ห้องประชุมใหญ่', installLocation: 'อาคาร A ชั้น 2', model: null, serialNo: null, monitorModel: null, monitorSerialNo: null, userName: null, departmentId: null, branchId: null, typeId: null, brand: null, hostName: null, purchaseDate: null, warrantyExpiresOn: null, note: null, status: 'active' },
  ]);
  vi.mocked(createTicket).mockResolvedValue(ticket);
  const user = setup();
  await user.type(screen.getByLabelText('หัวข้อ'), 'แอร์ไม่เย็น');
  await user.type(screen.getByLabelText('รายละเอียด'), 'ไม่เย็น');
  await user.selectOptions(screen.getByLabelText('หมวดหมู่'), 'เครื่องปรับอากาศ');

  await user.type(screen.getByLabelText('อุปกรณ์ (ไม่บังคับ)'), 'AC-0');
  await user.click(await screen.findByRole('button', { name: /AC-0001/ }));
  const location = screen.getByLabelText('สถานที่') as HTMLInputElement;
  expect(location.value).toBe('อาคาร A ชั้น 2');
  expect(listEquipment).toHaveBeenLastCalledWith({}, { q: 'AC-0' });

  await user.type(location, ' ห้อง 201');
  await user.click(submitButton());
  await waitFor(() => expect(createTicket).toHaveBeenCalled());
  expect(vi.mocked(createTicket).mock.calls[0]![1]).toMatchObject({ equipmentId: 7, location: 'อาคาร A ชั้น 2 ห้อง 201' });
});

test('equipment from a scanned label starts picked, with its location and branch', async () => {
  vi.mocked(createTicket).mockResolvedValue(ticket);
  const user = userEvent.setup();
  const branches = [
    { id: 1, name: 'สำนักงานใหญ่', isActive: true },
    { id: 2, name: 'สาขา 2', isActive: true },
  ];
  const equipment = { id: 7, assetTag: 'AC-0001', name: 'แอร์ห้องประชุมใหญ่', installLocation: 'อาคาร A ชั้น 2', model: null, serialNo: null, monitorModel: null, monitorSerialNo: null, userName: null, departmentId: null, branchId: 2, typeId: null, brand: null, hostName: null, purchaseDate: null, warrantyExpiresOn: null, note: null, status: 'active' as const };
  render(<TicketForm categories={categories} branches={branches} defaultBranchId={1} equipment={equipment} />);

  expect((screen.getByLabelText('อุปกรณ์ (ไม่บังคับ)') as HTMLInputElement).value).toBe('AC-0001 แอร์ห้องประชุมใหญ่');
  expect((screen.getByLabelText('สถานที่') as HTMLInputElement).value).toBe('อาคาร A ชั้น 2');
  expect((screen.getByLabelText('สาขา') as HTMLSelectElement).value).toBe('2');

  await user.type(screen.getByLabelText('หัวข้อ'), 'แอร์ไม่เย็น');
  await user.type(screen.getByLabelText('รายละเอียด'), 'ไม่เย็น');
  await user.selectOptions(screen.getByLabelText('หมวดหมู่'), 'เครื่องปรับอากาศ');
  await user.click(submitButton());
  await waitFor(() => expect(createTicket).toHaveBeenCalled());
  expect(vi.mocked(createTicket).mock.calls[0]![1]).toMatchObject({ equipmentId: 7, branchId: 2 });
});

test('a large camera photo is shrunk before it is listed and uploaded', async () => {
  vi.mocked(createTicket).mockResolvedValue(ticket);
  vi.mocked(attachPhoto).mockResolvedValue({ id: 1 });
  const small = new File([new Uint8Array(300_000)], 'IMG_0001.jpg', { type: 'image/jpeg' });
  vi.mocked(shrinkPhotos).mockResolvedValue([small]);
  const user = setup();
  await fill(user);
  await user.upload(screen.getByLabelText('รูป'), new File([new Uint8Array(8 * 1024 * 1024)], 'IMG_0001.JPG', { type: 'image/jpeg' }));

  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByRole('button', { name: 'ลบรูป IMG_0001.jpg' })).toBeTruthy();
  await user.click(submitButton());
  await waitFor(() => expect(router.push).toHaveBeenCalledWith('/tickets'));
  expect(attachPhoto).toHaveBeenCalledWith({}, 't-1', { data: small, mime: 'image/jpeg', size: 300_000, name: 'IMG_0001.jpg' });
});

test('a sixth photo is refused with a Thai message', async () => {
  const user = setup();
  const input = screen.getByLabelText('รูป');
  await user.upload(input, [1, 2, 3, 4, 5].map((i) => png(`${i}.png`)));
  expect(screen.queryByText('แนบรูปได้ไม่เกิน 5 รูป')).toBeNull();

  await user.upload(input, png('6.png'));
  expect(screen.getByText('แนบรูปได้ไม่เกิน 5 รูป')).toBeTruthy();
  expect(screen.getAllByRole('button', { name: /^ลบรูป/ })).toHaveLength(5);
});

test('the branch starts at the reporter branch, follows picked equipment and is sent', async () => {
  vi.mocked(createTicket).mockResolvedValue(ticket);
  vi.mocked(listEquipment).mockResolvedValue([
    { id: 9, assetTag: 'AC-0009', name: 'แอร์', installLocation: 'ห้อง 9', branchId: 2 } as Awaited<ReturnType<typeof listEquipment>>[number],
  ]);
  const branches = [
    { id: 1, name: 'สำนักงานใหญ่', isActive: true },
    { id: 2, name: 'สาขา 2', isActive: true },
  ];
  const user = userEvent.setup();
  render(<TicketForm categories={categories} branches={branches} defaultBranchId={1} />);
  expect((screen.getByLabelText('สาขา') as HTMLSelectElement).value).toBe('1');
  await user.type(screen.getByLabelText('อุปกรณ์ (ไม่บังคับ)'), 'AC');
  await user.click(await screen.findByRole('button', { name: /AC-0009/ }));
  expect((screen.getByLabelText('สาขา') as HTMLSelectElement).value).toBe('2');
  await fill(user);
  await user.click(submitButton());
  await waitFor(() => expect(createTicket).toHaveBeenCalled());
  expect(vi.mocked(createTicket).mock.calls[0]![1]).toMatchObject({ branchId: 2, equipmentId: 9 });
});

test('without branches the form shows no branch field and sends no branch', async () => {
  vi.mocked(createTicket).mockResolvedValue(ticket);
  const user = setup();
  expect(screen.queryByLabelText('สาขา')).toBeNull();
  await fill(user);
  await user.click(submitButton());
  await waitFor(() => expect(createTicket).toHaveBeenCalled());
  expect(vi.mocked(createTicket).mock.calls[0]![1].branchId).toBeNull();
});

const R1 = '5eed0000-0000-0000-0000-000000000005';
const reporters = [{ id: R1, displayName: 'ณัฐวุฒิ ใจดี', branchId: 2 }];
const branchList = [
  { id: 1, name: 'สำนักงานใหญ่', isActive: true },
  { id: 2, name: 'สาขา 2', isActive: true },
];

test('an admin must pick the reporter and channel before the ticket is sent', async () => {
  const user = userEvent.setup();
  render(<TicketForm categories={categories} reporters={reporters} />);
  await fill(user);
  await user.click(submitButton());
  expect(screen.getByText('กรุณาเลือกผู้แจ้งจากรายชื่อ')).toBeTruthy();
  expect(screen.getByText('กรุณาเลือกช่องทางที่รับแจ้ง')).toBeTruthy();
  expect(createTicketOnBehalf).not.toHaveBeenCalled();
});

test('an admin records a ticket for the reporter, whose branch becomes the default', async () => {
  vi.mocked(createTicketOnBehalf).mockResolvedValue(ticket);
  const user = userEvent.setup();
  render(<TicketForm categories={categories} branches={branchList} defaultBranchId={1} reporters={reporters} />);
  await user.selectOptions(screen.getByLabelText('ผู้แจ้ง'), 'ณัฐวุฒิ ใจดี');
  await user.selectOptions(screen.getByLabelText('ช่องทางที่รับแจ้ง'), 'โทรศัพท์');
  expect((screen.getByLabelText('สาขา') as HTMLSelectElement).value).toBe('2');
  await fill(user);
  await user.click(submitButton());
  await waitFor(() => expect(createTicketOnBehalf).toHaveBeenCalled());
  const [, who, input] = vi.mocked(createTicketOnBehalf).mock.calls[0]!;
  expect(who).toEqual({ reporterId: R1, channel: 'phone' });
  expect(input).toMatchObject({ branchId: 2, title: 'แอร์ไม่เย็น' });
  expect(createTicket).not.toHaveBeenCalled();
});
