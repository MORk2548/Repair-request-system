'use client';

import { BranchInUseError, DuplicateNameError, saveBranch, saveCategory, saveDepartment, saveEquipmentType, type Db } from '@repair/api';
import { branchSchema, categorySchema, departmentSchema, equipmentTypeSchema } from '@repair/core';
import { useState, type FormEvent } from 'react';
import { Field, fieldErrors } from './Field';
import { toast } from './Toast';
import { ActionError, useAction } from './useAction';

export type LookupKind = 'department' | 'category' | 'branch' | 'equipmentType';
type Item = { id?: number | undefined; name: string; sortOrder?: number; isActive: boolean; color?: string };

const schemas = { department: departmentSchema, category: categorySchema, branch: branchSchema, equipmentType: equipmentTypeSchema };
const NOUNS: Record<LookupKind, string> = { department: 'แผนก', category: 'หมวด', branch: 'สาขา', equipmentType: 'ประเภทอุปกรณ์' };

// a refusal from the database that the admin can act on; anything else gets useAction's generic message
const handleKnown = (setError: (m: string) => void) => (e: unknown) => {
  if (e instanceof BranchInUseError) setError('สาขานี้ยังมีผู้ใช้ที่ใช้งานอยู่ ย้ายผู้ใช้ไปสาขาอื่นก่อนปิด');
  else if (e instanceof DuplicateNameError) setError('มีชื่อนี้อยู่แล้ว');
  else return false;
  return true;
};

const save = (db: Db, kind: LookupKind, { id, name, sortOrder = 0, isActive, color }: Item) =>
  kind === 'category'
    ? saveCategory(db, { id, name, sortOrder, isActive, ...(color && { color }) })
    : kind === 'branch'
      ? saveBranch(db, { id, name, isActive })
      : kind === 'equipmentType'
        ? saveEquipmentType(db, { id, name, isActive })
        : saveDepartment(db, { id, name, isActive });

export function LookupRow({ kind, item }: { kind: LookupKind; item: Item & { id: number } }) {
  const { pending, error, setError, run } = useAction();
  const [editing, setEditing] = useState(false);
  const columns = kind === 'category' ? 4 : 3;

  if (editing) {
    return (
      <tr>
        <td colSpan={columns}>
          <LookupForm kind={kind} item={item} onDone={() => setEditing(false)} />
        </td>
      </tr>
    );
  }

  return (
    <tr>
      <td>{item.name}</td>
      {kind === 'category' && <td>{item.sortOrder}</td>}
      <td>{item.isActive ? 'ใช้งาน' : 'ปิดใช้งาน'}</td>
      <td>
        <div className="row">
          <button type="button" className="button button-secondary" onClick={() => setEditing(true)}>
            แก้ไข
          </button>
          <button type="button" className="button button-secondary" disabled={pending} aria-busy={pending} onClick={() =>
              void run((db) => save(db, kind, { ...item, isActive: !item.isActive }), handleKnown(setError)).then(
                (ok) => ok && toast(`${item.isActive ? 'ปิดใช้งาน' : 'เปิดใช้งาน'} ${item.name} แล้ว`),
              )
            }>
            {item.isActive ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
          </button>
        </div>
        <ActionError error={error} />
      </td>
    </tr>
  );
}

export function LookupForm({ kind, item, onDone }: { kind: LookupKind; item?: Item; onDone?: () => void }) {
  const { pending, error, setError, run } = useAction();
  const [name, setName] = useState(item?.name ?? '');
  const [sortOrder, setSortOrder] = useState(String(item?.sortOrder ?? 0));
  const [color, setColor] = useState(item?.color ?? '#2563EB');
  const [errors, setErrors] = useState<Partial<Record<'name' | 'sortOrder', string>>>({});
  const label = `ชื่อ${NOUNS[kind]}`;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const value = { id: item?.id, name, sortOrder: Number(sortOrder), isActive: item?.isActive ?? true, ...(kind === 'category' && { color }) };
    const parsed = schemas[kind].safeParse(value);
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    if (!(await run((db) => save(db, kind, value), handleKnown(setError)))) return;
    toast(`${item ? 'บันทึก' : 'เพิ่ม'}${NOUNS[kind]} ${name.trim()} แล้ว`);
    if (!item) {
      setName('');
      setSortOrder('0');
    }
    onDone?.();
  }

  return (
    <form onSubmit={submit} noValidate aria-label={item ? `แก้ไข ${item.name}` : `เพิ่ม${NOUNS[kind]}`}>
      <div className="row">
        <Field label={label} error={errors.name}>
          {(p) => <input {...p} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        {kind === 'category' && (
          <Field label="ลำดับ" error={errors.sortOrder}>
            {(p) => <input {...p} type="number" step={1} value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />}
          </Field>
        )}
        {kind === 'category' && (
          <Field label="สีในภาพรวม">
            {(p) => <input {...p} type="color" value={color} onChange={(e) => setColor(e.target.value)} />}
          </Field>
        )}
      </div>
      <ActionError error={error} />
      <div className="actions">
        <button type="submit" className="button" disabled={pending} aria-busy={pending}>
          {item ? 'บันทึก' : 'เพิ่ม'}
        </button>
        {onDone && (
          <button type="button" className="button button-secondary" disabled={pending} onClick={onDone}>
            ยกเลิก
          </button>
        )}
      </div>
    </form>
  );
}
