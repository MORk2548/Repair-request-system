'use client';

import {
  DuplicateAssetTagError,
  DuplicateSerialError,
  EquipmentInUseError,
  ForbiddenError,
  deleteEquipment,
  saveEquipment,
  updateEquipmentPlacement,
  type Branch,
  type Department,
  type Equipment,
  type EquipmentType,
} from '@repair/api';
import { EQUIPMENT_STATUSES, EQUIPMENT_STATUS_LABELS, equipmentSchema, technicianEquipmentSchema, type EquipmentStatus } from '@repair/core';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Field, fieldErrors } from './Field';
import { toast } from './Toast';
import { ActionError, useAction } from './useAction';

const COLUMNS = 8;

export type EquipmentLookups = { departments: Department[]; branches?: Branch[]; types?: EquipmentType[] };
// an admin edits everything; a technician registers equipment and later only moves it
type Mode = { canEditAll: boolean };

const nameOf = (list: { id: number; name: string }[] | undefined, id: number | null) => list?.find((x) => x.id === id)?.name ?? '-';

export function EquipmentRow({ equipment, canEditAll, ...lookups }: { equipment: Equipment } & EquipmentLookups & Mode) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const { pending, error, setError, run } = useAction();

  async function remove() {
    const ok = await run(
      (db) => deleteEquipment(db, equipment.id),
      (e) => {
        if (!(e instanceof EquipmentInUseError)) return false;
        setError('ลบไม่ได้ เพราะมีใบแจ้งซ่อมหรือแผน PM แล้ว ให้เปลี่ยนสถานะเป็นปลดระวางแทน');
        return true;
      },
    );
    if (ok) toast(`ลบอุปกรณ์ ${equipment.assetTag} แล้ว`);
    else setConfirming(false);
  }

  if (editing) {
    return (
      <tr>
        <td colSpan={COLUMNS}>
          {canEditAll ? (
            <EquipmentForm equipment={equipment} {...lookups} onDone={() => setEditing(false)} />
          ) : (
            <PlacementForm equipment={equipment} departments={lookups.departments} onDone={() => setEditing(false)} />
          )}
        </td>
      </tr>
    );
  }

  return (
    <tr>
      <td className="nowrap">
        <Link className="mono" href={`/equipment/${equipment.id}`}>{equipment.assetTag}</Link>
      </td>
      <td>
        <strong>{equipment.name}</strong>
      </td>
      <td>
        {nameOf(lookups.types, equipment.typeId)}
        {(equipment.brand || equipment.model) && <span className="cell-sub">{[equipment.brand, equipment.model].filter(Boolean).join(' ')}</span>}
      </td>
      <td className="mono muted">{equipment.serialNo ?? '-'}</td>
      <td>
        {equipment.userName ?? '-'}
        {equipment.departmentId && <span className="cell-sub">{nameOf(lookups.departments, equipment.departmentId)}</span>}
      </td>
      <td>{[equipment.installLocation, lookups.branches && equipment.branchId ? nameOf(lookups.branches, equipment.branchId) : null].filter(Boolean).join(' · ') || '-'}</td>
      <td>
        <span className={`status equipment-status equipment-${equipment.status}`}>{EQUIPMENT_STATUS_LABELS[equipment.status]}</span>
      </td>
      <td>
        <div className="actions">
          {confirming ? (
            <>
              <button type="button" className="button button-danger" disabled={pending} aria-busy={pending} onClick={remove}>
                ยืนยันลบ {equipment.assetTag}
              </button>
              <button type="button" className="button button-secondary" disabled={pending} onClick={() => setConfirming(false)}>
                ยกเลิก
              </button>
            </>
          ) : (
            <>
              <button type="button" className="button button-secondary" aria-label={`แก้ไข ${equipment.assetTag}`} onClick={() => setEditing(true)}>
                {canEditAll ? 'แก้ไข' : 'ย้าย/แก้ผู้ถือครอง'}
              </button>
              {canEditAll && (
                <button type="button" className="button button-danger" aria-label={`ลบ ${equipment.assetTag}`} onClick={() => { setError(null); setConfirming(true); }}>
                  ลบ
                </button>
              )}
            </>
          )}
        </div>
        <ActionError error={error} />
      </td>
    </tr>
  );
}

