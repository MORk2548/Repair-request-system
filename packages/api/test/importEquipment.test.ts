import { expect, test } from 'vitest';
import { ForbiddenError, importEquipment, listEquipment } from '../src/index';
import { EQUIPMENT_CSV_COLUMNS, parseEquipmentCsv } from '@repair/core';
import { newUser } from './helpers';

test('an admin imports parsed CSV rows; a second import of the same file adds nothing', async () => {
  const [admin, tech] = await Promise.all([newUser('admin'), newUser('technician')]);
  const tag = crypto.randomUUID().slice(0, 8);
  const csv = `${EQUIPMENT_CSV_COLUMNS.join(',')}\n,ie-${tag},Notebook,,,SN-${tag},,,,,,,,\n,ie-bad-${tag},Toaster,,,,,,,,,,,\n`;
  const { rows } = parseEquipmentCsv(csv);
  await expect(importEquipment(tech.db, rows)).rejects.toBeInstanceOf(ForbiddenError);
  expect(await importEquipment(admin.db, rows)).toEqual({ inserted: 1, skipped: [{ line: 3, reason: 'unknown_type', message: 'ไม่มีประเภทนี้ในระบบ' }] });
  expect((await importEquipment(admin.db, rows)).skipped.map((s) => s.reason)).toEqual(['duplicate_serial', 'unknown_type']);
  expect((await listEquipment(admin.db, { q: `SN-${tag}` })).map((e) => e.name)).toEqual([`ie-${tag}`]);
});
