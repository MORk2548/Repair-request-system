'use client';

import { InspectionError, recordInspection, type Category } from '@repair/api';
import { INSPECTION_ERROR_MESSAGES, inspectionTicketSchema } from '@repair/core';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Field, fieldErrors } from './Field';
import { ActionError, useAction } from './useAction';

type Props = { planId: number; dueDate: string; items: string[]; categories: Category[] };

export function InspectionForm({ planId, dueDate, items, categories }: Props) {
  const { pending, error, setError, run } = useAction();
  const [results, setResults] = useState<(boolean | null)[]>(() => items.map(() => null));
  const [note, setNote] = useState('');
  const [openTicket, setOpenTicket] = useState(true);
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [errors, setErrors] = useState<Partial<Record<'results' | 'title' | 'categoryId', string>>>({});
  const [done, setDone] = useState<{ result: 'pass' | 'fail'; ticketId: string | null; ticketNo: string | null } | null>(null);
  const failed = results.some((r) => r === false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const found: typeof errors = {};
    if (results.some((r) => r === null)) found.results = INSPECTION_ERROR_MESSAGES.incomplete_results;
    const ticket = failed && openTicket ? inspectionTicketSchema.safeParse({ title, categoryId: Number(categoryId) }) : null;
    if (ticket && !ticket.success) Object.assign(found, fieldErrors(ticket.error));
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const refused = (err: unknown) => {
      if (!(err instanceof InspectionError)) return false;
      setError(INSPECTION_ERROR_MESSAGES[err.reason]);
      return true;
    };
    await run(async (db) => {
      setDone(
        await recordInspection(db, {
          planId,
          dueDate,
          results: results as boolean[],
          note,
          ...(ticket?.data && { ticket: ticket.data }),
        }),
      );
    }, refused);
  }

  if (done) {
    return (
      <div className="alert alert-success" role="status">
        <p>บันทึกผลแล้ว: {done.result === 'pass' ? 'ผ่าน' : 'ไม่ผ่าน'}</p>
        {done.ticketId && (
          <p>
            เปิดใบแจ้งซ่อม <Link href={`/tickets/${done.ticketId}`}>{done.ticketNo}</Link> แล้ว
          </p>
        )}
      </div>
    );
  }

  return (
    <form className="panel stack" onSubmit={submit} noValidate aria-label="บันทึกผลตรวจ">
      <fieldset className="stack" aria-describedby={errors.results ? 'results-error' : undefined}>
        <legend>ผลตรวจรายข้อ</legend>
        {items.map((item, i) => (
          <div key={item} className="choice-row" role="radiogroup" aria-label={item}>
            <span>
              {i + 1}. {item}
            </span>
            {([true, false] as const).map((ok) => (
              <label key={String(ok)} className="choice">
                <input
                  type="radio"
                  name={`item-${i}`}
                  checked={results[i] === ok}
                  onChange={() => setResults((r) => r.map((v, j) => (j === i ? ok : v)))}
                />
                {ok ? 'ผ่าน' : 'ไม่ผ่าน'}
              </label>
            ))}
          </div>
        ))}
        {errors.results && (
          <p id="results-error" className="field-error">
            {errors.results}
          </p>
        )}
      </fieldset>
      <Field label="หมายเหตุ">{(p) => <textarea {...p} rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      {failed && (
        <div className="stack">
          <label className="choice">
            <input type="checkbox" checked={openTicket} onChange={(e) => setOpenTicket(e.target.checked)} />
            เปิดใบแจ้งซ่อมจากข้อที่ไม่ผ่าน
          </label>
          {openTicket && (
            <div className="row">
              <Field label="อาการสำหรับใบแจ้งซ่อม" error={errors.title}>
                {(p) => <input {...p} value={title} onChange={(e) => setTitle(e.target.value)} />}
              </Field>
              <Field label="หมวดหมู่" error={errors.categoryId}>
                {(p) => (
                  <select {...p} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                    <option value="">เลือกหมวดหมู่</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            </div>
          )}
        </div>
      )}
      <ActionError error={error} />
      <div className="actions">
        <button type="submit" className="button" disabled={pending} aria-busy={pending}>
          บันทึกผลตรวจ
        </button>
      </div>
    </form>
  );
}
