import { InspectionError, listCategories, listCheckTypes, listPlans, recordInspection, type Category, type Plan } from '@repair/api';
import { INSPECTION_ERROR_MESSAGES, bangkokToday, formatThaiDate, inspectionTicketSchema } from '@repair/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, ScrollView, Text, View } from 'react-native';
import { Screen } from '../../components/Screen';
import { Alert, Button, Choices, Field, useUi } from '../../components/ui';
import { db } from '../../lib/supabase';

type Loaded = { plan: Plan; items: string[]; categories: Category[] } | null;
type Done = Awaited<ReturnType<typeof recordInspection>>;
type Errors = Partial<Record<'results' | 'title' | 'categoryId', string>>;

const RESULT_CHOICES = [
  { value: 'ok', label: 'ผ่าน' },
  { value: 'fail', label: 'ไม่ผ่าน' },
] as const;
const TICKET_CHOICES = [
  { value: 'yes', label: 'เปิดใบแจ้งซ่อม' },
  { value: 'no', label: 'ไม่เปิด' },
] as const;

// the same rules as the web InspectionForm; record_inspection() decides
export default function InspectScreen() {
  const { colors, styles } = useUi();
  const router = useRouter();
  const { plan: planParam, due = '' } = useLocalSearchParams<{ plan: string; due: string }>();
  const [loaded, setLoaded] = useState<Loaded | undefined>(undefined);
  const [results, setResults] = useState<('ok' | 'fail' | null)[]>([]);
  const [note, setNote] = useState('');
  const [openTicket, setOpenTicket] = useState<'yes' | 'no'>('yes');
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    let live = true;
    Promise.all([listPlans(db, { today: bangkokToday(new Date()) }), listCheckTypes(db, { includeInactive: true }), listCategories(db)]).then(
      ([plans, checkTypes, categories]) => {
        if (!live) return;
        const plan = plans.find((p) => p.id === Number(planParam));
        const items = plan ? (checkTypes.find((c) => c.id === plan.checkTypeId)?.items ?? []) : [];
        setResults(items.map(() => null));
        setLoaded(plan ? { plan, items, categories } : null);
      },
      () => live && setLoaded(null),
    );
    return () => {
      live = false;
    };
  }, [planParam]);

  if (loaded === undefined) return <ActivityIndicator style={{ flex: 1 }} size="large" color={colors.primary} accessibilityLabel="กำลังโหลด" />;
  if (loaded === null) {
    return (
      <View style={styles.screen}>
        <Alert>ไม่พบแผนนี้ หรือโหลดไม่สำเร็จ</Alert>
      </View>
    );
  }

  const failed = results.includes('fail');

  async function submit() {
    if (busy.current) return;
    const found: Errors = {};
    if (results.includes(null)) found.results = INSPECTION_ERROR_MESSAGES.incomplete_results;
    const ticket = failed && openTicket === 'yes' ? inspectionTicketSchema.safeParse({ title, categoryId: categoryId ?? 0 }) : null;
    if (ticket && !ticket.success) {
      for (const issue of ticket.error.issues) found[issue.path[0] as 'title' | 'categoryId'] ??= issue.message;
    }
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      setDone(
        await recordInspection(db, {
          planId: loaded!.plan.id,
          dueDate: due,
          results: results.map((r) => r === 'ok'),
          note: note.trim(),
          ...(ticket?.data && { ticket: ticket.data }),
        }),
      );
    } catch (e) {
      setError(e instanceof InspectionError ? INSPECTION_ERROR_MESSAGES[e.reason] : 'บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง');
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  const { plan, items, categories } = loaded;
  return (
    <Screen edges={['bottom', 'left', 'right']}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
          <Text style={[styles.label, { fontSize: 20 }]}>{plan.checkTypeName}</Text>
          <Text style={{ color: colors.text }}>
            {plan.equipmentLabel} · รอบวันที่ {formatThaiDate(due)}
          </Text>
          {done ? (
            <View style={[styles.card, { gap: 8 }]} accessibilityRole="summary">
              <Text style={[styles.label, { color: colors.text }]}>บันทึกผลแล้ว: {done.result === 'pass' ? 'ผ่าน' : 'ไม่ผ่าน'}</Text>
              {done.ticketId ? <Button label={`เปิดใบแจ้งซ่อม ${done.ticketNo}`} onPress={() => router.push(`/tickets/${done.ticketId}`)} /> : null}
              <Button label="กลับไปที่งาน PM" kind="secondary" onPress={() => router.back()} />
            </View>
          ) : (
            <>
              {items.map((item, i) => (
                <Choices
                  // items may repeat a text; their order is fixed
                  key={i}
                  label={`${i + 1}. ${item}`}
                  options={RESULT_CHOICES}
                  value={results[i] ?? null}
                  onChange={(v) => setResults((rs) => rs.map((r, j) => (j === i ? v : r)))}
                />
              ))}
              {errors.results ? <Alert>{errors.results}</Alert> : null}
              <Field label="หมายเหตุ" value={note} onChangeText={setNote} maxLength={500} multiline />
              {failed ? (
                <>
                  <Choices label="ข้อที่ไม่ผ่าน" options={TICKET_CHOICES} value={openTicket} onChange={setOpenTicket} />
                  {openTicket === 'yes' ? (
                    <>
                      <Field label="อาการสำหรับใบแจ้งซ่อม" value={title} onChangeText={setTitle} maxLength={100} error={errors.title} />
                      <Choices
                        label="หมวดหมู่"
                        options={categories.map((c) => ({ value: c.id, label: c.name }))}
                        value={categoryId}
                        onChange={setCategoryId}
                        error={errors.categoryId}
                      />
                    </>
                  ) : null}
                </>
              ) : null}
              {error ? <Alert>{error}</Alert> : null}
              <Button label="บันทึกผลตรวจ" onPress={() => void submit()} disabled={pending} />
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
