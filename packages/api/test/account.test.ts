import { expect, test } from 'vitest';
import { UsernameTakenError, WrongPasswordError, changeMyPassword, completeProfile, createTicket, getAccount, getTicket, signIn as signInWith, transitionTicket, updateMyProfile } from '../src/index';
import { anonDb, newCategory, newUser, signIn, ticketInput } from './helpers';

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

const uniqueName = () => `u-${crypto.randomUUID().slice(0, 8)}`;

test('completeProfile sets the username and phone once, and a retry with the same name succeeds but keeps its case', async () => {
  const u = await newUser('reporter');
  const username = uniqueName();
  await completeProfile(u.db, { username: username.toUpperCase(), phone: '081-234 5678' });
  await completeProfile(u.db, { username, phone: '081-234 5678' });
  expect(await getAccount(u.db, u.id)).toMatchObject({ username: username.toUpperCase(), phone: '081-234 5678' });
});

test('completeProfile refuses a username someone else has', async () => {
  const [a, b] = await Promise.all([newUser('reporter'), newUser('reporter')]);
  const username = uniqueName();
  await completeProfile(a.db, { username, phone: '081-234 5678' });
  await expect(completeProfile(b.db, { username, phone: '081-234 5678' })).rejects.toBeInstanceOf(UsernameTakenError);
});

test('signIn takes a username in any case or an email, and says no to a wrong password or an unknown name', async () => {
  const u = await newUser('technician');
  const username = uniqueName();
  await completeProfile(u.db, { username, phone: '081-234 5678' });

  const db = anonDb();
  expect(await signInWith(db, ` ${username.toUpperCase()} `, u.password)).toBe(true);
  expect((await db.auth.getUser()).data.user?.id).toBe(u.id);
  expect(await signInWith(anonDb(), u.email, u.password)).toBe(true);
  expect(await signInWith(anonDb(), username, 'Wrong-pass1')).toBe(false);
  expect(await signInWith(anonDb(), uniqueName(), u.password)).toBe(false);
});
