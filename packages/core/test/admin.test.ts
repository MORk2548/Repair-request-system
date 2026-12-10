import { expect, test } from 'vitest';
import { branchSchema, categorySchema, createUserSchema, equipmentSchema, myProfileSchema, profileSetupSchema, technicianEquipmentSchema, updateUserSchema } from '../src/index';

const firstMessage = (r: { success: boolean; error?: { issues: { message: string }[] } }) => r.error?.issues[0]?.message;

test('createUserSchema trims and lower-cases the email and explains a bad one in Thai', () => {
  expect(createUserSchema.parse({ email: ' New@Test.Local ', displayName: 'ก', role: 'reporter', departmentId: null }).email).toBe('new@test.local');
  expect(firstMessage(createUserSchema.safeParse({ email: 'nope', displayName: 'ก', role: 'reporter', departmentId: null }))).toBe(
    'กรุณากรอกอีเมลให้ถูกต้อง',
  );
});

test('equipmentSchema stores blank optional text as null', () => {
  const v = equipmentSchema.parse({
    assetTag: 'A-1',
    name: 'front 01',
    model: ' OptiPlex 3070 ',
    serialNo: ' ',
    monitorModel: '',
    monitorSerialNo: ' ',
    userName: '',
    departmentId: null,
    installLocation: '',
    status: 'active',
  });
  expect(v).toMatchObject({ model: 'OptiPlex 3070', serialNo: null, monitorModel: null, monitorSerialNo: null, userName: null, installLocation: null });
});

test("updateUserSchema accepts the seed users' ids, which carry no RFC version digit", () => {
  expect(updateUserSchema.safeParse({ userId: '5eed0000-0000-0000-0000-000000000001', isActive: false }).success).toBe(true);
});

test('branchSchema trims the name and explains a missing or long one in Thai', () => {
  expect(branchSchema.parse({ name: ' สาขา 2 ', isActive: true }).name).toBe('สาขา 2');
  expect(firstMessage(branchSchema.safeParse({ name: ' ', isActive: true }))).toBe('กรุณากรอกชื่อสาขา');
  expect(firstMessage(branchSchema.safeParse({ name: 'ก'.repeat(81), isActive: true }))).toBe('ชื่อสาขายาวได้ไม่เกิน 80 ตัวอักษร');
});

test('a new user has no branch unless one is given', () => {
  const base = { email: 'a@b.test', displayName: 'ก', role: 'reporter', departmentId: null };
  expect(createUserSchema.parse(base).branchId).toBeNull();
  expect(createUserSchema.parse({ ...base, branchId: 2 }).branchId).toBe(2);
  expect(updateUserSchema.parse({ userId: '5eed0000-0000-0000-0000-000000000001', branchId: null }).branchId).toBeNull();
});

test('a category color must be #RRGGBB and may be left out', () => {
  expect(categorySchema.parse({ name: 'ไฟฟ้า', sortOrder: 1, isActive: true }).color).toBeUndefined();
  expect(categorySchema.parse({ name: 'ไฟฟ้า', sortOrder: 1, isActive: true, color: '#0f766e' }).color).toBe('#0f766e');
  expect(firstMessage(categorySchema.safeParse({ name: 'ไฟฟ้า', sortOrder: 1, isActive: true, color: 'red' }))).toBe('สีต้องอยู่ในรูปแบบ #RRGGBB');
});

test('equipmentSchema takes the register fields: type, brand, host name, dates and note', () => {
  const base = { assetTag: '', name: 'pc', departmentId: null, status: 'defect' as const };
  const v = equipmentSchema.parse({ ...base, typeId: 2, brand: ' Dell ', hostName: 'ACC-01', purchaseDate: '2025-01-15', warrantyExpiresOn: '', note: ' ', branchId: 3 });
  expect(v).toMatchObject({ assetTag: '', typeId: 2, brand: 'Dell', hostName: 'ACC-01', purchaseDate: '2025-01-15', warrantyExpiresOn: null, note: null, branchId: 3, status: 'defect' });
  expect(equipmentSchema.parse(base)).toMatchObject({ typeId: null, brand: null, purchaseDate: null });
  expect(firstMessage(equipmentSchema.safeParse({ ...base, purchaseDate: '15/01/2025' }))).toBe('วันที่ต้องอยู่ในรูปแบบ ปปปป-ดด-วว (ค.ศ.)');
  expect(firstMessage(equipmentSchema.safeParse({ ...base, purchaseDate: '2025-02-30' }))).toBe('วันที่ต้องอยู่ในรูปแบบ ปปปป-ดด-วว (ค.ศ.)');
});

