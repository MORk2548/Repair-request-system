import { expect, test } from 'vitest';
import { INTAKE_CHANNELS, INTAKE_CHANNEL_LABELS, buildEmail, intakeNote, messageFor, onBehalfSchema, recipientsFor } from '../src/index';

test('every channel has a Thai label', () => {
  expect(INTAKE_CHANNELS.map((c) => INTAKE_CHANNEL_LABELS[c])).toEqual(['โทรศัพท์', 'มาแจ้งด้วยตนเอง', 'อีเมล']);
});

test('onBehalfSchema asks for a reporter and a channel in Thai', () => {
  const first = (v: unknown) => onBehalfSchema.safeParse(v).error?.issues[0]?.message;
  expect(first({ reporterId: '', channel: 'phone' })).toBe('กรุณาเลือกผู้แจ้งจากรายชื่อ');
  expect(first({ reporterId: '5eed0000-0000-0000-0000-000000000005', channel: 'self' })).toBe('กรุณาเลือกช่องทางที่รับแจ้ง');
  expect(onBehalfSchema.parse({ reporterId: '5eed0000-0000-0000-0000-000000000005', channel: 'walk_in' }).channel).toBe('walk_in');
});

test('intakeNote turns a created event detail into the timeline line', () => {
  expect(intakeNote('phone', 'ผู้ดูแลระบบ')).toBe('เปิดงานแทนโดย ผู้ดูแลระบบ (โทรศัพท์)');
  expect(intakeNote(null, 'x')).toBeNull();
  expect(intakeNote('unknown', 'x')).toBeNull();
});

test('a ticket opened on behalf also notifies its reporter, with its own message', () => {
  const staff = { adminIds: ['a1'], technicianIds: ['t1'] };
  expect(recipientsFor({ toStatus: 'new', actorId: 'a1' }, { reporterId: 'r1', assigneeId: null }, staff).sort()).toEqual(['r1', 't1']);
  expect(recipientsFor({ toStatus: 'new', actorId: 'r1' }, { reporterId: 'r1', assigneeId: null }, staff).sort()).toEqual(['a1', 't1']);
  expect(messageFor('new', 'RQ-2611-0001', 'reporter')).toEqual({ title: 'เปิดงานแจ้งซ่อมให้คุณแล้ว RQ-2611-0001', body: 'เจ้าหน้าที่เปิดใบแจ้งซ่อมแทนคุณแล้ว ติดตามสถานะได้ในระบบ' });
  expect(messageFor('done', 'RQ-2611-0001', 'reporter')).toEqual(messageFor('done', 'RQ-2611-0001'));
  expect(buildEmail('new', { id: 't', ticketNo: 'RQ-2611-0001', title: 'จอดับ' }, 'https://x.test', 'reporter').subject).toBe('[แจ้งซ่อม] เปิดงานแจ้งซ่อมให้คุณแล้ว RQ-2611-0001');
});
