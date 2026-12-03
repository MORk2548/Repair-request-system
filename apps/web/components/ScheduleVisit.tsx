'use client';

import { InvalidDateError, VersionConflictError, scheduleTicket } from '@repair/api';
import { bangkokToday, visitDaySchema, type Ticket } from '@repair/core';
import { useState, type FormEvent } from 'react';
import { Field } from './Field';
import { toast } from './Toast';
import { ActionError, useAction } from './useAction';

export function ScheduleVisit({ ticket }: { ticket: Pick<Ticket, 'id' | 'version' | 'scheduledOn'> }) {
  const { pending, error, setError, run } = useAction();
  const [day, setDay] = useState(ticket.scheduledOn ?? '');
  const [fieldError, setFieldError] = useState<string>();
  const today = bangkokToday(new Date());

  const save = (date: string | null, done: string) =>
    run(
      (db) => scheduleTicket(db, { ticketId: ticket.id, expectedVersion: ticket.version, date }),
      (err) => {
        if (err instanceof VersionConflictError) setError('มีผู้อื่นอัปเดตใบนี้แล้ว กรุณาโหลดหน้าใหม่');
        else if (err instanceof InvalidDateError) setFieldError('วันนัดต้องไม่ก่อนวันนี้');
        else return false;
        return true;
      },
    ).then((ok) => ok && toast(done));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = visitDaySchema(today).safeParse(day);
    if (!parsed.success) return setFieldError(day ? parsed.error.issues[0]!.message : 'กรุณาเลือกวันนัด');
    setFieldError(undefined);
    await save(parsed.data, 'บันทึกวันนัดเข้าซ่อมแล้ว');
  }

  return (
    <form className="panel stack no-print" onSubmit={submit} noValidate aria-label="นัดวันเข้าซ่อม">
      <h2>นัดวันเข้าซ่อม</h2>
      <p className="muted">วันนัดจะขึ้นในปฏิทินงานแทนวันที่แจ้ง และผู้แจ้งจะได้รับแจ้งเตือน</p>
      <Field label="วันนัด" error={fieldError}>
        {(p) => <input {...p} type="date" min={today} value={day} onChange={(e) => setDay(e.target.value)} />}
      </Field>
      <ActionError error={error} />
      <div className="actions">
        <button type="submit" className="button" disabled={pending}>
          บันทึกวันนัด
        </button>
        {ticket.scheduledOn && (
          <button type="button" className="button button-secondary" disabled={pending} onClick={() => save(null, 'ยกเลิกวันนัดแล้ว')}>
            ยกเลิกวันนัด
          </button>
        )}
      </div>
    </form>
  );
}