type Fields = {
  assetTag: string;
  name: string;
  typeId: string;
  brand: string;
  model: string;
  serialNo: string;
  hostName: string;
  monitorModel: string;
  monitorSerialNo: string;
  userName: string;
  departmentId: string;
  branchId: string;
  installLocation: string;
  purchaseDate: string;
  warrantyExpiresOn: string;
  note: string;
  status: EquipmentStatus;
};

const fieldsOf = (e?: Equipment): Fields => ({
  assetTag: e?.assetTag ?? '',
  name: e?.name ?? '',
  typeId: e?.typeId?.toString() ?? '',
  brand: e?.brand ?? '',
  model: e?.model ?? '',
  serialNo: e?.serialNo ?? '',
  hostName: e?.hostName ?? '',
  monitorModel: e?.monitorModel ?? '',
  monitorSerialNo: e?.monitorSerialNo ?? '',
  userName: e?.userName ?? '',
  departmentId: e?.departmentId?.toString() ?? '',
  branchId: e?.branchId?.toString() ?? '',
  installLocation: e?.installLocation ?? '',
  purchaseDate: e?.purchaseDate ?? '',
  warrantyExpiresOn: e?.warrantyExpiresOn ?? '',
  note: e?.note ?? '',
  status: e?.status ?? 'active',
});

const idOrNull = (s: string) => (s ? Number(s) : null);

