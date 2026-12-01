import { listNotifications, markNotificationsRead, type Notification } from '@repair/api';
import { formatThaiDateTime, messageFor } from '@repair/core';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { Screen } from '../../components/Screen';
import { Alert, Button, useUi } from '../../components/ui';
import { db } from '../../lib/supabase';
import { useUnread } from '../../lib/unread';

function Row({ n, onPress }: { n: Notification; onPress: () => void }) {
  const { colors, styles } = useUi();
  const m = messageFor(n.kind, n.ticketNo);
  const unread = !n.readAt;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${m.title}${unread ? ' ยังไม่อ่าน' : ''} ${n.title}`}
      onPress={onPress}
      style={[styles.card, { gap: 4, borderLeftWidth: unread ? 4 : 0, borderLeftColor: colors.primary }]}
    >
      <Text style={{ color: colors.text, fontWeight: unread ? '700' : '400', fontSize: 16 }}>{m.title}</Text>
      <Text style={{ color: colors.text }}>
        {m.body} · {n.title}
      </Text>
      <Text style={styles.hint}>{formatThaiDateTime(n.createdAt)}</Text>
    </Pressable>
  );
}

export default function NotificationsScreen() {
  const { styles } = useUi();
  const router = useRouter();
  const [items, setItems] = useState<Notification[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const { refresh: refreshBadge } = useUnread();

  const reload = useCallback(async () => {
    try {
      setItems(await listNotifications(db));
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoaded(true);
    }
  }, []);

  // a push or a status change may have added rows since the tab was last shown
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  async function open(n: Notification) {
    // failing to mark it read must not keep the user from the ticket
    if (!n.readAt) await markNotificationsRead(db, { ids: [n.id] }).catch(() => {});
    router.push(`/tickets/${n.ticketId}`);
  }

  async function readAll() {
    setBusy(true);
    try {
      await markNotificationsRead(db, 'all');
      refreshBadge();
      await reload();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  async function refresh() {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  }

  return (
    <Screen edges={[]}>
      <View style={{ padding: 16, paddingBottom: 0, gap: 8 }}>
        {items.some((n) => !n.readAt) ? <Button label="อ่านทั้งหมด" onPress={() => void readAll()} disabled={busy} kind="secondary" /> : null}
        {failed ? <Alert>โหลดการแจ้งเตือนไม่สำเร็จ ดึงลงเพื่อลองอีกครั้ง</Alert> : null}
      </View>
      <FlatList
        data={items}
        keyExtractor={(n) => String(n.id)}
        renderItem={({ item }) => <Row n={item} onPress={() => void open(item)} />}
        contentContainerStyle={{ padding: 16, gap: 8 }}
        refreshing={refreshing}
        onRefresh={() => void refresh()}
        ListEmptyComponent={loaded && !failed ? <Text style={[styles.hint, { textAlign: 'center' }]}>ยังไม่มีการแจ้งเตือน</Text> : undefined}
      />
    </Screen>
  );
}
