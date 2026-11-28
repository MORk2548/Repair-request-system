import { adminListUsers, listBranches, listCategories, listEquipment, type Branch, type Category, type Equipment } from '@repair/api';
import {
  INTAKE_CHANNELS,
  INTAKE_CHANNEL_LABELS,
  MAX_PHOTOS,
  PRIORITIES,
  PRIORITY_LABELS,
  createTicketSchema,
  onBehalfSchema,
  type IntakeChannel,
  type Priority,
} from '@repair/core';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, KeyboardAvoidingView, Pressable, ScrollView, Text, View } from 'react-native';
import { Screen } from '../../components/Screen';
import { Alert, Button, Choices, Field, useUi } from '../../components/ui';
import { pickPhotos, preparePhoto } from '../../lib/photos';
import { db } from '../../lib/supabase';
import { useProfile } from '../../lib/useProfile';
import { useTicketSubmit } from '../../lib/useTicketSubmit';

type Fields = {
  title: string;
  description: string;
  categoryId: number | null;
  branchId: number | null;
  priority: Priority;
  location: string;
  reporterId: string | null;
  channel: IntakeChannel | null;
};
type Reporter = { id: string; displayName: string; branchId: number | null };
type FieldErrors = Partial<Record<keyof Fields, string>>;

const SEARCH_DELAY_MS = 300;
const priorityOptions = PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABELS[p] }));
const channelOptions = INTAKE_CHANNELS.map((c) => ({ value: c, label: INTAKE_CHANNEL_LABELS[c] }));

