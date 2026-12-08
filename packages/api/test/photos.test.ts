import { beforeAll, expect, test } from 'vitest';
import { PhotoInvalidError, PhotoLimitError, ReasonRequiredError, attachPhoto, createTicket, getTicket, transitionTicket } from '../src/index';
import { newCategory, newUser, objectsIn, service, ticketInput, type TestUser } from './helpers';

let reporter: TestUser, otherReporter: TestUser;
let categoryId: number;

beforeAll(async () => {
  [reporter, otherReporter] = await Promise.all([newUser('reporter'), newUser('reporter')]);
  categoryId = await newCategory();
});

const png = (name = 'photo.png') => {
  const data = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' });
  return { data, mime: 'image/png', size: data.size, name };
};

const newTicket = async (owner = reporter) => (await createTicket(owner.db, ticketInput(categoryId))).id;

test('attached photos come back from getTicket with working signed URLs', async () => {
  const ticketId = await newTicket();
  const { id } = await attachPhoto(reporter.db, ticketId, png('front.png'));
  const detail = await getTicket(reporter.db, ticketId);
  expect(detail?.photos.map((p) => p.id)).toEqual([id]);
  const res = await fetch(detail!.photos[0]!.url);
  expect(res.status).toBe(200);
  expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([0x89, 0x50, 0x4e, 0x47]));
});

test('a photo whose file is gone is left out instead of failing the whole ticket', async () => {
  const ticketId = await newTicket();
  await attachPhoto(reporter.db, ticketId, png('kept.png'));
  const { id: goneId } = await attachPhoto(reporter.db, ticketId, png('gone.png'));
  const { data } = await service.from('ticket_attachments').select('storage_path').eq('id', goneId).single();
  // purge-photos removes files before rows, so a run that fails in between leaves this state
  await service.storage.from('ticket-photos').remove([data!.storage_path]);
  const detail = await getTicket(reporter.db, ticketId);
  expect(detail?.photos).toHaveLength(1);
  expect(detail?.photos[0]?.id).not.toBe(goneId);
});

test('a JPEG passed as an ArrayBuffer (the mobile app) is stored byte for byte as image/jpeg', async () => {
  const jpeg = Uint8Array.from(
    atob('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA='),
    (c) => c.charCodeAt(0),
  );
  const ticketId = await newTicket();
  await attachPhoto(reporter.db, ticketId, { data: jpeg.buffer, mime: 'image/jpeg', size: jpeg.byteLength, name: 'camera.jpg' });
  const res = await fetch((await getTicket(reporter.db, ticketId))!.photos[0]!.url);
  expect(res.headers.get('content-type')).toBe('image/jpeg');
  expect(new Uint8Array(await res.arrayBuffer())).toEqual(jpeg);
});

test('6th photo throws PhotoLimitError without uploading', async () => {
  const ticketId = await newTicket();
  for (let i = 0; i < 5; i++) await attachPhoto(reporter.db, ticketId, png());
  await expect(attachPhoto(reporter.db, ticketId, png())).rejects.toBeInstanceOf(PhotoLimitError);
  expect(await objectsIn(ticketId)).toHaveLength(5);
});

test('6 MB or image/gif photo throws PhotoInvalidError before any upload', async () => {
  const ticketId = await newTicket();
  const tooBig = await attachPhoto(reporter.db, ticketId, { ...png(), size: 6 * 1024 * 1024 }).catch((e: unknown) => e);
  expect(tooBig).toBeInstanceOf(PhotoInvalidError);
  expect((tooBig as PhotoInvalidError).reason).toBe('size');
  const gif = await attachPhoto(reporter.db, ticketId, { ...png(), mime: 'image/gif' }).catch((e: unknown) => e);
  expect(gif).toBeInstanceOf(PhotoInvalidError);
  expect((gif as PhotoInvalidError).reason).toBe('mime');
  expect(await objectsIn(ticketId)).toEqual([]);
});

test("a reporter cannot attach to another reporter's ticket", async () => {
  const ticketId = await newTicket(otherReporter);
  await expect(attachPhoto(reporter.db, ticketId, png())).rejects.toThrow();
  expect(await objectsIn(ticketId)).toEqual([]);
});

