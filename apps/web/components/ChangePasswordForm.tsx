'use client';

import { WrongPasswordError, changeMyPassword } from '@repair/api';
import { changePasswordSchema } from '@repair/core';
import { useState, type FormEvent } from 'react';
import { createBrowserDb } from '../lib/supabase-browser';
import { Field, fieldErrors } from './Field';
import { PasswordInput } from './PasswordInput';

type Fields = { current: string; password: string; confirm: string };
const empty: Fields = { current: '', password: '', confirm: '' };

export function ChangePasswordForm({ email }: { email: string }) {
  const [fields, setFields] = useState<Fields>(empty);
  const [errors, setErrors] = useState<Partial<Record<keyof Fields, string>>>({});
  const [failed, setFailed] = useState(false);
  const [done, setDone] = useState(false);
  const [sending, setSending] = useState(false);

  const set = (name: keyof Fields) => (value: string) => setFields((f) => ({ ...f, [name]: value }));

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sending) return;
    setDone(false);
    setFailed(false);
    const parsed = changePasswordSchema.safeParse(fields);
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    setSending(true);
    try {
      await changeMyPassword(createBrowserDb(), email, parsed.data);
      setFields(empty);
      setDone(true);
    } catch (err) {
      if (err instanceof WrongPasswordError) setErrors({ current: 'รหัสผ่านเดิมไม่ถูกต้อง' });
      else setFailed(true);
    } finally {
      setSending(false);
    }
  }

  return (
    <form className="panel" onSubmit={submit} noValidate aria-labelledby="change-password">
      <h2 id="change-password">เปลี่ยนรหัสผ่าน</h2>
      <Field label="รหัสผ่านเดิม" error={errors.current}>
        {(p) => (
          <PasswordInput {...p} toggleLabel="แสดงรหัสผ่านเดิม" autoComplete="current-password" value={fields.current} onChange={(e) => set('current')(e.target.value)} />
        )}
      </Field>
      <Field label="รหัสผ่านใหม่" error={errors.password}>
        {(p) => (
          <PasswordInput {...p} toggleLabel="แสดงรหัสผ่านใหม่" autoComplete="new-password" value={fields.password} onChange={(e) => set('password')(e.target.value)} />
        )}
      </Field>
      <Field label="ยืนยันรหัสผ่านใหม่" error={errors.confirm}>
        {(p) => (
          <PasswordInput {...p} toggleLabel="แสดงรหัสผ่านยืนยัน" autoComplete="new-password" value={fields.confirm} onChange={(e) => set('confirm')(e.target.value)} />
        )}
      </Field>
      <p className="field-hint">อย่างน้อย 8 ตัวอักษร มีตัวพิมพ์ใหญ่ ตัวพิมพ์เล็ก และตัวเลข เมื่อเปลี่ยนแล้ว อุปกรณ์อื่นที่เข้าสู่ระบบบัญชีนี้ไว้จะถูกออกจากระบบ</p>
      {failed && (
        <p role="alert" className="alert alert-error">
          เปลี่ยนรหัสผ่านไม่สำเร็จ กรุณาลองอีกครั้ง
        </p>
      )}
      {done && (
        <p role="status" className="alert alert-success">
          เปลี่ยนรหัสผ่านแล้ว อุปกรณ์อื่นที่เข้าสู่ระบบบัญชีนี้ไว้ถูกออกจากระบบ
        </p>
      )}
      <div className="actions">
        <button type="submit" className="button" disabled={sending} aria-busy={sending}>
          เปลี่ยนรหัสผ่าน
        </button>
      </div>
    </form>
  );
}