export default function NewTicketScreen() {
  const { colors, styles } = useUi();
  const router = useRouter();
  const form = useTicketSubmit(() => router.back());
  const { userId, profile } = useProfile();
  const isAdmin = profile?.role === 'admin';
  const [reporters, setReporters] = useState<Reporter[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [fields, setFields] = useState<Fields>({
    title: '',
    description: '',
    categoryId: null,
    branchId: null,
    priority: 'normal',
    location: '',
    reporterId: null,
    channel: null,
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [equipmentQuery, setEquipmentQuery] = useState('');
  const [equipment, setEquipment] = useState<Equipment | null>(null);
  const [matches, setMatches] = useState<Equipment[]>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  const locked = form.ticket !== null;

  useEffect(() => {
    listCategories(db).then(setCategories, () => setLoadError(true));
    // without branches the field is hidden and the database uses the reporter's branch
    listBranches(db).then(setBranches, () => setBranches([]));
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    adminListUsers(db).then(
      (users) =>
        setReporters(users.filter((u) => u.isActive && u.id !== userId).map((u) => ({ id: u.id, displayName: u.displayName, branchId: u.branchId }))),
      () => setLoadError(true),
    );
  }, [isAdmin, userId]);

  const defaultBranchId = profile?.branchId ?? null;
  useEffect(() => {
    if (defaultBranchId !== null) setFields((f) => (f.branchId === null ? { ...f, branchId: defaultBranchId } : f));
  }, [defaultBranchId]);

  useEffect(() => {
    const q = equipmentQuery.trim();
    setMatches([]);
    if (!q || equipment) return;
    let live = true;
    const timer = setTimeout(() => {
      listEquipment(db, { q }).then(
        (rows) => live && setMatches(rows),
        () => live && setMatches([]),
      );
    }, SEARCH_DELAY_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [equipmentQuery, equipment]);

  const set = (name: 'title' | 'description' | 'location') => (value: string) => setFields((f) => ({ ...f, [name]: value }));

  function pickEquipment(e: Equipment) {
    setEquipment(e);
    setEquipmentQuery(`${e.assetTag} ${e.name}`);
    const location = e.installLocation;
    if (location) setFields((f) => ({ ...f, location }));
    const branchId = e.branchId;
    if (branchId !== null && branches.some((b) => b.id === branchId)) setFields((f) => ({ ...f, branchId }));
  }

  async function addPhotos(source: 'camera' | 'library') {
    const room = MAX_PHOTOS - form.photos.length;
    if (room <= 0) return setPhotoError(`แนบรูปได้ไม่เกิน ${MAX_PHOTOS} รูป`);
    const picked = await pickPhotos(source, room);
    if (typeof picked === 'string') return setPhotoError(picked);
    if (picked.length === 0) return;
    // Android's picker may ignore selectionLimit
    if (picked.length > room) return setPhotoError(`แนบรูปได้ไม่เกิน ${MAX_PHOTOS} รูป`);
    try {
      const prepared = await Promise.all(picked.map((a, i) => preparePhoto(a, form.photos.length + i)));
      setPhotoError(null);
      form.setPhotos((p) => [...p, ...prepared]);
    } catch {
      setPhotoError('เตรียมรูปไม่สำเร็จ กรุณาเลือกรูปอื่น');
    }
  }

  function submit() {
    if (form.sending) return;
    const parsed = createTicketSchema.safeParse({ ...fields, equipmentId: equipment?.id ?? null, clientRequestId: form.clientRequestId });
    const who = isAdmin ? onBehalfSchema.safeParse({ reporterId: fields.reporterId ?? '', channel: fields.channel }) : null;
    if (!parsed.success || (who && !who.success)) {
      const found: FieldErrors = {};
      for (const issue of [...(who?.error?.issues ?? []), ...(parsed.error?.issues ?? [])]) found[issue.path[0] as keyof Fields] ??= issue.message;
      return setErrors(found);
    }
    setErrors({});
    void form.submit(parsed.data, who?.data);
  }

  return (
    <Screen edges={['bottom', 'left', 'right']}>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      {/* on iOS the native header is translucent and floats over the screen; this makes the scroll view start below it */}
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
        <View pointerEvents={locked ? 'none' : 'auto'} style={{ gap: 12, opacity: locked ? 0.6 : 1 }}>
          {isAdmin ? (
            <>
              <Choices
                label="ผู้แจ้ง"
                options={reporters.map((r) => ({ value: r.id, label: r.displayName }))}
                value={fields.reporterId}
                onChange={(reporterId) => {
                  const branchId = reporters.find((r) => r.id === reporterId)?.branchId;
                  setFields((f) => ({ ...f, reporterId, ...(branchId != null && { branchId }) }));
                }}
                error={errors.reporterId}
              />
              <Choices label="ช่องทางที่รับแจ้ง" options={channelOptions} value={fields.channel} onChange={(channel) => setFields((f) => ({ ...f, channel }))} error={errors.channel} />
            </>
          ) : null}
          <Field label="หัวข้อ" value={fields.title} onChangeText={set('title')} error={errors.title} editable={!locked} />
          <Field label="รายละเอียด" value={fields.description} onChangeText={set('description')} error={errors.description} multiline numberOfLines={4} style={{ minHeight: 100, textAlignVertical: 'top' }} editable={!locked} />
          {loadError ? <Alert>โหลดหมวดหมู่ไม่สำเร็จ กรุณากลับไปแล้วเปิดใหม่</Alert> : null}
          <Choices
            label="หมวดหมู่"
            options={categories.map((c) => ({ value: c.id, label: c.name }))}
            value={fields.categoryId}
            onChange={(categoryId) => setFields((f) => ({ ...f, categoryId }))}
            error={errors.categoryId}
          />
          {branches.length > 0 ? (
            <Choices
              label="สาขา"
              options={branches.map((b) => ({ value: b.id, label: b.name }))}
              value={fields.branchId}
              onChange={(branchId) => setFields((f) => ({ ...f, branchId }))}
            />
          ) : null}
          <Choices label="ความเร่งด่วน" options={priorityOptions} value={fields.priority} onChange={(priority) => setFields((f) => ({ ...f, priority }))} />

          <Field
            label="อุปกรณ์ (ไม่บังคับ)"
            placeholder="ค้นด้วยรหัสทรัพย์สิน ชื่อเครื่อง หรือ SN"
            autoCorrect={false}
            value={equipmentQuery}
            editable={!locked}
            onChangeText={(q) => {
              setEquipmentQuery(q);
              setEquipment(null);
            }}
          />
          {matches.map((m) => (
            <Pressable
              key={m.id}
              accessibilityRole="button"
              accessibilityLabel={`${m.assetTag} ${m.name}${m.serialNo ? ` SN ${m.serialNo}` : ''}`}
              onPress={() => pickEquipment(m)}
              style={[styles.card, { minHeight: 44, justifyContent: 'center', paddingVertical: 8, borderRadius: 8 }]}
            >
              <Text style={styles.text}>
                <Text style={{ fontWeight: '700' }}>{m.assetTag}</Text> {m.name}
                {m.serialNo ? ` SN ${m.serialNo}` : ''}
              </Text>
            </Pressable>
          ))}

          <Field label="สถานที่" value={fields.location} onChangeText={set('location')} error={errors.location} editable={!locked} />

          <View style={styles.field}>
            <Text style={styles.label}>รูป</Text>
            <Text style={styles.hint}>ไม่เกิน {MAX_PHOTOS} รูป</Text>
            <View style={styles.row}>
              <Button kind="secondary" label="ถ่ายรูป" onPress={() => void addPhotos('camera')} />
              <Button kind="secondary" label="เลือกจากคลังรูป" onPress={() => void addPhotos('library')} />
            </View>
            {photoError ? <Alert>{photoError}</Alert> : null}
            <View style={styles.row}>
              {form.photos.map((p, i) => (
                <View key={p.uri} style={{ alignItems: 'center', gap: 4 }}>
                  <Image source={{ uri: p.uri }} style={{ width: 88, height: 88, borderRadius: 8 }} accessibilityIgnoresInvertColors />
                  <Button kind="secondary" label="ลบ" accessibilityLabel={`ลบรูป ${p.name}`} onPress={() => form.setPhotos((ps) => ps.filter((_, j) => j !== i))} />
                </View>
              ))}
            </View>
          </View>
        </View>

        {form.submitError ? <Alert>ส่งใบแจ้งซ่อมไม่สำเร็จ กรุณาลองอีกครั้ง</Alert> : null}

        {form.uploadFailed ? (
          <View style={styles.notice}>
            <Alert>สร้างใบแจ้งซ่อมแล้ว แต่อัปโหลดรูปไม่สำเร็จ</Alert>
            <Button label="ลองอัปโหลดรูปอีกครั้ง" onPress={() => void form.retryUpload()} />
            <Button kind="secondary" label="ไปที่รายการใบแจ้งซ่อม" onPress={() => router.back()} />
          </View>
        ) : (
          <Button label="ส่งใบแจ้งซ่อม" onPress={submit} disabled={form.sending || locked} />
        )}
      </ScrollView>
    </KeyboardAvoidingView>
    </Screen>
  );
}
