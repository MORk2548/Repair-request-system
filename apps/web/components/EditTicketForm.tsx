'use client';

import { VersionConflictError, updateTicketDetails, type Category } from '@repair/api';
import { PRIORITIES, PRIORITY_LABELS, editTicketSchema, type Priority, type Ticket } from '@repair/core';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Field, fieldErrors } from './Field';
import { toast } from './Toast';
import { ActionError, useAction } from './useAction';

type Editable = Pick<Ticket, 'id' | 'version' | 'title' | 'description' | 'categoryId' | 'priority' | 'location'> & { categoryName: string | null };
type Fields = { title: string; description: string; categoryId: string; priority: Priority; location: string };

export function EditTicketForm({ ticket, categories }: { ticket: Editable; categories: Category[] }) {
  const { pending, error, setError, run } = useAction();
  const [open, setOpen] = useState(false);
  const initial: Fields = {
    title: ticket.title,
    description: ticket.description,
    categoryId: String(ticket.categoryId),
    priority: ticket.priority,
    location: ticket.location,
  };
  const [fields, setFields] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<keyof Fields, string>>>({});
  // pickers leave out closed categories, but the ticket may still be in one
  const options = categories.some((c) => c.id === ticket.categoryId)
    ? categories
    : [{ id: ticket.categoryId, name: ticket.categoryName ?? 'หมวดเดิม' }, ...categories];

  const set = (name: keyof Fields) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setFields((f) => ({ ...f, [name]: e.target.value }));

  function close() {
    setOpen(false);
    setFields(initial);
    setErrors({});
    setError(null);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = editTicketSchema.safeParse({ ...fields, categoryId: Number(fields.categoryId) });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    const saved = await run(
      (db) => updateTicketDetails(db, { ticketId: ticket.id, expectedVersion: ticket.version, ...parsed.data }),
      (err) => {
        if (!(err instanceof VersionConflictError)) return false;
        setError('มีผู้อื่นอัปเดตใบนี้แล้ว กรุณาโหลดหน้าใหม่ก่อนแก้ไข');
        return true;
      },
    );
    if (saved) {
      toast('บันทึกการแก้ไขแล้ว');
      setOpen(false);
    }
  }

  if (!open) {
    return (
      <p className="no-print">
        <button type="button" className="button button-secondary" onClick={() => setOpen(true)}>
          แก้ไขรายละเอียด
        </button>
      </p>
    );
  }

  return (
    <form className="panel stack" onSubmit={submit} noValidate aria-label="แก้ไขรายละเอียดใบแจ้งซ่อม">
      <h2>แก้ไขรายละเอียด</h2>
      <Field label="หัวข้อ" error={errors.title}>
        {(p) => <input {...p} value={fields.title} onChange={set('title')} maxLength={100} />}
      </Field>
      <Field label="รายละเอียด" error={errors.description}>
        {(p) => <textarea {...p} value={fields.description} onChange={set('description')} rows={4} maxLength={2000} />}
      </Field>
      <Field label="หมวดหมู่" error={errors.categoryId}>
        {(p) => (
          <select {...p} value={fields.categoryId} onChange={set('categoryId')}>
            {options.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label="ความเร่งด่วน" error={errors.priority}>
        {(p) => (
          <select {...p} value={fields.priority} onChange={set('priority')}>
            {PRIORITIES.map((pr) => (
              <option key={pr} value={pr}>
                {PRIORITY_LABELS[pr]}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label="สถานที่" error={errors.location}>
        {(p) => <input {...p} value={fields.location} onChange={set('location')} maxLength={100} />}
      </Field>
      <ActionError error={error} />
      <div className="actions">
        <button type="submit" className="button" disabled={pending}>
          บันทึกการแก้ไข
        </button>
        <button type="button" className="button button-secondary" onClick={close} disabled={pending}>
          ยกเลิก
        </button>
      </div>
    </form>
  );
}
