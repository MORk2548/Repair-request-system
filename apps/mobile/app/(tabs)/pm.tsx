import { getCalendar } from '@repair/api';
import { PM_EARLY_DAYS, addDays, bangkokToday, formatThaiDate } from '@repair/core';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { Screen } from '../../components/Screen';
import { Alert, useUi } from '../../components/ui';
import { db } from '../../lib/supabase';

type Round = Awaited<ReturnType<typeof getCalendar>>['pm'][number];

// overdue rounds as far back as the morning reminder email goes, up to the earliest day a round may be recorded ahead
const OVERDUE_DAYS = 30;

function Row({ r, onPress }: { r: Round; onPress: () => void }) {
  const { colors, styles } = useUi();
  const when = `${r.status === 'overdue' ? 'เกินกำหนด' : 'ครบกำหนด'} ${formatThaiDate(r.dueDate)}`;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${r.checkType} ${r.equipmentLabel} ${when}`} onPress={onPress} style={[styles.card, { gap: 4 }]}>
      <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>{r.checkType}</Text>
      <Text style={{ color: colors.text }}>{r.equipmentLabel}</Text>
      <View style={styles.row}>
        <Text style={{ color: r.status === 'overdue' ? colors.error : colors.muted, fontWeight: '600' }}>{when}</Text>
        <Text style={styles.hint}>{r.assigneeName}</Text>
      </View>
    </Pressable>
  );
}

export default function PmScreen() {
  const { styles } = useUi();
  const router = useRouter();
  const [rounds, setRounds] = useState<Round[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const reload = useCallback(async () => {
    const today = bangkokToday(new Date());
    try {
      // RLS gives a technician only their own plans; an admin sees every plan
      const { pm } = await getCalendar(db, { from: addDays(today, -OVERDUE_DAYS), to: addDays(today, PM_EARLY_DAYS) });
      setRounds(pm.filter((r) => r.status !== 'done').sort((a, b) => a.dueDate.localeCompare(b.dueDate)));
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoaded(true);
    }
  }, []);

  // back from recording a round, the list drops it
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  async function refresh() {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  }

  return (
    <Screen edges={[]}>
      {failed ? (
        <View style={{ padding: 16, paddingBottom: 0 }}>
          <Alert>โหลดงาน PM ไม่สำเร็จ ดึงลงเพื่อลองอีกครั้ง</Alert>
        </View>
      ) : null}
      <FlatList
        data={rounds}
        keyExtractor={(r) => `${r.planId}:${r.dueDate}`}
        renderItem={({ item }) => <Row r={item} onPress={() => router.push(`/pm/${item.planId}?due=${item.dueDate}`)} />}
        contentContainerStyle={{ padding: 16, gap: 8 }}
        refreshing={refreshing}
        onRefresh={() => void refresh()}
        ListEmptyComponent={loaded && !failed ? <Text style={[styles.hint, { textAlign: 'center' }]}>ไม่มีงาน PM ที่ต้องบันทึกผล</Text> : undefined}
      />
    </Screen>
  );
}
