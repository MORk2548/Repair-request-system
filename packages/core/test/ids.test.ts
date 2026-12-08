import { expect, test } from 'vitest';
import { decodeTicketCursor, encodeTicketCursor, parseRowId } from '../src/index';

const SEED_ID = '5eed0000-0000-0000-0000-000000000001';

test('parseRowId takes a positive id that fits the int column', () => {
  expect(parseRowId('7')).toBe(7);
  expect(parseRowId('2147483647')).toBe(2147483647);
  for (const raw of ['2147483648', '99999999999', '0', '-1', '1.5', '1e3', ' 7', '', undefined]) {
    expect(parseRowId(raw)).toBeNull();
  }
});

test('a ticket cursor survives the round trip', () => {
  const cursor = { createdAt: '2026-12-08T03:04:05.123456+00:00', id: SEED_ID };
  expect(decodeTicketCursor(encodeTicketCursor(cursor))).toEqual(cursor);
});

test('a cursor that was cut short or edited is dropped', () => {
  const encode = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
  for (const raw of ['broken', '', encode('text'), encode({ createdAt: 'yesterday', id: SEED_ID }), encode({ createdAt: '1', id: SEED_ID }), encode({ createdAt: '2026-12-08T03:04:05Z', id: 'x' })]) {
    expect(decodeTicketCursor(raw)).toBeNull();
  }
});
