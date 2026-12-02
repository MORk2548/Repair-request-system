import { listNotifications, markNotificationsRead, type Notification } from '@repair/api';
import { formatThaiTime, messageFor, notificationSections, type NotificationGroup } from '@repair/core';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, SectionList, Text, View } from 'react-native';
import { Screen } from '../../components/Screen';
import { Alert, Button, Choices, useUi } from '../../components/ui';
import { db } from '../../lib/supabase';
import { useUnread } from '../../lib/unread';

const PAGE = 20;
const FILTERS = [
  { value: 'unread', label: 'ยังไม่อ่าน' },
  { value: 'all', label: 'ทั้งหมด' },
] as const;
type Filter = (typeof FILTERS)[number]['value'];

function Row({ g, onPress }: { g: NotificationGroup<Notification>; onPress: () => void }) {
  const { colors, styles } = useUi();
  const n = g.latest;
  const m = messageFor(n.kind, n.ticketNo);
  const more = g.count > 1 ? ` · และอีก ${g.count - 1} ความเคลื่อนไหว` : '';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${m.title}${g.unread ? ' ยังไม่อ่าน' : ''} ${n.title}${more}`}
      onPress={onPress}
      style={[styles.card, { gap: 4, borderLeftWidth: g.unread ? 4 : 0, borderLeftColor: colors.primary }]}
    >
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Text numberOfLines={1} style={{ flex: 1, color: colors.text, fontWeight: g.unread ? '700' : '400', fontSize: 16 }}>
          {m.title}
        </Text>
        <Text style={styles.hint}>{formatThaiTime(n.createdAt)}</Text>
      </View>
      <Text numberOfLines={1} style={{ color: colors.text }}>
        {n.title}
        {more}
      </Text>
    </Pressable>
  );
}

export default function NotificationsScreen() {
  const { styles } = useUi();
  const router = useRouter();
  const { count, refresh: refreshBadge } = useUnread();
  // the badge is already loaded by the tabs, so the screen opens where the unread ones are
  const [filter, setFilter] = useState<Filter>(() => (count > 0 ? 'unread' : 'all'));
  const [items, setItems] = useState<Notification[]>([]);
  const [cursor, setCursor] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const loadingMore = useRef(false);
  // a page that arrives after the filter changed belongs to the old list
  const generation = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++generation.current;
    try {
      const page = await listNotifications(db, { limit: PAGE, unreadOnly: filter === 'unread' });
      if (mine !== generation.current) return;
      setItems(page.items);
      setCursor(page.nextCursor);
      setFailed(false);
    } catch {
      if (mine === generation.current) setFailed(true);
    } finally {
      setLoaded(true);
    }
  }, [filter]);

  // a push or a status change may have added rows since the tab was last shown
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  async function loadMore() {
    if (!cursor || loadingMore.current) return;
    loadingMore.current = true;
    const mine = generation.current;
    try {
      const page = await listNotifications(db, { limit: PAGE, before: cursor, unreadOnly: filter === 'unread' });
      if (mine !== generation.current) return;
      setItems((prev) => [...prev, ...page.items]);
      setCursor(page.nextCursor);
    } catch {
      if (mine === generation.current) setFailed(true);
    } finally {
      loadingMore.current = false;
    }
  }

  async function open(g: NotificationGroup<Notification>) {
    // failing to mark it read must not keep the user from the ticket
    if (g.unread) await markNotificationsRead(db, { ticketId: g.latest.ticketId }).catch(() => {});
    router.push(`/tickets/${g.latest.ticketId}`);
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

  const sections = notificationSections(items, new Date()).map((s) => ({ title: s.label, data: s.groups }));

  return (
    <Screen edges={[]}>
      <View style={{ padding: 16, paddingBottom: 0, gap: 8 }}>
        <Choices label="แสดง" options={FILTERS} value={filter} onChange={setFilter} />
        {items.some((n) => !n.readAt) ? <Button label="อ่านทั้งหมด" onPress={() => void readAll()} disabled={busy} kind="secondary" /> : null}
        {failed ? <Alert>โหลดการแจ้งเตือนไม่สำเร็จ ดึงลงเพื่อลองอีกครั้ง</Alert> : null}
      </View>
      <SectionList
        testID="notification-list"
        sections={sections}
        keyExtractor={(g) => String(g.latest.id)}
        renderSectionHeader={({ section }) => (
          <Text accessibilityRole="header" style={[styles.hint, { paddingTop: 8 }]}>
            {section.title}
          </Text>
        )}
        renderItem={({ item }) => <Row g={item} onPress={() => void open(item)} />}
        contentContainerStyle={{ padding: 16, gap: 8 }}
        refreshing={refreshing}
        onRefresh={() => void refresh()}
        onEndReached={() => void loadMore()}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={
          loaded && !failed ? (
            <Text style={[styles.hint, { textAlign: 'center' }]}>
              {filter === 'unread' ? 'ไม่มีการแจ้งเตือนที่ยังไม่อ่าน' : 'ยังไม่มีการแจ้งเตือน'}
            </Text>
          ) : undefined
        }
      />
    </Screen>
  );
}
