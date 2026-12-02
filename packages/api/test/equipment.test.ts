import { beforeAll, expect, test } from 'vitest';
import {
  DuplicateSerialError,
  EquipmentInUseError,
  ForbiddenError,
  createTicket,
  deleteEquipment,
  getEquipment,
  getEquipmentHistory,
  listEquipment,
  listEquipmentTypes,
  saveEquipment,
  saveEquipmentType,
  updateEquipmentPlacement,
} from '../src/index';
import { newCategory, newUser, service, ticketInput, type TestUser } from './helpers';

let reporter: TestUser, tech: TestUser, admin: TestUser;
const tag = crypto.randomUUID().slice(0, 8);

beforeAll(async () => {
  [reporter, tech, admin] = await Promise.all([newUser('reporter'), newUser('technician'), newUser('admin')]);
});

test('an admin registers equipment with an automatic tag and the register fields', async () => {
  const notebook = (await listEquipmentTypes(reporter.db)).find((t) => t.name === 'Notebook')!;
  const e = await saveEquipment(admin.db, {
    name: `nb ${tag}`,
    typeId: notebook.id,
    brand: 'Lenovo',
    hostName: `HOST-${tag}`,
    serialNo: `SN-${tag}`,
    purchaseDate: '2025-01-15',
    warrantyExpiresOn: '2028-01-15',
    departmentId: null,
    status: 'active',
  });
  expect(e).toMatchObject({ typeId: notebook.id, brand: 'Lenovo', purchaseDate: '2025-01-15', warrantyExpiresOn: '2028-01-15' });
  expect(e.assetTag).toMatch(/^AST-\d{5,}$/);
  expect((await listEquipment(reporter.db, { q: `host-${tag}` })).map((x) => x.id)).toEqual([e.id]);
  expect((await listEquipment(reporter.db, { q: 'lenovo' })).map((x) => x.id)).toContain(e.id);
  await expect(saveEquipment(admin.db, { name: 'dup', serialNo: ` sn-${tag} `, departmentId: null, status: 'active' })).rejects.toBeInstanceOf(DuplicateSerialError);
});

test('a technician registers equipment and moves it, but cannot change the rest', async () => {
  const e = await saveEquipment(tech.db, { name: `tech ${tag}`, departmentId: null, status: 'active' });
  const moved = await updateEquipmentPlacement(tech.db, e.id, { installLocation: 'ห้อง 9', userName: 'คุณบี', departmentId: null, note: 'ย้ายโต๊ะ' });
  expect(moved).toMatchObject({ installLocation: 'ห้อง 9', userName: 'คุณบี', note: 'ย้ายโต๊ะ' });
  await expect(saveEquipment(tech.db, { id: e.id, name: 'renamed', departmentId: null, status: 'active' })).rejects.toBeInstanceOf(ForbiddenError);
  expect((await getEquipment(reporter.db, e.id))?.name).toBe(`tech ${tag}`);
});

test('equipment history lists every ticket with the total cost; reporters cannot read it', async () => {
  const e = await saveEquipment(admin.db, { name: `hist ${tag}`, departmentId: null, status: 'active' });
  const category = await newCategory();
  const t = await createTicket(reporter.db, ticketInput(category, { equipmentId: e.id }));
  const set = await service.from('tickets').update({ status: 'closed', repair_cost: 450 }).eq('id', t.id);
  if (set.error) throw set.error;
  const h = await getEquipmentHistory(tech.db, e.id);
  expect(h.totalCost).toBe(450);
  expect(h.tickets).toEqual([expect.objectContaining({ id: t.id, ticketNo: t.ticketNo, status: 'closed', repairCost: 450 })]);
  await expect(getEquipmentHistory(reporter.db, e.id)).rejects.toBeInstanceOf(ForbiddenError);
});

test('an admin adds equipment types; pickers leave out inactive ones', async () => {
  const off = await saveEquipmentType(admin.db, { name: `type-${tag}`, isActive: false });
  expect((await listEquipmentTypes(reporter.db)).map((t) => t.id)).not.toContain(off.id);
  expect((await listEquipmentTypes(reporter.db, { includeInactive: true })).map((t) => t.id)).toContain(off.id);
});

test('an admin deletes equipment that no ticket uses; equipment with a ticket is refused', async () => {
  const free = await saveEquipment(admin.db, { name: `free ${tag}`, departmentId: null, status: 'active' });
  const used = await saveEquipment(admin.db, { name: `used ${tag}`, departmentId: null, status: 'active' });
  const categoryId = await newCategory();
  await createTicket(reporter.db, { ...ticketInput(categoryId), equipmentId: used.id });

  await expect(deleteEquipment(tech.db, free.id)).rejects.toBeInstanceOf(ForbiddenError);
  await expect(deleteEquipment(admin.db, used.id)).rejects.toBeInstanceOf(EquipmentInUseError);
  await deleteEquipment(admin.db, free.id);
  expect(await getEquipment(admin.db, free.id)).toBeNull();
  expect(await getEquipment(admin.db, used.id)).not.toBeNull();
});
