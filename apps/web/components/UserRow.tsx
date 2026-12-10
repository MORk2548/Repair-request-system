'use client';

import { adminSendPasswordReset, adminUpdateUser, type Branch, type Department } from '@repair/api';
import { ROLES, ROLE_LABELS, updateUserSchema, type AdminUser, type Role } from '@repair/core';
import { useState, type FormEvent } from 'react';
import { Field, fieldErrors } from './Field';
import { toast } from './Toast';
import { ActionError, useAction } from './useAction';

const COLUMNS = 8;

type RowProps = { user: AdminUser; departments: Department[]; branches?: Branch[]; isSelf: boolean };

export function UserRow({ user, departments, branches = [], isSelf }: RowProps) {
  const { pending, error, run } = useAction();
  const [mode, setMode] = useState<'view' | 'edit' | 'confirm'>('view');
  const department = departments.find((d) => d.id === user.departmentId);
  const branch = branches.find((b) => b.id === user.branchId);

  if (mode === 'edit') {
    return (
      <tr>
        <td colSpan={COLUMNS}>
          <UserEditForm user={user} departments={departments} branches={branches} isSelf={isSelf} onDone={() => setMode('view')} />
        </td>
      </tr>
    );
  }

  const toggle = () => run((db) => adminUpdateUser(db, { userId: user.id, isActive: !user.isActive }))
      .then((ok) => {
        if (!ok) return;
        setMode('view');
        toast(`${user.isActive ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}บัญชี ${user.displayName} แล้ว`);
      });

  return (
    <tr>
      <td>{user.displayName}</td>
      <td>{user.username ?? 'ยังไม่ตั้ง'}</td>
      <td>{user.email}</td>
      <td>{ROLE_LABELS[user.role]}</td>
      <td>{department?.name ?? '-'}</td>
      <td>{branch?.name ?? '-'}</td>
      <td>{user.isActive ? 'ใช้งาน' : 'ปิดใช้งาน'}</td>
      <td>
        {mode === 'confirm' ? (
          <div className="stack tight">
            <p className="description">
              {user.isActive ? 'ยืนยันปิดใช้งาน' : 'ยืนยันเปิดใช้งาน'} {user.displayName} หรือไม่
            </p>
            <div className="row">
              <button type="button" className={user.isActive ? 'button button-danger' : 'button'} disabled={pending} onClick={() => void toggle()}>
                ยืนยัน
              </button>
              <button type="button" className="button button-secondary" disabled={pending} onClick={() => setMode('view')}>
                ยกเลิก
              </button>
            </div>
          </div>
        ) : (
          <div className="row">
            <button type="button" className="button button-secondary" onClick={() => setMode('edit')}>
              แก้ไข
            </button>
            {!isSelf && (
              <button type="button" className={user.isActive ? 'button button-danger' : 'button button-secondary'} onClick={() => setMode('confirm')}>
                {user.isActive ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
              </button>
            )}
            {!isSelf && user.isActive && (
              <button
                type="button"
                className="button button-secondary"
                disabled={pending}
                aria-label={`ส่งลิงก์ตั้งรหัสผ่านใหม่ให้ ${user.displayName}`}
                onClick={() =>
                  void run((db) => adminSendPasswordReset(db, user.id)).then((ok) => ok && toast(`ส่งลิงก์ตั้งรหัสผ่านใหม่ไปที่ ${user.email} แล้ว`))
                }
              >
                ส่งลิงก์ตั้งรหัสผ่านใหม่
              </button>
            )}
          </div>
        )}
        <ActionError error={error} />
      </td>
    </tr>
  );
}

type Fields = { displayName: string; username: string; role: Role; departmentId: string; branchId: string };

function UserEditForm({ user, departments, branches = [], isSelf, onDone }: RowProps & { onDone: () => void }) {
  const { pending, error, run } = useAction();
  const [fields, setFields] = useState<Fields>({
    displayName: user.displayName,
    username: user.username ?? '',
    role: user.role,
    departmentId: user.departmentId?.toString() ?? '',
    branchId: user.branchId?.toString() ?? '',
  });
  const [errors, setErrors] = useState<Partial<Record<keyof Fields, string>>>({});
  const options = departments.filter((d) => d.isActive || d.id === user.departmentId);
  const branchOptions = branches.filter((b) => b.isActive || b.id === user.branchId);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const parsed = updateUserSchema.safeParse({
      userId: user.id,
      displayName: fields.displayName,
      // only a changed username is sent; blank leaves it, as an invited user picks their own
      ...(fields.username.trim() && fields.username.trim().toLowerCase() !== user.username && { username: fields.username }),
      // an admin's own role is not sent, so the Edge Function never sees a self-demotion
      ...(!isSelf && { role: fields.role }),
      departmentId: fields.departmentId ? Number(fields.departmentId) : null,
      ...(branches.length > 0 && { branchId: fields.branchId ? Number(fields.branchId) : null }),
    });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    if (!(await run((db) => adminUpdateUser(db, parsed.data)))) return;
    toast(`บันทึกข้อมูล ${parsed.data.displayName ?? user.displayName} แล้ว`);
    onDone();
  }

  return (
    <form onSubmit={submit} noValidate aria-label={`แก้ไข ${user.displayName}`}>
      <div className="row">
        <Field label="ชื่อ" error={errors.displayName}>
          {(p) => <input {...p} value={fields.displayName} onChange={(e) => setFields((f) => ({ ...f, displayName: e.target.value }))} />}
        </Field>
        <Field label="ชื่อผู้ใช้" error={errors.username}>
          {(p) => (
            <input
              {...p}
              value={fields.username}
              autoCapitalize="none"
              spellCheck={false}
              onChange={(e) => setFields((f) => ({ ...f, username: e.target.value }))}
            />
          )}
        </Field>
        {!isSelf && (
          <Field label="บทบาท" error={errors.role}>
            {(p) => (
              <select {...p} value={fields.role} onChange={(e) => setFields((f) => ({ ...f, role: e.target.value as Role }))}>
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
        <Field label="แผนก" error={errors.departmentId}>
          {(p) => (
            <select {...p} value={fields.departmentId} onChange={(e) => setFields((f) => ({ ...f, departmentId: e.target.value }))}>
              <option value="">ไม่ระบุ</option>
              {options.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        {branches.length > 0 && (
          <Field label="สาขา" error={errors.branchId}>
            {(p) => (
              <select {...p} value={fields.branchId} onChange={(e) => setFields((f) => ({ ...f, branchId: e.target.value }))}>
                <option value="">ไม่ระบุ (ทีมกลาง)</option>
                {branchOptions.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
      </div>
      <ActionError error={error} />
      <div className="actions">
        <button type="submit" className="button" disabled={pending} aria-busy={pending}>
          บันทึก
        </button>
        <button type="button" className="button button-secondary" disabled={pending} onClick={onDone}>
          ยกเลิก
        </button>
      </div>
    </form>
  );
}
