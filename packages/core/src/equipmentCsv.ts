// Importing equipment from a CSV file: the fixed Thai header, a template to download, the parser, and the Thai text
// of each reason import_equipment() (0019_import_equipment.sql) gives for a skipped row.

export const EQUIPMENT_CSV_COLUMNS = [
  'รหัสทรัพย์สิน',
  'ชื่ออุปกรณ์',
  'ประเภท',
  'ยี่ห้อ',
  'รุ่น',
  'หมายเลขเครื่อง (SN)',
  'ชื่อเครื่อง',
  'สาขา',
  'สถานที่ติดตั้ง',
  'ผู้ใช้งาน',
  'แผนก',
  'วันที่ซื้อ',
  'วันหมดประกัน',
  'หมายเหตุ',
] as const;

const FIELDS = [
  'assetTag',
  'name',
  'typeName',
  'brand',
  'model',
  'serialNo',
  'hostName',
  'branchName',
  'installLocation',
  'userName',
  'departmentName',
  'purchaseDate',
  'warrantyExpiresOn',
  'note',
] as const;

export type EquipmentCsvRow = { line: number; assetTag: string; name: string; typeName: string } & Record<
  Exclude<(typeof FIELDS)[number], 'assetTag' | 'name' | 'typeName'>,
  string | null
>;
export type CsvError = { line: number; message: string };

export const IMPORT_SKIP_REASONS = {
  duplicate_serial: 'หมายเลขเครื่องซ้ำกับที่มีอยู่แล้ว',
  duplicate_name_type: 'ไม่มีหมายเลขเครื่อง และมีอุปกรณ์ชื่อและประเภทเดียวกันอยู่แล้ว',
  duplicate_tag: 'รหัสทรัพย์สินซ้ำกับที่มีอยู่แล้ว',
  unknown_type: 'ไม่มีประเภทนี้ในระบบ',
  unknown_branch: 'ไม่มีสาขานี้ในระบบ',
  unknown_department: 'ไม่มีแผนกนี้ในระบบ',
  inactive_type: 'ประเภทนี้ถูกปิดใช้งานแล้ว',
  inactive_branch: 'สาขานี้ถูกปิดใช้งานแล้ว',
  inactive_department: 'แผนกนี้ถูกปิดใช้งานแล้ว',
  invalid: 'ข้อมูลไม่ถูกต้อง',
} as const;
export type ImportSkipReason = keyof typeof IMPORT_SKIP_REASONS;

const quoteCell = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

// a BOM so Excel opens the Thai text as UTF-8
export const equipmentCsvTemplate = (): string =>
  '﻿' +
  [
    EQUIPMENT_CSV_COLUMNS.join(','),
    ['', 'PC ฝ่ายบัญชี 1', 'Desktop PC', 'Dell', 'OptiPlex 3070', 'CF85R33', 'ACC-01', '', 'อาคาร A ชั้น 3', 'คุณเอ', '', '2025-01-15', '2028-01-15', '']
      .map(quoteCell)
      .join(','),
  ].join('\r\n') +
  '\r\n';

// RFC 4180: quoted fields may hold commas, doubled quotes and line breaks
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);

export function parseEquipmentCsv(text: string): { rows: EquipmentCsvRow[]; errors: CsvError[] } {
  const table = parseCsv(text.replace(/^﻿/, ''));
  const head = (table[0] ?? []).map((h) => h.trim());
  if (head.length !== EQUIPMENT_CSV_COLUMNS.length || head.some((h, i) => h !== EQUIPMENT_CSV_COLUMNS[i])) {
    return { rows: [], errors: [{ line: 1, message: 'หัวคอลัมน์ไม่ตรงกับแบบฟอร์มนำเข้า กรุณาดาวน์โหลดแบบฟอร์มใหม่' }] };
  }
  const rows: EquipmentCsvRow[] = [];
  const errors: CsvError[] = [];
  // a quoted line break makes one record span lines, so line numbers follow the records' first lines
  let line = 1;
  for (const cells of table.slice(1)) {
    line += 1;
    const span = cells.join(',').split('\n').length - 1;
    if (cells.every((c) => c.trim() === '')) {
      line += span;
      continue;
    }
    const v = Object.fromEntries(FIELDS.map((f, i) => [f, (cells[i] ?? '').trim()])) as Record<(typeof FIELDS)[number], string>;
    const message = !v.name
      ? 'กรุณากรอกชื่ออุปกรณ์'
      : !v.typeName
        ? 'กรุณากรอกประเภท'
        : [v.purchaseDate, v.warrantyExpiresOn].some((d) => d && !isDay(d))
          ? 'วันที่ต้องอยู่ในรูปแบบ ปปปป-ดด-วว (ค.ศ.)'
          : null;
    if (message) errors.push({ line, message });
    else {
      const blankToNull = (s: string) => s || null;
      rows.push({
        line,
        assetTag: v.assetTag,
        name: v.name,
        typeName: v.typeName,
        brand: blankToNull(v.brand),
        model: blankToNull(v.model),
        serialNo: blankToNull(v.serialNo),
        hostName: blankToNull(v.hostName),
        branchName: blankToNull(v.branchName),
        installLocation: blankToNull(v.installLocation),
        userName: blankToNull(v.userName),
        departmentName: blankToNull(v.departmentName),
        purchaseDate: blankToNull(v.purchaseDate),
        warrantyExpiresOn: blankToNull(v.warrantyExpiresOn),
        note: blankToNull(v.note),
      });
    }
    line += span;
  }
  if (rows.length === 0 && errors.length === 0) errors.push({ line: 1, message: 'ไม่มีรายการในไฟล์' });
  return { rows, errors };
}
