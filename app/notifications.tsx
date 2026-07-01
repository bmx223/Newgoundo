import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  fetchNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  NotificationRow,
} from '../lib/reportService';
import { useAuth } from '../hooks/useAuth';
import { spacing, radius, useTheme, Palette, Typography } from '../theme';

function formatDate(iso: string) {
  const d = new Date(iso);
  const diff = Math.floor((Date.now() - d.getTime()) / 86400000);
  const time = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  if (diff === 0) return `Aujourd'hui, ${time}`;
  if (diff === 1) return `Hier, ${time}`;
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long' });
}

export default function NotificationsScreen() {
  const router = useRouter();
  const { isDemo, user } = useAuth();
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);

  const [items, setItems] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const userId = isDemo ? 'demo-user-id' : user?.id;

  const load = useCallback(async () => {
    try {
      setItems(await fetchNotifications(userId));
    } catch (e) {
      console.log('Erreur notifications:', e);
      setItems([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const openNotif = async (n: NotificationRow) => {
    if (!n.lue) {
      markNotificationRead(n.id).catch(() => {});
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, lue: true } : x)));
    }
    const data = n.data as { denonciation_id?: string; type?: string; demande_id?: string };
    if (data?.type === 'immatriculation') {
      router.push('/immatriculation');
      return;
    }
    const id = data?.denonciation_id;
    if (id) router.push(`/denonciation/${id}`);
  };

  const markAll = async () => {
    await markAllNotificationsRead(userId).catch(() => {});
    setItems((prev) => prev.map((x) => ({ ...x, lue: true })));
  };

  const hasUnread = items.some((n) => !n.lue);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Retour" hitSlop={8}>
          <Text style={styles.backIcon}>‹</Text>
        </Pressable>
        <Text style={styles.headerTitle}>Notifications</Text>
        {hasUnread ? (
          <Pressable onPress={markAll} accessibilityRole="button" accessibilityLabel="Tout marquer comme lu">
            <Text style={styles.markAll}>Tout lire</Text>
          </Pressable>
        ) : (
          <View style={styles.backBtn} />
        )}
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(n) => n.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={colors.primary} />}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={styles.emptyEmoji}>🔔</Text>
              <Text style={styles.emptyTitle}>Aucune notification</Text>
              <Text style={styles.emptyDesc}>Les mises à jour de vos signalements apparaîtront ici.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <Pressable
              style={[styles.item, !item.lue && styles.itemUnread]}
              onPress={() => openNotif(item)}
              accessibilityRole="button"
              accessibilityLabel={item.titre}
            >
              {!item.lue && <View style={styles.dot} />}
              <View style={{ flex: 1 }}>
                <Text style={[styles.title, !item.lue && styles.titleUnread]}>{item.titre}</Text>
                {!!item.corps && <Text style={styles.corps}>{item.corps}</Text>}
                <Text style={styles.date}>{formatDate(item.created_at)}</Text>
              </View>
            </Pressable>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const makeStyles = (colors: Palette, typography: Typography) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      backgroundColor: colors.surface,
    },
    backBtn: { width: 56, height: 40, alignItems: 'flex-start', justifyContent: 'center' },
    backIcon: { fontSize: 32, color: colors.text, marginTop: -4 },
    headerTitle: { ...typography.h3 },
    markAll: { color: colors.primary, fontWeight: '700', fontSize: 13, width: 56, textAlign: 'right' },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xxxl, gap: spacing.sm },
    emptyEmoji: { fontSize: 44 },
    emptyTitle: { ...typography.h3 },
    emptyDesc: { ...typography.caption, textAlign: 'center' },
    list: { padding: spacing.lg, flexGrow: 1, gap: spacing.md },
    item: {
      flexDirection: 'row',
      gap: spacing.md,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.lg,
      padding: spacing.lg,
    },
    itemUnread: { borderColor: colors.primary },
    dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary, marginTop: 5 },
    title: { fontSize: 15, fontWeight: '600', color: colors.text },
    titleUnread: { fontWeight: '800' },
    corps: { fontSize: 13, color: colors.textMuted, marginTop: 3, lineHeight: 18 },
    date: { ...typography.caption, color: colors.textFaint, marginTop: 6 },
  });
