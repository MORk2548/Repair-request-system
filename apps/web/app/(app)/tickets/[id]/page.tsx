import { getTicket, listCategories, listTechnicians, markNotificationsRead } from '@repair/api';
import { PRIORITY_LABELS, STATUS_LABELS, autoCloseNote, canEditTicket, canScheduleVisit, confirmDeadline, formatThaiDate, scheduleNote, editedNote, eventLabel, reasonNote, formatBaht, formatThaiDateTime, intakeNote } from '@repair/core';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { CommentList } from '../../../../components/CommentList';
import { DeleteTicket } from '../../../../components/DeleteTicket';
import { EditTicketForm } from '../../../../components/EditTicketForm';
import { ScheduleVisit } from '../../../../components/ScheduleVisit';
import { StatusActions } from '../../../../components/StatusActions';
import { OverdueBadge } from '../../../../components/TicketTable';
import { getSession } from '../../../../lib/session';

export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db, user, role } = await getSession();
  const [ticket, technicians, categories] = await Promise.all([
    getTicket(db, id),
    role === 'reporter' ? [] : listTechnicians(db),
    role === 'technician' ? [] : listCategories(db),
    // opening the ticket reads its notifications; a failure here must not break the page
    markNotificationsRead(db, { ticketId: id }).catch(() => {}),
  ]);
  if (!ticket) notFound();
  const { people, phones } = ticket;
  const name = (personId: string | null) => (personId ? (people[personId] ?? 'ไม่ทราบชื่อ') : '-');
  const contact = (personId: string | null) => {
    const phone = personId ? phones[personId] : undefined;
    return phone ? (
      <>
        {name(personId)} · <a href={`tel:${phone.replace(/[^0-9+]/g, '')}`}>{phone}</a>
      </>
    ) : (
      name(personId)
    );
  };
  const item = (label: string, value: ReactNode) => (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );

  return (
    <div className="stack">
      <p>
        <Link className="button button-secondary" href="/tickets">กลับไปที่รายการใบแจ้งซ่อม</Link>
      </p>

      <article className="panel">
        <div className="detail-head">
          <span className="ticket-code">{ticket.ticketNo}</span>
          <span className={`status status-${ticket.status}`}>{STATUS_LABELS[ticket.status]}</span>
          <OverdueBadge ticket={ticket} now={new Date()} />
        </div>
        <h1>{ticket.title}</h1>
        <dl className="detail-grid">
          {item(
            'ความเร่งด่วน',
            ticket.priority === 'urgent' ? <span className="priority priority-urgent">{PRIORITY_LABELS.urgent}</span> : PRIORITY_LABELS[ticket.priority],
          )}
          {item('หมวดหมู่', ticket.categoryName ?? '-')}
          {ticket.branchName && item('สาขา', ticket.branchName)}
          {ticket.equipment && item('อุปกรณ์', `${ticket.equipment.assetTag} ${ticket.equipment.name}`)}
          {item('สถานที่', ticket.location)}
          {item('ผู้แจ้ง', contact(ticket.reporterId))}
          {item('ช่างผู้รับผิดชอบ', contact(ticket.assigneeId))}
          {ticket.scheduledOn && item('วันนัดเข้าซ่อม', formatThaiDate(ticket.scheduledOn))}
          {item('วันที่แจ้ง', formatThaiDateTime(ticket.createdAt))}
          {item('อัปเดตล่าสุด', formatThaiDateTime(ticket.updatedAt))}
          {ticket.resolvedAt && item('วันที่แก้ไขเสร็จ', formatThaiDateTime(ticket.resolvedAt))}
          {ticket.repairCost !== null && item('ค่าใช้จ่าย', formatBaht(ticket.repairCost))}
          {ticket.status === 'done' && ticket.resolvedAt && item('ยืนยันผลได้ถึง', formatThaiDateTime(confirmDeadline(ticket.resolvedAt)))}
        </dl>

        <section aria-labelledby="description-heading">
          <h2 id="description-heading">รายละเอียด</h2>
          <p className="description">{ticket.description}</p>
        </section>

        {ticket.resolution && (
          <section className="article-section" aria-labelledby="resolution-heading">
            <h2 id="resolution-heading">วิธีแก้ไข</h2>
            <p className="description">{ticket.resolution}</p>
          </section>
        )}

        {(['before', 'after'] as const).map((kind) => {
          const photos = ticket.photos.filter((p) => p.kind === kind);
          if (photos.length === 0) return null;
          const heading = kind === 'before' ? 'รูปก่อนซ่อม' : 'รูปหลังซ่อม';
          return (
            <section key={kind} className="article-section" aria-labelledby={`photos-${kind}`}>
              <h2 id={`photos-${kind}`}>{heading}</h2>
              <ul className="gallery">
                {photos.map((p, i) => (
                  <li key={p.id}>
                    <a href={p.url} target="_blank" rel="noreferrer">
                      <img src={p.url} alt={`${heading} รูปที่ ${i + 1} ของใบ ${ticket.ticketNo} (เปิดขนาดเต็ม)`} />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
        {ticket.photos.length > 0 && ticket.status === 'closed' && <p className="muted">รูปจะถูกลบอัตโนมัติเมื่อปิดงานครบ 1 เดือน</p>}
        {ticket.photos.length > 0 && ticket.status === 'cancelled' && <p className="muted">รูปจะถูกลบอัตโนมัติเมื่อยกเลิกงานครบ 1 เดือน</p>}
      </article>

      {canScheduleVisit(ticket, { id: user.id, role }) && <ScheduleVisit key={`visit-${ticket.version}`} ticket={ticket} />}

      {canEditTicket(ticket, { id: user.id, role }) && <EditTicketForm key={`edit-${ticket.version}`} ticket={ticket} categories={categories} />}

      {/* keyed by version so a refresh after any change starts the panel fresh */}
      <StatusActions key={ticket.version} ticket={ticket} user={{ id: user.id, role }} technicians={technicians} />

      <section className="panel" aria-labelledby="timeline-heading">
        <h2 id="timeline-heading">ประวัติ</h2>
        <ol className="timeline">
          {ticket.events.map((e) => (
            <li key={e.id}>
              <strong>{eventLabel(e)}</strong>
              <div className="when">
                {name(e.actorId)} · <time dateTime={e.createdAt}>{formatThaiDateTime(e.createdAt)}</time>
              </div>
              {e.action === 'created' && intakeNote(e.detail, name(e.actorId)) && <p className="note">{intakeNote(e.detail, name(e.actorId))}</p>}
              {e.action === 'reassigned' && e.detail && <p className="note">เหตุผล: {e.detail}</p>}
              {e.action === 'scheduled' && <p className="note">{scheduleNote(e.detail)}</p>}
              {e.action === 'edited' && editedNote(e.detail) && <p className="note">{editedNote(e.detail)}</p>}
              {e.action === 'status' && e.toStatus === 'done' && e.detail && <p className="note">วิธีแก้ไข: {e.detail}</p>}
              {reasonNote(e) && <p className="note">{reasonNote(e)}</p>}
              {e.action === 'status' && autoCloseNote(e.detail) && <p className="note">{autoCloseNote(e.detail)}</p>}
            </li>
          ))}
        </ol>
      </section>

      <CommentList ticketId={ticket.id} comments={ticket.comments} people={people} />

      {role === 'admin' && <DeleteTicket ticketId={ticket.id} ticketNo={ticket.ticketNo} />}
    </div>
  );
}
