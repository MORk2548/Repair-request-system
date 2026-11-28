import { changePasswordSchema, type ChangePasswordInput } from '@repair/core';
import type { Db } from './client';
import { WrongPasswordError } from './errors';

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
