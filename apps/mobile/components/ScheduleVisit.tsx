import { InvalidDateError, VersionConflictError, scheduleTicket } from '@repair/api';
import { addDays, bangkokToday, formatThaiDate, type Ticket } from '@repair/core';
import { useState } from 'react';
import { View } from 'react-native';
import { db } from '../lib/supabase';
import { Alert, Button, Choices } from './ui';

const WEEKDAYS = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
// shortcut: chips for the next two weeks stand in for a date picker; add one if visits are planned further ahead
const DAYS_AHEAD = 14;

const dayLabel = (d: string) => `${WEEKDAYS[new Date(`${d}T00:00:00Z`).getUTCDay()]} ${formatThaiDate(d).slice(0, 5)}`;

export function ScheduleVisit({ ticket, onChanged }: { ticket: Pick<Ticket, 'id' | 'version' | 'scheduledOn'>; onChanged: () => void }) {
  const today = bangkokToday(new Date());
  const days = Array.from({ length: DAYS_AHEAD }, (_, i) => addDays(today, i));
  // a visit set further ahead (on the web) stays pickable
  if (ticket.scheduledOn && ticket.scheduledOn >= today && !days.includes(ticket.scheduledOn)) days.push(ticket.scheduledOn);
  const [day, setDay] = useState<string | null>(ticket.scheduledOn);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(date: string | null) {
    setPending(true);
    setError(null);
    try {
      await scheduleTicket(db, { ticketId: ticket.id, expectedVersion: ticket.version, date });
      onChanged();
    } catch (e) {
      setError(
        e instanceof VersionConflictError
          ? 'มีผู้อื่นอัปเดตใบนี้แล้ว กรุณาโหลดใหม่'
          : e instanceof InvalidDateError
            ? 'วันนัดต้องไม่ก่อนวันนี้'
            : 'บันทึกวันนัดไม่สำเร็จ กรุณาลองอีกครั้ง',
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <View style={{ gap: 8 }}>
      <Choices label="นัดวันเข้าซ่อม" options={days.map((d) => ({ value: d, label: dayLabel(d) }))} value={day} onChange={setDay} />
      {error ? <Alert>{error}</Alert> : null}
      <Button label="บันทึกวันนัด" onPress={() => void save(day)} disabled={pending || !day || day === ticket.scheduledOn} />
      {ticket.scheduledOn ? <Button label="ยกเลิกวันนัด" kind="secondary" onPress={() => void save(null)} disabled={pending} /> : null}
    </View>
  );
}
