import { expect, test } from 'vitest';
import { EQUIPMENT_CSV_COLUMNS, IMPORT_SKIP_REASONS, equipmentCsvTemplate, parseCsv, parseEquipmentCsv } from '../src/index';

const header = EQUIPMENT_CSV_COLUMNS.join(',');

test('the template is UTF-8 with a BOM, the Thai header and one example row', () => {
  const t = equipmentCsvTemplate();
  expect(t.startsWith('﻿')).toBe(true);
  const lines = t.slice(1).trim().split('\r\n');
  expect(lines[0]).toBe(header);
  expect(lines).toHaveLength(2);
  expect(parseEquipmentCsv(t).errors).toEqual([]);
});

test('parseCsv handles quotes, commas, doubled quotes and line breaks inside a field', () => {
  expect(parseCsv('a,"b, c","say ""hi""","two\nlines"\r\n1,2,3,4\n')).toEqual([
    ['a', 'b, c', 'say "hi"', 'two\nlines'],
    ['1', '2', '3', '4'],
  ]);
});

test('rows become equipment with their line numbers; blanks become null', () => {
  const csv = `﻿${header}\n,PC บัญชี 1,Desktop PC,Dell,OptiPlex,SN-1,ACC-01,สำนักงานใหญ่,ห้องบัญชี,คุณเอ,ฝ่ายบัญชี,2025-01-15,,\n`;
  const r = parseEquipmentCsv(csv);
  expect(r.errors).toEqual([]);
  expect(r.rows).toEqual([
    {
      line: 2,
      assetTag: '',
      name: 'PC บัญชี 1',
      typeName: 'Desktop PC',
      brand: 'Dell',
      model: 'OptiPlex',
      serialNo: 'SN-1',
      hostName: 'ACC-01',
      branchName: 'สำนักงานใหญ่',
      installLocation: 'ห้องบัญชี',
      userName: 'คุณเอ',
      departmentName: 'ฝ่ายบัญชี',
      purchaseDate: '2025-01-15',
      warrantyExpiresOn: null,
      note: null,
    },
  ]);
});

test('a wrong header, a missing name, a bad date and a missing type are reported by line', () => {
  expect(parseEquipmentCsv('a,b\n1,2').errors).toEqual([{ line: 1, message: 'หัวคอลัมน์ไม่ตรงกับแบบฟอร์มนำเข้า กรุณาดาวน์โหลดแบบฟอร์มใหม่' }]);
  const r = parseEquipmentCsv(`${header}\n,,Notebook,,,,,,,,,,,\n,PC,,,,,,,,,,,,\n,PC2,Notebook,,,,,,,,,15/01/2025,,\n`);
  expect(r.rows).toEqual([]);
  expect(r.errors).toEqual([
    { line: 2, message: 'กรุณากรอกชื่ออุปกรณ์' },
    { line: 3, message: 'กรุณากรอกประเภท' },
    { line: 4, message: 'วันที่ต้องอยู่ในรูปแบบ ปปปป-ดด-วว (ค.ศ.)' },
  ]);
});

test('empty lines are ignored and an empty file has no rows', () => {
  expect(parseEquipmentCsv(`${header}\n\n`)).toEqual({ rows: [], errors: [{ line: 1, message: 'ไม่มีรายการในไฟล์' }] });
});

test('every skip reason the database returns has a Thai message', () => {
  expect(Object.values(IMPORT_SKIP_REASONS).every((m) => m.length > 0)).toBe(true);
  expect(IMPORT_SKIP_REASONS.duplicate_serial).toBe('หมายเลขเครื่องซ้ำกับที่มีอยู่แล้ว');
});