test('an upload whose attachment insert fails is removed', async () => {
  const ticketId = await newTicket();
  for (let i = 0; i < 4; i++) await attachPhoto(reporter.db, ticketId, png());
  // both calls count 4 before either inserts, so the second insert hits photo_limit after its upload
  const results = await Promise.allSettled([attachPhoto(reporter.db, ticketId, png()), attachPhoto(reporter.db, ticketId, png())]);
  const rejected = results.filter((r) => r.status === 'rejected');
  expect(rejected).toHaveLength(1);
  expect(rejected[0]!.reason).toBeInstanceOf(PhotoLimitError);
  expect(await objectsIn(ticketId)).toHaveLength(5);
});

test('the assignee adds after-repair photos and records a cost when finishing', async () => {
  const [tech, admin] = await Promise.all([newUser('technician'), newUser('admin')]);
  const t = await createTicket(reporter.db, ticketInput(categoryId));
  await attachPhoto(reporter.db, t.id, png('before.png'));
  const a = await transitionTicket(admin.db, { ticketId: t.id, to: 'assigned', expectedVersion: t.version, assigneeId: tech.id });
  const b = await transitionTicket(tech.db, { ticketId: t.id, to: 'in_progress', expectedVersion: a.version });
  await expect(attachPhoto(reporter.db, t.id, png('sneaky.png'), 'after')).rejects.toThrow();
  await attachPhoto(tech.db, t.id, png('after.png'), 'after');
  const done = await transitionTicket(tech.db, { ticketId: t.id, to: 'done', expectedVersion: b.version, resolution: 'เปลี่ยนสาย', cost: 1250.5 });
  expect(done.repairCost).toBe(1250.5);
  const detail = await getTicket(reporter.db, t.id);
  expect(detail?.photos.map((p) => p.kind)).toEqual(['before', 'after']);
  expect(detail?.repairCost).toBe(1250.5);
});

test('after photos have their own limit of five', async () => {
  const admin = await newUser('admin');
  const t = await createTicket(reporter.db, ticketInput(categoryId));
  for (let i = 0; i < 5; i++) await attachPhoto(reporter.db, t.id, png(`b${i}.png`));
  const a = await transitionTicket(admin.db, { ticketId: t.id, to: 'assigned', expectedVersion: t.version, assigneeId: (await newUser('technician')).id });
  await transitionTicket(admin.db, { ticketId: t.id, to: 'in_progress', expectedVersion: a.version });
  for (let i = 0; i < 5; i++) await attachPhoto(admin.db, t.id, png(`a${i}.png`), 'after');
  await expect(attachPhoto(admin.db, t.id, png('a5.png'), 'after')).rejects.toBeInstanceOf(PhotoLimitError);
});

test('sending a done ticket back needs a reason, which the timeline keeps', async () => {
  const [tech, admin] = await Promise.all([newUser('technician'), newUser('admin')]);
  const t = await createTicket(reporter.db, ticketInput(categoryId));
  const a = await transitionTicket(admin.db, { ticketId: t.id, to: 'assigned', expectedVersion: t.version, assigneeId: tech.id });
  const b = await transitionTicket(tech.db, { ticketId: t.id, to: 'in_progress', expectedVersion: a.version });
  const c = await transitionTicket(tech.db, { ticketId: t.id, to: 'done', expectedVersion: b.version, resolution: 'เปลี่ยนสาย' });
  await expect(transitionTicket(reporter.db, { ticketId: t.id, to: 'in_progress', expectedVersion: c.version })).rejects.toBeInstanceOf(ReasonRequiredError);
  await transitionTicket(reporter.db, { ticketId: t.id, to: 'in_progress', expectedVersion: c.version, reason: 'ยังดับอยู่' });
  expect((await getTicket(reporter.db, t.id))?.events.at(-1)).toMatchObject({ fromStatus: 'done', toStatus: 'in_progress', detail: 'ยังดับอยู่' });
});
