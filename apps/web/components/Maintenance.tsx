'use client';

import {
  AssigneeRequiredError,
  CheckTypeInUseError,
  DuplicatePlanError,
  saveCheckType,
  savePlan,
  type CheckType,
  type Equipment,
  type Plan,
} from '@repair/api';
import { PM_UNITS, PM_UNIT_LABELS, checkTypeSchema, formatThaiDate, planSchema, type PmUnit } from '@repair/core';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Field, fieldErrors } from './Field';
import { toast } from './Toast';
import { ActionError, useAction } from './useAction';

export function CheckTypeForm({ item, onDone }: { item?: CheckType; onDone?: () => void }) {
  const { pending, error, run } = useAction();
  const [name, setName] = useState(item?.name ?? '');
  const [items, setItems] = useState(item?.items.join('\n') ?? '');
  const [errors, setErrors] = useState<Partial<Record<'name' | 'items', string>>>({});

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const value = { name, items: items.split('\n'), isActive: item?.isActive ?? true };
    const parsed = checkTypeSchema.safeParse(value);
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    if (!(await run((db) => saveCheckType(db, { id: item?.id, ...parsed.data })))) return;
    toast(`${item ? 'บันทึก' : 'เพิ่ม'}ประเภทการตรวจ ${parsed.data.name} แล้ว`);
    if (!item) {
      setName('');
      setItems('');
    }
    onDone?.();
  }

  return (
    <form onSubmit={submit} noValidate aria-label={item ? `แก้ไข ${item.name}` : 'เพิ่มประเภทการตรวจ'}>
      <Field label="ชื่อประเภทการตรวจ" error={errors.name}>
        {(p) => <input {...p} value={name} onChange={(e) => setName(e.target.value)} />}
      </Field>
      <Field label="รายการตรวจ (บรรทัดละ 1 ข้อ)" error={errors.items}>
        {(p) => <textarea {...p} rows={4} value={items} onChange={(e) => setItems(e.target.value)} />}
      </Field>
      <ActionError error={error} />
      <div className="actions">
        <button type="submit" className="button" disabled={pending} aria-busy={pending}>
          {item ? 'บันทึก' : 'เพิ่มประเภทการตรวจ'}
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

export function CheckTypeRow({ item, canEdit }: { item: CheckType; canEdit: boolean }) {
  const { pending, error, setError, run } = useAction();
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <tr>
        <td colSpan={4}>
          <CheckTypeForm item={item} onDone={() => setEditing(false)} />
        </td>
      </tr>
    );
  }
  const inUse = (e: unknown) => {
    if (!(e instanceof CheckTypeInUseError)) return false;
    setError('ประเภทการตรวจนี้ยังมีแผนที่ใช้งานอยู่ พักแผนเหล่านั้นก่อนปิด');
    return true;
  };
  return (
    <tr>
      <td>{item.name}</td>
      <td>
        <ol className="check-items">
          {item.items.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ol>
      </td>
      <td>{item.isActive ? 'ใช้งาน' : 'ปิดใช้งาน'}</td>
      <td>
        {canEdit && (
          <div className="row">
            <button type="button" className="button button-secondary" onClick={() => setEditing(true)}>
              แก้ไข
            </button>
            <button
              type="button"
              className="button button-secondary"
              disabled={pending}
              onClick={() => void run((db) => saveCheckType(db, { ...item, isActive: !item.isActive }), inUse)}
            >
              {item.isActive ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
            </button>
          </div>
        )}
        <ActionError error={error} />
      </td>
    </tr>
  );
}

export type Person = { id: string; displayName: string };
type PlanLookups = { equipment: Equipment[]; checkTypes: CheckType[]; people: Person[] };
type PlanFields = { equipmentId: string; checkTypeId: string; assigneeId: string; unit: PmUnit; every: string; startDate: string; note: string };

export function PlanForm({ plan, onDone, equipment, checkTypes, people }: { plan?: Plan; onDone?: () => void } & PlanLookups) {
  const { pending, error, setError, run } = useAction();
  const empty: PlanFields = { equipmentId: '', checkTypeId: '', assigneeId: '', unit: 'month', every: '1', startDate: '', note: '' };
  const [fields, setFields] = useState<PlanFields>(
    plan
      ? {
          equipmentId: String(plan.equipmentId),
          checkTypeId: String(plan.checkTypeId),
          assigneeId: plan.assigneeId,
          unit: plan.unit,
          every: String(plan.every),
          startDate: plan.startDate,
          note: plan.note ?? '',
        }
      : empty,
  );
  const [errors, setErrors] = useState<Partial<Record<keyof PlanFields, string>>>({});
  const set = (name: keyof PlanFields) => (value: string) => setFields((f) => ({ ...f, [name]: value }));
  const select = (name: 'equipmentId' | 'checkTypeId' | 'assigneeId', label: string, options: { id: string | number; label: string }[]) => (
    <Field label={label} error={errors[name]}>
      {(p) => (
        <select {...p} value={fields[name]} onChange={(e) => set(name)(e.target.value)}>
          <option value="">เลือก</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const parsed = planSchema.safeParse({
      ...fields,
      equipmentId: Number(fields.equipmentId),
      checkTypeId: Number(fields.checkTypeId),
      every: Number(fields.every),
      isActive: plan?.isActive ?? true,
    });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    const known = (err: unknown) => {
      if (err instanceof DuplicatePlanError) setError('อุปกรณ์นี้มีแผนประเภทการตรวจนี้ที่ใช้งานอยู่แล้ว');
      else if (err instanceof AssigneeRequiredError) setErrors({ assigneeId: 'ผู้รับผิดชอบต้องเป็นช่างหรือผู้ดูแลระบบที่ใช้งานอยู่' });
      else return false;
      return true;
    };
    if (!(await run((db) => savePlan(db, { id: plan?.id, ...parsed.data }), known))) return;
    toast(`${plan ? 'บันทึก' : 'เพิ่ม'}แผน PM แล้ว`);
    if (!plan) setFields(empty);
    onDone?.();
  }

  return (
    <form onSubmit={submit} noValidate aria-label={plan ? `แก้ไขแผน ${plan.equipmentLabel}` : 'เพิ่มแผน PM'}>
      <div className="row">
        {select(
          'equipmentId',
          'อุปกรณ์',
          equipment.filter((e) => e.status !== 'retired' || e.id === plan?.equipmentId).map((e) => ({ id: e.id, label: `${e.assetTag} ${e.name}` })),
        )}
        {select(
          'checkTypeId',
          'ประเภทการตรวจ',
          checkTypes.filter((c) => c.isActive || c.id === plan?.checkTypeId).map((c) => ({ id: c.id, label: c.name })),
        )}
        {select('assigneeId', 'ผู้รับผิดชอบ', people.map((p) => ({ id: p.id, label: p.displayName })))}
      </div>
      <div className="row">
        <Field label="ทุก" error={errors.every}>
          {(p) => <input {...p} type="number" min={1} max={365} value={fields.every} onChange={(e) => set('every')(e.target.value)} />}
        </Field>
        <Field label="หน่วย" error={errors.unit}>
          {(p) => (
            <select {...p} value={fields.unit} onChange={(e) => set('unit')(e.target.value)}>
              {PM_UNITS.map((u) => (
                <option key={u} value={u}>
                  {PM_UNIT_LABELS[u]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="วันเริ่ม" error={errors.startDate}>
          {(p) => <input {...p} type="date" value={fields.startDate} onChange={(e) => set('startDate')(e.target.value)} />}
        </Field>
      </div>
      <Field label="หมายเหตุ" error={errors.note}>
        {(p) => <input {...p} value={fields.note} onChange={(e) => set('note')(e.target.value)} />}
      </Field>
      <p className="field-hint">รอบรายเดือนยึดวันที่ของวันเริ่ม ถ้าเดือนนั้นไม่มีวันที่ดังกล่าวจะใช้วันสุดท้ายของเดือน</p>
      <ActionError error={error} />
      <div className="actions">
        <button type="submit" className="button" disabled={pending} aria-busy={pending}>
          {plan ? 'บันทึก' : 'เพิ่มแผน PM'}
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

export function PlanRow({ plan, canEdit, ...lookups }: { plan: Plan; canEdit: boolean } & PlanLookups) {
  const { pending, error, run } = useAction();
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <tr>
        <td colSpan={7}>
          <PlanForm plan={plan} {...lookups} onDone={() => setEditing(false)} />
        </td>
      </tr>
    );
  }
  const toggle = () =>
    run((db) =>
      savePlan(db, {
        id: plan.id,
        equipmentId: plan.equipmentId,
        checkTypeId: plan.checkTypeId,
        assigneeId: plan.assigneeId,
        unit: plan.unit,
        every: plan.every,
        startDate: plan.startDate,
        note: plan.note ?? '',
        isActive: !plan.isActive,
      }),
    ).then((ok) => ok && toast(`${plan.isActive ? 'พัก' : 'เปิดใช้'}แผน ${plan.equipmentLabel} แล้ว`));
  return (
    <tr>
      <td>{plan.equipmentLabel}</td>
      <td>{plan.checkTypeName}</td>
      <td>{plan.assigneeName}</td>
      <td className="nowrap">
        ทุก {plan.every} {PM_UNIT_LABELS[plan.unit]}
      </td>
      <td className="nowrap">
        {plan.isActive ? (
          <Link href={`/maintenance/inspect?plan=${plan.id}&due=${plan.nextDue}`} aria-label={`บันทึกผลรอบ ${formatThaiDate(plan.nextDue)} ของ ${plan.equipmentLabel}`}>
            {formatThaiDate(plan.nextDue)}
          </Link>
        ) : (
          '-'
        )}
      </td>
      <td>{plan.isActive ? 'ใช้งาน' : 'พักไว้'}</td>
      <td>
        {canEdit && (
          <div className="row">
            <button type="button" className="button button-secondary" aria-label={`แก้ไขแผน ${plan.equipmentLabel} ${plan.checkTypeName}`} onClick={() => setEditing(true)}>
              แก้ไข
            </button>
            <button type="button" className="button button-secondary" disabled={pending} onClick={() => void toggle()}>
              {plan.isActive ? 'พักแผน' : 'เปิดใช้'}
            </button>
          </div>
        )}
        <ActionError error={error} />
      </td>
    </tr>
  );
}
