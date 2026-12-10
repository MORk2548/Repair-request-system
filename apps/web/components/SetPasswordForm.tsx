'use client';

import { UsernameTakenError, completeProfile } from '@repair/api';
import { PASSWORD_RULES, profileSetupSchema, setPasswordSchema } from '@repair/core';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { createBrowserDb } from '../lib/supabase-browser';
import { Field, fieldErrors } from './Field';
import { PasswordInput } from './PasswordInput';

type Errors = Partial<Record<'username' | 'phone' | 'password' | 'confirm', string>>;

// needsProfile: an invited user, who has no username yet, also picks a username and gives a phone
export function SetPasswordForm({ needsProfile = false }: { needsProfile?: boolean }) {
  const router = useRouter();
  const [errors, setErrors] = useState<Errors>({});
  const [failed, setFailed] = useState(false);
  const [sending, setSending] = useState(false);
  const [password, setPassword] = useState('');

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sending) return;
    const form = new FormData(e.currentTarget);
    const profile = needsProfile ? profileSetupSchema.safeParse({ username: form.get('username'), phone: form.get('phone') }) : null;
    const parsed = setPasswordSchema.safeParse({ password: form.get('password'), confirm: form.get('confirm') });
    if (profile?.success === false || !parsed.success) {
      return setErrors({ ...(profile?.error && fieldErrors(profile.error)), ...(parsed.error && fieldErrors(parsed.error)) });
    }
    setErrors({});
    setFailed(false);
    setSending(true);
    const db = createBrowserDb();
    // the username first: once the password is set, sending it again after a taken name would be refused as unchanged
    if (profile) {
      try {
        await completeProfile(db, profile.data);
      } catch (e) {
        setSending(false);
        if (e instanceof UsernameTakenError) return setErrors({ username: 'ชื่อผู้ใช้นี้มีคนใช้แล้ว' });
        return setFailed(true);
      }
    }
    const { error } = await db.auth.updateUser({ password: parsed.data.password });
    setSending(false);
    if (error) return setFailed(true);
    router.replace('/tickets');
    router.refresh();
  }

  return (
    <form onSubmit={submit} noValidate>
      <h1>ตั้งรหัสผ่าน</h1>
      {needsProfile && (
        <>
          <Field label="ชื่อผู้ใช้" error={errors.username}>
            {(p) => <input {...p} name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} />}
          </Field>
          <Field label="เบอร์โทร" error={errors.phone}>
            {(p) => <input {...p} name="phone" type="tel" autoComplete="tel" />}
          </Field>
        </>
      )}
      <Field label="รหัสผ่านใหม่" error={errors.password}>
        {(p) => (
          <PasswordInput
            {...p}
            toggleLabel="แสดงรหัสผ่านใหม่"
            name="password"
            autoComplete="new-password"
            aria-describedby={[p['aria-describedby'], 'password-rules'].filter(Boolean).join(' ')}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        )}
      </Field>
      <ul id="password-rules" className="password-rules" aria-label="เงื่อนไขรหัสผ่าน">
        {PASSWORD_RULES.map((r) => {
          const ok = password !== '' && r.test(password);
          return (
            <li key={r.label} className={ok ? 'rule-ok' : undefined}>
              <span aria-hidden="true">{ok ? '✓' : '•'}</span> {r.label}
              <span className="visually-hidden">{ok ? ' (ผ่านแล้ว)' : ''}</span>
            </li>
          );
        })}
      </ul>
      <Field label="ยืนยันรหัสผ่าน" error={errors.confirm}>
        {(p) => <PasswordInput {...p} toggleLabel="แสดงรหัสผ่านยืนยัน" name="confirm" autoComplete="new-password" />}
      </Field>
      {failed && (
        <p role="alert" className="alert alert-error">
          ตั้งรหัสผ่านไม่สำเร็จ กรุณาลองอีกครั้ง
        </p>
      )}
      <button type="submit" className="button button-block" disabled={sending} aria-busy={sending}>
        บันทึกรหัสผ่าน
      </button>
    </form>
  );
}
