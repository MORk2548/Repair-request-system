import { expect, test } from 'vitest';
import { secretMatches } from './secret.ts';

test('only the same secret matches', () => {
  expect(secretMatches('local-dev-notify-secret', 'local-dev-notify-secret')).toBe(true);
  expect(secretMatches('local-dev-notify-secreT', 'local-dev-notify-secret')).toBe(false);
  expect(secretMatches('local-dev-notify', 'local-dev-notify-secret')).toBe(false);
  expect(secretMatches('local-dev-notify-secret-and-more', 'local-dev-notify-secret')).toBe(false);
  expect(secretMatches('', 'x')).toBe(false);
});
