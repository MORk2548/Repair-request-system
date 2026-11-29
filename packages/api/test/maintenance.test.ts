import { beforeAll, expect, test } from 'vitest';
import {
  AssigneeRequiredError,
  CheckTypeInUseError,
  DuplicatePlanError,
  InspectionError,
  getInspection,
  listCategories,
  recordInspection,
  listCheckTypes,
  listPlans,
  saveCheckType,
  saveEquipment,
  savePlan,
} from '../src/index';
import { bangkokToday } from '@repair/core';
import { newUser, type TestUser } from './helpers';

let reporter: TestUser, tech: TestUser, admin: TestUser;
const tag = crypto.randomUUID().slice(0, 8);

beforeAll(async () => {
  [reporter, tech, admin] = await Promise.all([newUser('reporter'), newUser('technician'), newUser('admin')]);
});

test('an admin adds a check type and a plan; the technician sees it with its next round', async () => {
  const type = await saveCheckType(admin.db, { name: `ct-${tag}`, items: ['ล้างฝุ่น', ' ', 'เช็คพัดลม'], isActive: true });
  expect(type.items).toEqual(['ล้างฝุ่น', 'เช็คพัดลม']);
  const eq = await saveEquipment(admin.db, { name: `pm-${tag}`, departmentId: null, status: 'active' });
  const plan = await savePlan(admin.db, { equipmentId: eq.id, checkTypeId: type.id, assigneeId: tech.id, unit: 'day', every: 7, startDate: '2026-01-01', note: '', isActive: true });
  expect(plan).toMatchObject({ equipmentId: eq.id, unit: 'day', every: 7, note: null, isActive: true });

  const mine = await listPlans(tech.db, { today: '2026-01-10' });
  expect(mine.find((p) => p.id === plan.id)).toMatchObject({
    equipmentLabel: `${eq.assetTag} ${eq.name}`,
    checkTypeName: `ct-${tag}`,
    assigneeName: expect.stringMatching(/^technician-/),
    nextDue: '2026-01-15',
  });
  expect(await listPlans(reporter.db, { today: '2026-01-10' })).toEqual([]);
  expect((await listCheckTypes(tech.db)).map((c) => c.id)).toContain(type.id);

  await expect(
    savePlan(admin.db, { equipmentId: eq.id, checkTypeId: type.id, assigneeId: tech.id, unit: 'week', every: 1, startDate: '2026-01-01', note: '', isActive: true }),
  ).rejects.toBeInstanceOf(DuplicatePlanError);
  await expect(saveCheckType(admin.db, { id: type.id, name: type.name, items: type.items, isActive: false })).rejects.toBeInstanceOf(CheckTypeInUseError);
  await expect(
    savePlan(admin.db, { equipmentId: eq.id, checkTypeId: type.id, assigneeId: reporter.id, unit: 'week', every: 1, startDate: '2026-01-01', note: '', isActive: false }),
  ).rejects.toBeInstanceOf(AssigneeRequiredError);
});

test('the assignee records a round once; a failed check opens a ticket; errors map to classes', async () => {
  const type = await saveCheckType(admin.db, { name: `in-${tag}`, items: ['ข้อหนึ่ง', 'ข้อสอง'], isActive: true });
  const eq = await saveEquipment(admin.db, { name: `in-${tag}`, installLocation: 'ห้อง 3', departmentId: null, status: 'active' });
  const today = bangkokToday(new Date());
  const plan = await savePlan(admin.db, { equipmentId: eq.id, checkTypeId: type.id, assigneeId: tech.id, unit: 'day', every: 1, startDate: today, note: null, isActive: true });
  const category = (await listCategories(tech.db))[0]!;

  await expect(recordInspection(tech.db, { planId: plan.id, dueDate: today, results: [true] })).rejects.toBeInstanceOf(InspectionError);
  const r = await recordInspection(tech.db, { planId: plan.id, dueDate: today, results: [true, false], note: 'พัง', ticket: { title: 'พัดลมเสีย', categoryId: category.id } });
  expect(r).toMatchObject({ result: 'fail', ticketNo: expect.stringMatching(/^RQ-/) });
  const err = await recordInspection(tech.db, { planId: plan.id, dueDate: today, results: [true, true] }).catch((e: unknown) => e);
  expect(err).toBeInstanceOf(InspectionError);
  expect((err as InspectionError).reason).toBe('already_recorded');

  const saved = await getInspection(tech.db, plan.id, today);
  expect(saved).toMatchObject({ result: 'fail', note: 'พัง', results: [{ item: 'ข้อหนึ่ง', ok: true }, { item: 'ข้อสอง', ok: false }], ticketNo: r.ticketNo });
  expect(saved?.inspectorName).toMatch(/^technician-/);
  expect(await getInspection(tech.db, plan.id, '2000-01-01')).toBeNull();
});
