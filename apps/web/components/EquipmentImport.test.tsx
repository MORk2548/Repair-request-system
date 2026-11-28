import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { importEquipment } from '@repair/api';
import { EQUIPMENT_CSV_COLUMNS } from '@repair/core';
import { beforeEach, expect, test, vi } from 'vitest';
import { EquipmentImport } from './EquipmentImport';

vi.mock('@repair/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@repair/api')>()), importEquipment: vi.fn() }));
vi.mock('../lib/supabase-browser', () => ({ createBrowserDb: () => ({}) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

beforeEach(() => vi.resetAllMocks());

const file = (text: string) => new File([text], 'eq.csv', { type: 'text/csv' });
const header = EQUIPMENT_CSV_COLUMNS.join(',');

test('a file with mistakes lists them by line and sends nothing', async () => {
  const u = userEvent.setup();
  render(<EquipmentImport />);
  await u.upload(screen.getByLabelText('นำเข้า CSV'), file(`${header}\n,,Notebook,,,,,,,,,,,\n`));
  expect((await screen.findByRole('alert')).textContent).toContain('บรรทัด 2: กรุณากรอกชื่ออุปกรณ์');
  expect(importEquipment).not.toHaveBeenCalled();
});

test('a clean file is imported and the skipped lines are explained', async () => {
  vi.mocked(importEquipment).mockResolvedValue({ inserted: 1, skipped: [{ line: 3, reason: 'duplicate_serial', message: 'หมายเลขเครื่องซ้ำกับที่มีอยู่แล้ว' }] });
  const u = userEvent.setup();
  render(<EquipmentImport />);
  await u.upload(screen.getByLabelText('นำเข้า CSV'), file(`${header}\n,pc1,Notebook,,,SN1,,,,,,,,\n,pc2,Notebook,,,SN2,,,,,,,,\n`));
  await waitFor(() => expect(screen.getByRole('status').textContent).toContain('นำเข้าแล้ว 1 รายการ ข้าม 1 รายการ'));
  expect(screen.getByRole('status').textContent).toContain('บรรทัด 3: หมายเลขเครื่องซ้ำกับที่มีอยู่แล้ว');
  expect(vi.mocked(importEquipment).mock.calls[0]![1].map((r) => r.serialNo)).toEqual(['SN1', 'SN2']);
});
