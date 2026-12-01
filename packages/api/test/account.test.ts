import { expect, test } from 'vitest';
import { WrongPasswordError, changeMyPassword, createTicket, getAccount, getTicket, transitionTicket, updateMyProfile } from '../src/index';
import { newCategory, newUser, signIn, ticketInput } from './helpers';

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

test('updateMyProfile changes the caller\'s own name and phone, and the technician on their ticket sees the phone', async () => {
  const [reporter, tech, admin] = await Promise.all([newUser('reporter'), newUser('technician'), newUser('admin')]);
  await updateMyProfile(reporter.db, reporter.id, { displayName: 'ผู้แจ้งชื่อใหม่', phone: '081-234 5678' });
  expect(await getAccount(reporter.db, reporter.id)).toMatchObject({ displayName: 'ผู้แจ้งชื่อใหม่', phone: '081-234 5678' });

  const t = await createTicket(reporter.db, ticketInput(await newCategory()));
  await transitionTicket(admin.db, { ticketId: t.id, to: 'assigned', expectedVersion: 1, assigneeId: tech.id });
  const seen = await getTicket(tech.db, t.id);
  expect(seen?.people[reporter.id]).toBe('ผู้แจ้งชื่อใหม่');
  expect(seen?.phones[reporter.id]).toBe('081-234 5678');
  expect(seen?.phones[tech.id]).toBeUndefined();

  await updateMyProfile(reporter.db, reporter.id, { displayName: 'ผู้แจ้งชื่อใหม่', phone: '' });
  expect((await getAccount(reporter.db, reporter.id))?.phone).toBeNull();
});
