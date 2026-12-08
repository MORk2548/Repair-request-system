import { PRIORITY_LABELS, STATUS_LABELS, formatThaiDateTime, overdueLabel, type Ticket } from '@repair/core';
import Link from 'next/link';
import type { ReactNode } from 'react';

export function TicketTable({ items, empty, now = new Date() }: { items: Ticket[]; empty: ReactNode; now?: Date }) {
  if (items.length === 0) return <div className="panel empty">{empty}</div>;
  return (
    <div className="table-wrap ticket-table">
      <table>
        <thead>
          <tr>
            <th>เลขที่</th>
            <th>หัวข้อ</th>
            <th>สถานะ</th>
            <th>ความเร่งด่วน</th>
            <th>วันที่แจ้ง</th>
          </tr>
        </thead>
        <tbody>
          {items.map((t) => (
            <tr key={t.id}>
              <td className="nowrap">
                <Link className="row-link" href={`/tickets/${t.id}`}>
                  {t.ticketNo}
                </Link>
              </td>
              <td className="ticket-subject">{t.title}</td>
              <td>
                <span className={`status status-${t.status}`}>{STATUS_LABELS[t.status]}</span>
                <OverdueBadge ticket={t} now={now} />
              </td>
              <td className="priority-cell">
                {t.priority === 'urgent' ? <span className="priority priority-urgent">{PRIORITY_LABELS.urgent}</span> : PRIORITY_LABELS[t.priority]}
              </td>
              <td className="nowrap date-cell">{formatThaiDateTime(t.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function OverdueBadge({ ticket, now }: { ticket: Pick<Ticket, 'status' | 'createdAt' | 'stageStartedAt'>; now: Date }) {
  const label = overdueLabel(ticket, now);
  return label ? <span className="badge-overdue">{label}</span> : null;
}
