'use client';

import { ForbiddenTransitionError, VersionConflictError, attachPhoto, reassignTicket, transitionTicket, type Db, type Technician } from '@repair/api';
import { MAX_PHOTO_BYTES, MAX_PHOTOS, PHOTO_MIME_TYPES, costSchema, reasonSchema, resolutionSchema, ticketActions, type Role, type Ticket, type TicketAction, type TicketStatus } from '@repair/core';
import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { shrinkPhotos } from '../lib/photos';
import { createBrowserDb } from '../lib/supabase-browser';

// reason: a move that needs a reason (REASON_PROMPTS in @repair/core), with the label of its field
type Panel =
  | { kind: 'idle' }
  | { kind: 'assign' }
  | { kind: 'done' }
  | { kind: 'reason'; to: TicketStatus; label: string }
  | { kind: 'reassign' }
  | { kind: 'cancel' }
  | { kind: 'conflict' };
type Field = 'assignee' | 'resolution' | 'reason' | 'cost' | 'afterPhotos' | 'symptom';
const photoTypes: readonly string[] = PHOTO_MIME_TYPES;

const idle: Panel = { kind: 'idle' };

export function StatusActions({
  ticket,
  user,
  technicians,
}: {
  ticket: Ticket;
  user: { id: string; role: Role };
  technicians: Technician[];
}) {
  const router = useRouter();
  const busy = useRef(false);
  const [panel, setPanel] = useState<Panel>(idle);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, string>>>({});
  const [assignee, setAssignee] = useState('');
  const [resolution, setResolution] = useState('');
  const [reason, setReason] = useState('');
  const [cost, setCost] = useState('');
  const [symptom, setSymptom] = useState('');
  const [afterPhotos, setAfterPhotos] = useState<File[]>([]);
  const [preparing, setPreparing] = useState(false);

  const base = { ticketId: ticket.id, expectedVersion: ticket.version };
  const actions = ticketActions(ticket, user);

  async function run(call: (db: Db) => Promise<unknown>, after: () => void = () => router.refresh()) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      await call(createBrowserDb());
      setPanel(idle);
      after();
    } catch (e) {
      if (e instanceof VersionConflictError) setPanel({ kind: 'conflict' });
      else setError(e instanceof ForbiddenTransitionError ? 'คุณไม่มีสิทธิ์ทำรายการนี้' : 'ทำรายการไม่สำเร็จ กรุณาลองอีกครั้ง');
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  function open(next: Panel) {
    setFieldErrors({});
    setError(null);
    setPanel(next);
  }

  function choose(a: TicketAction) {
    if (a.kind === 'take') return void run((db) => transitionTicket(db, { ...base, to: 'assigned', assigneeId: user.id }));
    if (a.kind === 'reassign') return open({ kind: 'reassign' });
    if (a.needs === 'assignee') return open({ kind: 'assign' });
    if (a.needs === 'resolution') return open({ kind: 'done' });
    if (a.needs === 'reason') return open({ kind: 'reason', to: a.to, label: a.reasonLabel });
    if (a.to === 'cancelled') return open({ kind: 'cancel' });
    void run((db) => transitionTicket(db, { ...base, to: a.to }));
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy.current) return;
    const found: Partial<Record<Field, string>> = {};
    if (panel.kind === 'assign' || panel.kind === 'reassign') {
      if (!assignee) found.assignee = 'กรุณาเลือกช่าง';
    }
    if (panel.kind === 'reassign' && reason.trim() === '') found.reason = 'กรุณากรอกเหตุผล';
    const parsedResolution = resolutionSchema.safeParse(resolution);
    const parsedCost = costSchema.safeParse(cost);
    const parsedSymptom = reasonSchema(panel.kind === 'reason' ? panel.label : 'เหตุผล').safeParse(symptom);
    if (panel.kind === 'reason' && !parsedSymptom.success) found.symptom = parsedSymptom.error.issues[0]!.message;
    if (panel.kind === 'done') {
      if (!parsedResolution.success) found.resolution = parsedResolution.error.issues[0]!.message;
      if (!parsedCost.success) found.cost = parsedCost.error.issues[0]!.message;
      if (afterPhotos.length > MAX_PHOTOS) found.afterPhotos = `แนบรูปหลังซ่อมได้ไม่เกิน ${MAX_PHOTOS} รูป`;
      else if (afterPhotos.some((f) => !photoTypes.includes(f.type) || f.size > MAX_PHOTO_BYTES)) {
        found.afterPhotos = 'รูปต้องเป็น JPEG, PNG หรือ WebP และไม่เกิน 5 MB';
      }
    }
    setFieldErrors(found);
    if (Object.keys(found).length > 0) return;

    if (panel.kind === 'assign') void run((db) => transitionTicket(db, { ...base, to: 'assigned', assigneeId: assignee }));
    if (panel.kind === 'done') {
      void run(async (db) => {
        // photos first, while the ticket is still in progress; each one that is stored leaves the list, so a retry sends only the rest
        for (const f of afterPhotos) {
          await attachPhoto(db, ticket.id, { data: f, mime: f.type, size: f.size, name: f.name }, 'after');
          setAfterPhotos((list) => list.filter((x) => x !== f));
        }
        await transitionTicket(db, { ...base, to: 'done', resolution: parsedResolution.data!, cost: parsedCost.data ?? null });
      });
    }
    if (panel.kind === 'reason') void run((db) => transitionTicket(db, { ...base, to: panel.to, reason: parsedSymptom.data! }));
    if (panel.kind === 'reassign') {
      // a technician who hands the ticket over can no longer see it, so refreshing would land on the not-found page
      const after = user.role === 'technician' ? () => router.push('/tickets') : undefined;
      void run((db) => reassignTicket(db, { ...base, assigneeId: assignee, reason: reason.trim() }), after);
    }
  }

  const describe = (name: Field) => (fieldErrors[name] ? { 'aria-invalid': true, 'aria-describedby': `${name}-error` } : {});
  const fieldError = (name: Field) =>
    fieldErrors[name] && (
      <p id={`${name}-error`} className="field-error">
        {fieldErrors[name]}
      </p>
    );
  const technicianSelect = (label: string, options: Technician[]) => (
    <div className="field">
      <label htmlFor="assignee">{label}</label>
      <select id="assignee" value={assignee} onChange={(e) => setAssignee(e.target.value)} {...describe('assignee')}>
        <option value="">เลือกช่าง</option>
        {options.map((t) => (
          <option key={t.id} value={t.id}>
            {t.displayName}
          </option>
        ))}
      </select>
      {fieldError('assignee')}
    </div>
  );
  const formButtons = (
    <div className="actions">
      <button type="submit" className="button" disabled={pending || preparing}>
        ยืนยัน
      </button>
      <button type="button" className="button button-secondary" disabled={pending} onClick={() => open(idle)}>
        ย้อนกลับ
      </button>
    </div>
  );

  if (actions.length === 0) return null;

  return (
    <section className="panel" aria-label="จัดการใบแจ้งซ่อม">
      {panel.kind === 'conflict' ? (
        <div className="alert alert-warning" role="alert">
          <p>มีผู้อื่นอัปเดตใบนี้แล้ว กรุณาโหลดใหม่</p>
          <div className="actions">
            <button type="button" className="button" onClick={() => router.refresh()}>
              โหลดใหม่
            </button>
          </div>
        </div>
      ) : panel.kind === 'idle' ? (
        <div className="actions">
          {actions.map((a) => (
            <button
              key={a.kind === 'transition' ? a.to : a.kind}
              type="button"
              className={a.kind === 'transition' && a.to === 'cancelled' ? 'button button-danger' : 'button'}
              disabled={pending}
              aria-busy={pending}
              onClick={() => choose(a)}
            >
              {a.label}
            </button>
          ))}
        </div>
      ) : panel.kind === 'cancel' ? (
        <div>
          <p>ยืนยันยกเลิกใบแจ้งซ่อม {ticket.ticketNo} หรือไม่</p>
          <div className="actions">
            <button type="button" className="button button-danger" disabled={pending} onClick={() => void run((db) => transitionTicket(db, { ...base, to: 'cancelled' }))}>
              ยืนยันยกเลิกใบแจ้ง
            </button>
            <button type="button" className="button button-secondary" disabled={pending} onClick={() => open(idle)}>
              ไม่ยกเลิก
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} noValidate>
          {panel.kind === 'assign' && technicianSelect('ช่าง', technicians)}
          {panel.kind === 'reassign' && (
            <>
              {technicianSelect(
                'ช่างคนใหม่',
                technicians.filter((t) => t.id !== ticket.assigneeId),
              )}
              <div className="field">
                <label htmlFor="reason">เหตุผล</label>
                <textarea id="reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} {...describe('reason')} />
                {fieldError('reason')}
              </div>
            </>
          )}
          {panel.kind === 'reason' && (
            <div className="field">
              <label htmlFor="symptom">{panel.label}</label>
              <textarea id="symptom" rows={3} value={symptom} onChange={(e) => setSymptom(e.target.value)} {...describe('symptom')} />
              {fieldError('symptom')}
            </div>
          )}
          {panel.kind === 'done' && (
            <div className="field">
              <label htmlFor="resolution">วิธีแก้ไข</label>
              <textarea id="resolution" rows={4} value={resolution} onChange={(e) => setResolution(e.target.value)} {...describe('resolution')} />
              {fieldError('resolution')}
            </div>
          )}
          {panel.kind === 'done' && (
            <div className="field">
              <label htmlFor="cost">ค่าใช้จ่ายจริง (บาท)</label>
              <input id="cost" inputMode="decimal" placeholder="ไม่บังคับ" value={cost} onChange={(e) => setCost(e.target.value)} {...describe('cost')} />
              {fieldError('cost')}
            </div>
          )}
          {panel.kind === 'done' && (
            <div className="field">
              <label htmlFor="afterPhotos">รูปหลังซ่อม</label>
              <input
                id="afterPhotos"
                type="file"
                multiple
                accept={PHOTO_MIME_TYPES.join(',')}
                onChange={(e) => {
                  const files = [...(e.target.files ?? [])];
                  e.target.value = '';
                  setPreparing(true);
                  void shrinkPhotos(files)
                    .then((shrunk) => setAfterPhotos((list) => [...list, ...shrunk]))
                    .finally(() => setPreparing(false));
                }}
                disabled={preparing}
                {...describe('afterPhotos')}
              />
              <p className="field-hint">ไม่บังคับ ไม่เกิน {MAX_PHOTOS} รูป รูปขนาดใหญ่จะถูกย่อให้อัตโนมัติ</p>
              {preparing && <p className="field-hint" role="status">กำลังย่อรูป…</p>}
              {afterPhotos.length > 0 && (
                <ul className="photos">
                  {afterPhotos.map((f, i) => (
                    <li key={`${f.name}-${i}`}>
                      <span>{f.name}</span>
                      <button type="button" className="button button-secondary" aria-label={`ลบรูป ${f.name}`} onClick={() => setAfterPhotos((list) => list.filter((_, j) => j !== i))}>
                        ลบ
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {fieldError('afterPhotos')}
            </div>
          )}
          {formButtons}
        </form>
      )}
      {error && (
        <p className="alert alert-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
