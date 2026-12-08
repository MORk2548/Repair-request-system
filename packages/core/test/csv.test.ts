import { expect, test } from 'vitest';
import { summarizePm, toCsv } from '../src/index';

test('toCsv writes a BOM, CRLF lines, quotes what needs it and keeps formulas as text', () => {
  expect(toCsv([['เลขที่', 'หัวข้อ', 'ค่าใช้จ่าย'], ['RQ-1', 'a, "b"\nc', 12.5], ['RQ-2', '=1+1', null], ['-5', '@x', '+y']])).toBe(
    '﻿เลขที่,หัวข้อ,ค่าใช้จ่าย\r\nRQ-1,"a, ""b""\nc",12.5\r\nRQ-2,\'=1+1,\r\n\'-5,\'@x,\'+y\r\n',
  );
});

test('toCsv also guards text that starts with a tab or carriage return', () => {
  expect(toCsv([['\t=1+1', '\r=1+1']])).toBe('﻿\'\t=1+1,"\'\r=1+1"\r\n');
});

test('summarizePm counts rounds per assignee and the share done as planned', () => {
  const r = (assigneeId: string, status: 'done' | 'pending', result: 'pass' | 'fail' | null, onTime: boolean) => ({ assigneeId, assignee: assigneeId.toUpperCase(), status, result, onTime });
  expect(summarizePm([r('a', 'done', 'pass', true), r('a', 'done', 'fail', false), r('a', 'pending', null, false), r('b', 'done', 'pass', true)])).toEqual([
    { assigneeId: 'a', assignee: 'A', total: 3, done: 2, onTime: 1, pass: 1, fail: 1, pending: 1, percent: 33 },
    { assigneeId: 'b', assignee: 'B', total: 1, done: 1, onTime: 1, pass: 1, fail: 0, pending: 0, percent: 100 },
  ]);
});
