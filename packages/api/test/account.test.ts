import { expect, test } from 'vitest';
import { WrongPasswordError, changeMyPassword } from '../src/index';
import { newUser, signIn } from './helpers';

test('changeMyPassword refuses a wrong current password and changes nothing', async () => {
  const u = await newUser('reporter');
  const err = await changeMyPassword(u.db, u.email, { current: 'Wrong-pass1', password: 'Ward7plum!', confirm: 'Ward7plum!' }).catch((e: unknown) => e);
  expect(err).toBeInstanceOf(WrongPasswordError);
  expect((await signIn(u)).error).toBeNull();
});

test('changeMyPassword sets the new password and signs the user out of other devices', async () => {
  const u = await newUser('technician');
  const other = (await signIn(u)).data.session!;
  await changeMyPassword(u.db, u.email, { current: u.password, password: 'Ward7plum!', confirm: 'Ward7plum!' });
  expect((await signIn(u)).error).not.toBeNull();
  expect((await signIn({ email: u.email, password: 'Ward7plum!' })).error).toBeNull();
  // the session from the other sign-in was revoked, so its refresh token no longer works
  expect((await u.db.auth.refreshSession({ refresh_token: other.refresh_token })).error).not.toBeNull();
});
