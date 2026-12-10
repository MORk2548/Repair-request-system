import { changePasswordSchema, profileSetupSchema, type ChangePasswordInput, type ProfileSetupInput } from '@repair/core';
import type { Db } from './client';
import { WrongPasswordError, throwDbError } from './errors';

// Auth signs in only with an email, so a username is turned into one first (login_email in 0046_username.sql).
// An unknown username answers like a wrong password.
export async function signIn(db: Db, identifier: string, password: string): Promise<boolean> {
  let email = identifier.trim();
  if (!email.includes('@')) {
    const { data, error } = await db.rpc('login_email', { p_username: email });
    if (error) throwDbError(error);
    if (!data) return false;
    email = data;
  }
  const { error } = await db.auth.signInWithPassword({ email, password });
  return !error;
}

// an invited user's own username and phone; sending the same username again succeeds, so a retry is safe
export async function completeProfile(db: Db, raw: ProfileSetupInput): Promise<void> {
  const input = profileSetupSchema.parse(raw);
  const { error } = await db.rpc('complete_profile', { p_username: input.username, p_phone: input.phone });
  if (error) throwDbError(error);
}

// Signing in again proves the current password; that sign-in replaces this client's session with a fresh one.
// Then every other session of the user (other devices and browsers) is revoked.
export async function changeMyPassword(db: Db, email: string, raw: ChangePasswordInput): Promise<void> {
  const input = changePasswordSchema.parse(raw);
  const check = await db.auth.signInWithPassword({ email, password: input.current });
  if (check.error) throw new WrongPasswordError(check.error.message, { cause: check.error });
  const { error } = await db.auth.updateUser({ password: input.password });
  if (error) throw error;
  const out = await db.auth.signOut({ scope: 'others' });
  if (out.error) throw out.error;
}