export function EquipmentForm({
  equipment,
  departments,
  branches = [],
  types = [],
  onDone,
}: { equipment?: Equipment; onDone?: () => void } & EquipmentLookups) {
  const { pending, error, run } = useAction();
  const [fields, setFields] = useState(() => fieldsOf(equipment));
  const [errors, setErrors] = useState<Partial<Record<keyof Fields, string>>>({});
  const keep = <T extends { id: number; isActive: boolean }>(list: T[], current: number | null | undefined) =>
    list.filter((x) => x.isActive || x.id === current);

  const set = (name: keyof Fields) => (value: string) => setFields((f) => ({ ...f, [name]: value }));
  const input = (name: Exclude<keyof Fields, 'departmentId' | 'branchId' | 'typeId' | 'status'>, label: string, type = 'text') => (
    <Field label={label} error={errors[name]}>
      {(p) => <input {...p} type={type} value={fields[name]} onChange={(e) => set(name)(e.target.value)} />}
    </Field>
  );
  const select = (name: 'departmentId' | 'branchId' | 'typeId', label: string, options: { id: number; name: string }[]) => (
    <Field label={label} error={errors[name]}>
      {(p) => (
        <select {...p} value={fields[name]} onChange={(e) => set(name)(e.target.value)}>
          <option value="">ไม่ระบุ</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      )}
    </Field>
  );

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const parsed = equipmentSchema.safeParse({
      ...fields,
      typeId: idOrNull(fields.typeId),
      departmentId: idOrNull(fields.departmentId),
      branchId: idOrNull(fields.branchId),
    });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    const known = (err: unknown) => {
      if (err instanceof DuplicateAssetTagError) setErrors({ assetTag: 'รหัสทรัพย์สินนี้มีอยู่แล้ว' });
      else if (err instanceof DuplicateSerialError) setErrors({ serialNo: 'หมายเลขเครื่องนี้มีอยู่แล้ว' });
      else return false;
      return true;
    };
    let saved: Equipment | undefined;
    const ok = await run(async (db) => {
      saved = await saveEquipment(db, { id: equipment?.id, ...parsed.data });
    }, known);
    if (!ok) return;
    toast(`${equipment ? 'บันทึก' : 'เพิ่ม'}อุปกรณ์ ${saved?.assetTag ?? parsed.data.assetTag} แล้ว`);
    if (!equipment) setFields(fieldsOf());
    onDone?.();
  }

  return (
    <form onSubmit={submit} noValidate aria-label={equipment ? `แก้ไข ${equipment.assetTag}` : 'เพิ่มอุปกรณ์'}>
      <div className="row">
        {input('assetTag', 'รหัสทรัพย์สิน')}
        {input('name', 'ชื่ออุปกรณ์')}
        {select('typeId', 'ประเภท', keep(types, equipment?.typeId))}
      </div>
      {!equipment && <p className="field-hint">เว้นรหัสทรัพย์สินว่างไว้ ระบบจะออกรหัส AST-00001 ให้</p>}
      <div className="row">
        {input('brand', 'ยี่ห้อ')}
        {input('model', 'รุ่นเครื่อง')}
        {input('serialNo', 'หมายเลขเครื่อง (SN)')}
        {input('hostName', 'ชื่อเครื่อง (Host name)')}
      </div>
      <div className="row">
        {input('monitorModel', 'รุ่นจอ')}
        {input('monitorSerialNo', 'หมายเลขจอ (SN)')}
        {input('userName', 'ผู้ใช้งาน')}
      </div>
      <div className="row">
        {select('departmentId', 'แผนก', keep(departments, equipment?.departmentId))}
        {branches.length > 0 && select('branchId', 'สาขา', keep(branches, equipment?.branchId))}
        {input('installLocation', 'สถานที่ติดตั้ง')}
      </div>
      <div className="row">
        {input('purchaseDate', 'วันที่ซื้อ', 'date')}
        {input('warrantyExpiresOn', 'วันหมดประกัน', 'date')}
        <Field label="สถานะ" error={errors.status}>
          {(p) => (
            <select {...p} value={fields.status} onChange={(e) => set('status')(e.target.value)}>
              {EQUIPMENT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {EQUIPMENT_STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      {input('note', 'หมายเหตุ')}
      <ActionError error={error} />
      <div className="actions">
        <button type="submit" className="button" disabled={pending} aria-busy={pending}>
          {equipment ? 'บันทึก' : 'เพิ่มอุปกรณ์'}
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

type Placement = { installLocation: string; userName: string; departmentId: string; note: string };

export function PlacementForm({ equipment, departments, onDone }: { equipment: Equipment; departments: Department[]; onDone: () => void }) {
  const { pending, error, setError, run } = useAction();
  const [fields, setFields] = useState<Placement>({
    installLocation: equipment.installLocation ?? '',
    userName: equipment.userName ?? '',
    departmentId: equipment.departmentId?.toString() ?? '',
    note: equipment.note ?? '',
  });
  const [errors, setErrors] = useState<Partial<Record<keyof Placement, string>>>({});
  const set = (name: keyof Placement) => (value: string) => setFields((f) => ({ ...f, [name]: value }));

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const parsed = technicianEquipmentSchema.safeParse({ ...fields, departmentId: idOrNull(fields.departmentId) });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    const forbidden = (err: unknown) => {
      if (!(err instanceof ForbiddenError)) return false;
      setError('คุณแก้ไขได้เฉพาะสถานที่ ผู้ถือครอง แผนก และหมายเหตุ');
      return true;
    };
    if (!(await run((db) => updateEquipmentPlacement(db, equipment.id, parsed.data), forbidden))) return;
    toast(`บันทึกอุปกรณ์ ${equipment.assetTag} แล้ว`);
    onDone();
  }

  return (
    <form onSubmit={submit} noValidate aria-label={`แก้ไข ${equipment.assetTag}`}>
      <div className="row">
        <Field label="สถานที่ติดตั้ง" error={errors.installLocation}>
          {(p) => <input {...p} value={fields.installLocation} onChange={(e) => set('installLocation')(e.target.value)} />}
        </Field>
        <Field label="ผู้ใช้งาน" error={errors.userName}>
          {(p) => <input {...p} value={fields.userName} onChange={(e) => set('userName')(e.target.value)} />}
        </Field>
        <Field label="แผนก" error={errors.departmentId}>
          {(p) => (
            <select {...p} value={fields.departmentId} onChange={(e) => set('departmentId')(e.target.value)}>
              <option value="">ไม่ระบุ</option>
              {departments
                .filter((d) => d.isActive || d.id === equipment.departmentId)
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
            </select>
          )}
        </Field>
      </div>
      <Field label="หมายเหตุ" error={errors.note}>
        {(p) => <input {...p} value={fields.note} onChange={(e) => set('note')(e.target.value)} />}
      </Field>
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
