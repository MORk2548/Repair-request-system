import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { CsvButton } from './ReportTools';

test('the CSV button downloads the rows as a UTF-8 CSV file', async () => {
  const blobs: Blob[] = [];
  vi.stubGlobal('URL', { createObjectURL: (b: Blob) => (blobs.push(b), 'blob:x'), revokeObjectURL: vi.fn() });
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  render(<CsvButton label="ส่งออก CSV (สรุป)" filename="r.csv" rows={[['สาขา', 'จำนวน'], ['สำนักงานใหญ่', 3]]} />);
  await userEvent.setup().click(screen.getByRole('button', { name: 'ส่งออก CSV (สรุป)' }));
  expect(click).toHaveBeenCalled();
  // Blob.text() drops the BOM when it decodes, so the first bytes are checked as bytes
  expect([...new Uint8Array(await blobs[0]!.arrayBuffer()).slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  expect(await blobs[0]!.text()).toBe('สาขา,จำนวน\r\nสำนักงานใหญ่,3\r\n');
  vi.unstubAllGlobals();
});

test('a table with only its header cannot be exported', () => {
  render(<CsvButton label="ส่งออก" filename="r.csv" rows={[['สาขา']]} />);
  expect((screen.getByRole('button', { name: 'ส่งออก' }) as HTMLButtonElement).disabled).toBe(true);
});
