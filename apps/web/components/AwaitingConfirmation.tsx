import { CONFIRM_DAYS, confirmDeadline, formatThaiDateTime, type Ticket } from '@repair/core';
import Link from 'next/link';

// a reporter's done tickets: each closes by itself CONFIRM_DAYS after the finish unless they close it or send it back
export function AwaitingConfirmation({ items }: { items: Ticket[] }) {
  const waiting = items.filter((t) => t.status === 'done' && t.resolvedAt);
  if (waiting.length === 0) return null;
  return (
    <section className="alert alert-warning" aria-labelledby="awaiting-confirmation">
      <h2 id="awaiting-confirmation">มี {waiting.length} ใบรอยืนยันผลการซ่อม</h2>
      <p>ตรวจผลแล้วกด "ปิดงาน" หรือ "ขอแก้ไขใหม่" ภายใน {CONFIRM_DAYS} วัน หากไม่กด ระบบจะปิดงานให้อัตโนมัติ</p>
      <ul>
        {waiting.map((t) => (
          <li key={t.id}>
            <Link href={`/tickets/${t.id}`}>
              {t.ticketNo} {t.title}
            </Link>{' '}
            (ภายใน {formatThaiDateTime(confirmDeadline(t.resolvedAt!))})
          </li>
        ))}
      </ul>
    </section>
  );
}
