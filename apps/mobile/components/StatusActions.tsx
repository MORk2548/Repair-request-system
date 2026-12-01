import { ForbiddenTransitionError, VersionConflictError, attachPhoto, reassignTicket, transitionTicket, type Db, type Technician } from '@repair/api';
import { MAX_PHOTOS, costSchema, reasonSchema, resolutionSchema, ticketActions, type Role, type Ticket, type TicketAction, type TicketStatus } from '@repair/core';
import { useRef, useState } from 'react';
import { Image, Text, View } from 'react-native';
import { pickPhotos, preparePhoto, type PreparedPhoto } from '../lib/photos';
import { db } from '../lib/supabase';
import { Alert, Button, Choices, Field, useUi } from './ui';

type Panel = 'idle' | 'assign' | 'done' | 'reason' | 'reassign' | 'cancel' | 'conflict';
type FieldName = 'assignee' | 'resolution' | 'reason' | 'cost' | 'afterPhotos' | 'symptom';

// the same panels and messages as the web StatusActions
export function StatusActions({
  ticket,
  user,
  technicians,
  onChanged,
  onLeave,
}: {
  ticket: Ticket;
  user: { id: string; role: Role };
  technicians: Technician[];
  onChanged: () => void;
  onLeave: () => void;
}) {
  const { styles } = useUi();
  const busy = useRef(false);
  const [panel, setPanel] = useState<Panel>('idle');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [assignee, setAssignee] = useState<string | null>(null);
  const [resolution, setResolution] = useState('');
  const [reason, setReason] = useState('');
  const [cost, setCost] = useState('');
  const [symptom, setSymptom] = useState('');
  // the move the reason panel is for (REASON_PROMPTS in @repair/core) and the label of its field
  const [move, setMove] = useState<{ to: TicketStatus; label: string }>({ to: 'in_progress', label: 'เหตุผล' });
  const [afterPhotos, setAfterPhotos] = useState<PreparedPhoto[]>([]);

  const base = { ticketId: ticket.id, expectedVersion: ticket.version };
  const actions = ticketActions(ticket, user);

  async function run(call: (db: Db) => Promise<unknown>, after = onChanged) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      await call(db);
      setPanel('idle');
      after();
    } catch (e) {
      if (e instanceof VersionConflictError) setPanel('conflict');
      else setError(e instanceof ForbiddenTransitionError ? 'คุณไม่มีสิทธิ์ทำรายการนี้' : 'ทำรายการไม่สำเร็จ กรุณาลองอีกครั้ง');
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  async function addAfterPhotos(source: 'camera' | 'library') {
    const room = MAX_PHOTOS - afterPhotos.length;
    const tooMany = `แนบรูปหลังซ่อมได้ไม่เกิน ${MAX_PHOTOS} รูป`;
    if (room <= 0) return setFieldErrors((f) => ({ ...f, afterPhotos: tooMany }));
    const picked = await pickPhotos(source, room);
    if (typeof picked === 'string') return setFieldErrors((f) => ({ ...f, afterPhotos: picked }));
    if (picked.length > room) return setFieldErrors((f) => ({ ...f, afterPhotos: tooMany }));
    try {
      const prepared = await Promise.all(picked.map((a, i) => preparePhoto(a, afterPhotos.length + i)));
      setFieldErrors(({ afterPhotos: _, ...rest }) => rest);
      setAfterPhotos((list) => [...list, ...prepared]);
    } catch {
      setFieldErrors((f) => ({ ...f, afterPhotos: 'เตรียมรูปไม่สำเร็จ กรุณาเลือกรูปอื่น' }));
    }
  }

  function open(next: Panel) {
    setFieldErrors({});
    setError(null);
    setPanel(next);
  }

  function choose(a: TicketAction) {
    if (a.kind === 'take') return void run((db) => transitionTicket(db, { ...base, to: 'assigned', assigneeId: user.id }));
    if (a.kind === 'reassign') return open('reassign');
    if (a.needs === 'assignee') return open('assign');
    if (a.needs === 'resolution') return open('done');
    if (a.needs === 'reason') {
      setMove({ to: a.to, label: a.reasonLabel });
      return open('reason');
    }
    if (a.to === 'cancelled') return open('cancel');
    void run((db) => transitionTicket(db, { ...base, to: a.to }));
  }

  function submit() {
    if (busy.current) return;
    const found: Partial<Record<FieldName, string>> = {};
    if ((panel === 'assign' || panel === 'reassign') && !assignee) found.assignee = 'กรุณาเลือกช่าง';
    if (panel === 'reassign' && reason.trim() === '') found.reason = 'กรุณากรอกเหตุผล';
    const parsedResolution = resolutionSchema.safeParse(resolution);
    if (panel === 'done' && !parsedResolution.success) found.resolution = parsedResolution.error.issues[0]!.message;
    const parsedCost = costSchema.safeParse(cost);
    if (panel === 'done' && !parsedCost.success) found.cost = parsedCost.error.issues[0]!.message;
    const parsedSymptom = reasonSchema(move.label).safeParse(symptom);
    if (panel === 'reason' && !parsedSymptom.success) found.symptom = parsedSymptom.error.issues[0]!.message;
    setFieldErrors(found);
    if (Object.keys(found).length > 0) return;

    if (panel === 'assign' && assignee) void run((db) => transitionTicket(db, { ...base, to: 'assigned', assigneeId: assignee }));
    if (panel === 'done' && parsedResolution.success && parsedCost.success) {
      void run(async (db) => {
        // photos first, while the ticket is still in progress; each stored one leaves the list, so a retry sends only the rest
        for (const p of afterPhotos) {
          await attachPhoto(db, ticket.id, { data: p.data, mime: p.mime, size: p.size, name: p.name }, 'after');
          setAfterPhotos((list) => list.filter((x) => x !== p));
        }
        await transitionTicket(db, { ...base, to: 'done', resolution: parsedResolution.data, cost: parsedCost.data });
      });
    }
    if (panel === 'reason' && parsedSymptom.success) void run((db) => transitionTicket(db, { ...base, to: move.to, reason: parsedSymptom.data }));
    // a technician who hands the ticket over can no longer see it
    if (panel === 'reassign' && assignee) {
      void run((db) => reassignTicket(db, { ...base, assigneeId: assignee, reason: reason.trim() }), user.role === 'technician' ? onLeave : onChanged);
    }
  }

  const technicianChoices = (label: string, options: Technician[]) => (
    <Choices label={label} options={options.map((t) => ({ value: t.id, label: t.displayName }))} value={assignee} onChange={setAssignee} error={fieldErrors.assignee} />
  );

  if (actions.length === 0) return null;

  return (
    <View accessibilityLabel="จัดการใบแจ้งซ่อม" style={{ gap: 12 }}>
      {panel === 'conflict' ? (
        <View style={styles.notice}>
          <Alert>มีผู้อื่นอัปเดตใบนี้แล้ว กรุณาโหลดใหม่</Alert>
          <Button label="โหลดใหม่" onPress={onChanged} />
        </View>
      ) : panel === 'idle' ? (
        <View style={styles.row}>
          {actions.map((a) => (
            <Button
              key={a.kind === 'transition' ? a.to : a.kind}
              label={a.label}
              kind={a.kind === 'transition' && a.to === 'cancelled' ? 'secondary' : 'primary'}
              disabled={pending}
              onPress={() => choose(a)}
            />
          ))}
        </View>
      ) : panel === 'cancel' ? (
        <View style={{ gap: 8 }}>
          <Text style={styles.label}>ยืนยันยกเลิกใบแจ้งซ่อม {ticket.ticketNo} หรือไม่</Text>
          <View style={styles.row}>
            <Button label="ยืนยันยกเลิกใบแจ้ง" disabled={pending} onPress={() => void run((db) => transitionTicket(db, { ...base, to: 'cancelled' }))} />
            <Button kind="secondary" label="ไม่ยกเลิก" disabled={pending} onPress={() => open('idle')} />
          </View>
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          {panel === 'assign' && technicianChoices('ช่าง', technicians)}
          {panel === 'reassign' && (
            <>
              {technicianChoices(
                'ช่างคนใหม่',
                technicians.filter((t) => t.id !== ticket.assigneeId),
              )}
              <Field label="เหตุผล" value={reason} onChangeText={setReason} error={fieldErrors.reason} multiline style={{ minHeight: 80, textAlignVertical: 'top' }} />
            </>
          )}
          {panel === 'reason' && (
            <Field label={move.label} value={symptom} onChangeText={setSymptom} error={fieldErrors.symptom} multiline style={{ minHeight: 80, textAlignVertical: 'top' }} />
          )}
          {panel === 'done' && (
            <>
              <Field label="วิธีแก้ไข" value={resolution} onChangeText={setResolution} error={fieldErrors.resolution} multiline style={{ minHeight: 100, textAlignVertical: 'top' }} />
              <Field label="ค่าใช้จ่ายจริง (บาท)" placeholder="ไม่บังคับ" keyboardType="decimal-pad" value={cost} onChangeText={setCost} error={fieldErrors.cost} />
              <View style={styles.field}>
                <Text style={styles.label}>รูปหลังซ่อม</Text>
                <Text style={styles.hint}>ไม่บังคับ ไม่เกิน {MAX_PHOTOS} รูป</Text>
                <View style={styles.row}>
                  <Button kind="secondary" label="ถ่ายรูปหลังซ่อม" disabled={pending} onPress={() => void addAfterPhotos('camera')} />
                  <Button kind="secondary" label="เลือกรูปหลังซ่อม" disabled={pending} onPress={() => void addAfterPhotos('library')} />
                </View>
                {fieldErrors.afterPhotos ? <Alert>{fieldErrors.afterPhotos}</Alert> : null}
                <View style={styles.row}>
                  {afterPhotos.map((p, i) => (
                    <View key={p.uri} style={{ alignItems: 'center', gap: 4 }}>
                      <Image source={{ uri: p.uri }} style={{ width: 72, height: 72, borderRadius: 8 }} accessibilityIgnoresInvertColors />
                      <Button kind="secondary" label="ลบ" accessibilityLabel={`ลบรูป ${p.name}`} onPress={() => setAfterPhotos((list) => list.filter((_, j) => j !== i))} />
                    </View>
                  ))}
                </View>
              </View>
            </>
          )}
          <View style={styles.row}>
            <Button label="ยืนยัน" disabled={pending} onPress={submit} />
            <Button kind="secondary" label="ย้อนกลับ" disabled={pending} onPress={() => open('idle')} />
          </View>
        </View>
      )}
      {error ? <Alert>{error}</Alert> : null}
    </View>
  );
}
