'use client';

import { signIn } from '@repair/api';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { createBrowserDb } from '../lib/supabase-browser';
import { PasswordInput } from './PasswordInput';

export function LoginForm({ next = '/tickets' }: { next?: string }) {
  const router = useRouter();
  const [failed, setFailed] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setSending(true);
    setFailed(null);
    const ok = await signIn(createBrowserDb(), String(form.get('identifier')), String(form.get('password'))).catch(() => null);
    setSending(false);
    if (ok === null) return setFailed('เข้าสู่ระบบไม่สำเร็จ กรุณาลองอีกครั้ง');
    if (!ok) return setFailed('ชื่อผู้ใช้ อีเมล หรือรหัสผ่านไม่ถูกต้อง');
    router.replace(next);
    router.refresh();
  }

  return (
    <form onSubmit={submit}>
      <h1>เข้าสู่ระบบ</h1>
      <div className="field">
        <label htmlFor="identifier">ชื่อผู้ใช้หรืออีเมล</label>
        <input id="identifier" name="identifier" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} required />
      </div>
      <div className="field">
        <label htmlFor="password">รหัสผ่าน</label>
        <PasswordInput id="password" name="password" autoComplete="current-password" required toggleLabel="แสดงรหัสผ่าน" />
      </div>
      {failed && (
        <p role="alert" className="alert alert-error">
          {failed}
        </p>
      )}
      <button type="submit" className="button button-block" disabled={sending}>
        เข้าสู่ระบบ
      </button>
    </form>
  );
}