test('technicianEquipmentSchema takes only where it is and who holds it', () => {
  expect(technicianEquipmentSchema.parse({ installLocation: ' ห้อง 5 ', userName: '', departmentId: 2, note: 'ย้าย' })).toEqual({
    installLocation: 'ห้อง 5',
    userName: null,
    departmentId: 2,
    note: 'ย้าย',
  });
});

test('myProfileSchema trims the name, keeps a phone in its written form and turns a blank phone into null', () => {
  expect(myProfileSchema.parse({ displayName: '  สมชาย ใจดี ', phone: ' 081-234 5678 ' })).toEqual({ displayName: 'สมชาย ใจดี', phone: '081-234 5678' });
  expect(myProfileSchema.parse({ displayName: 'สมชาย', phone: '  ' })).toEqual({ displayName: 'สมชาย', phone: null });
  expect(myProfileSchema.parse({ displayName: 'สมชาย', phone: '+66 (2) 123-4567' }).phone).toBe('+66 (2) 123-4567');
});

test('myProfileSchema refuses a blank name and a phone with letters or the wrong length, in Thai', () => {
  const message = (input: { displayName: string; phone: string }) => {
    const r = myProfileSchema.safeParse(input);
    return r.success ? null : r.error.issues[0]?.message;
  };
  const rule = 'เบอร์โทรใช้ได้เฉพาะตัวเลข เว้นวรรค ขีด วงเล็บ หรือ + ยาว 9–20 ตัว';
  expect(message({ displayName: ' ', phone: '' })).toBe('กรุณากรอกชื่อ');
  expect(message({ displayName: 'ก', phone: 'โทร 0812345678' })).toBe(rule);
  expect(message({ displayName: 'ก', phone: '1234' })).toBe(rule);
  expect(message({ displayName: 'ก', phone: '0'.repeat(21) })).toBe(rule);
});

test('profileSetupSchema keeps the username as typed and needs a phone', () => {
  expect(profileSetupSchema.parse({ username: ' Somchai.K ', phone: ' 081-234 5678 ' })).toEqual({ username: 'Somchai.K', phone: '081-234 5678' });
  expect(firstMessage(profileSetupSchema.safeParse({ username: 'somchai', phone: ' ' }))).toBe('กรุณากรอกเบอร์โทร');
  expect(firstMessage(profileSetupSchema.safeParse({ username: 'somchai', phone: 'โทร 0812345678' }))).toBe(
    'เบอร์โทรใช้ได้เฉพาะตัวเลข เว้นวรรค ขีด วงเล็บ หรือ + ยาว 9–20 ตัว',
  );
});

test('a username takes only A-Z, a-z, 0-9, dot, underscore and hyphen, 3 to 30 of them, in Thai', () => {
  const rule = 'ชื่อผู้ใช้ใช้ได้เฉพาะ A-Z a-z 0-9 . _ - ยาว 3–30 ตัว';
  const message = (username: string) => firstMessage(profileSetupSchema.safeParse({ username, phone: '081-234 5678' }));
  expect(message('')).toBe('กรุณากรอกชื่อผู้ใช้');
  expect(message('สมชาย')).toBe(rule);
  expect(message('ab')).toBe(rule);
  expect(message('a'.repeat(31))).toBe(rule);
  expect(message('som chai')).toBe(rule);
  expect(message('somchai@x')).toBe(rule);
  expect(updateUserSchema.parse({ userId: '5eed0000-0000-0000-0000-000000000001', username: 'Admin' }).username).toBe('Admin');
});
