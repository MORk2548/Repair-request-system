'use client';

import { updateMyProfile } from '@repair/api';
import { myProfileSchema } from '@repair/core';
import { useState, type FormEvent } from 'react';
import { Field, fieldErrors } from './Field';
import { toast } from './Toast';
import { ActionError, useAction } from './useAction';

type Fields = { displayName: string; phone: string };

export function ProfileForm({ userId, displayName, phone }: { userId: string; displayName: string; phone: string | null }) {
  const { pending, error, run } = useAction();
  const [fields, setFields] = useState<Fields>({ displayName, phone: phone ?? '' });
  const [errors, setErrors] = useState<Partial<Record<keyof Fields, string>>>({});

  async function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = myProfileSchema.safeParse(fields);
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    if (await run((db) => updateMyProfile(db, userId, fields))) toast('บันทึกข้อมูลติดต่อแล้ว');
  }

  return (
    <form className="panel stack" onSubmit={submit} noValidate aria-labelledby="profile-heading">
      <h2 id="profile-heading">ข้อมูลติดต่อ</h2>
      <p className="muted">ช่างและผู้ดูแลระบบที่ทำงานในใบแจ้งซ่อมของคุณจะเห็นชื่อและเบอร์โทรนี้</p>
      <Field label="ชื่อที่แสดง" error={errors.displayName}>
        {(p) => <input {...p} value={fields.displayName} onChange={(e) => setFields((f) => ({ ...f, displayName: e.target.value }))} maxLength={100} autoComplete="name" />}
      </Field>
      <Field label="เบอร์โทร (ไม่บังคับ)" error={errors.phone}>
        {(p) => (
          <input {...p} type="tel" value={fields.phone} onChange={(e) => setFields((f) => ({ ...f, phone: e.target.value }))} maxLength={20} autoComplete="tel" />
        )}
      </Field>
      <ActionError error={error} />
      <div className="actions">
        <button type="submit" className="button" disabled={pending}>
          บันทึกข้อมูลติดต่อ
        </button>
      </div>
    </form>
  );
}
