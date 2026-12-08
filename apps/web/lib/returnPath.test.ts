import { expect, test } from 'vitest';
import { returnPath } from './returnPath';

test('keeps a path inside this site, query included', () => {
  expect(returnPath('/tickets/new?equipment=7')).toBe('/tickets/new?equipment=7');
});

test('anything that could leave the site falls back to /tickets', () => {
  for (const v of [undefined, '', 'tickets', '//evil.test', '/\\evil.test', 'https://evil.test/x', ['/a', '/b'], '/\t/evil.test', '/\n/evil.test', '/\r/evil.test', '/\t\\evil.test']) {
    expect(returnPath(v)).toBe('/tickets');
  }
});
