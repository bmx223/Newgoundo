import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { StyleSheet, Text, View, FlatList, TouchableOpacity, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { OfficialHeader } from '../../components/OfficialHeader';
import { StatusCard } from '../../components/StatusCard';
import { TrackingStatus } from '../../components/TrackingBadge';
import { fetchDenonciations, DenonciationRow } from '../../lib/reportService';
import { useAuth } from '../../hooks/useAuth';
import { spacing, radius, shadows, useTheme, Palette, Typography } from '../../theme';

type Filter = 'all' | 'active' | 'completed';

interface ReportItem extends DenonciationRow {
  title: string;
  displayDate: string;
}

const getReportTitle = (type: string) => {
  if (type === 'combinee') return 'Signalement multimédia';
  if (type === 'vocale') return 'Signalement vocal';
  return 'Signalement textuel';
};

const formatDate = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('fr-FR', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Date inconnue';

export default function SuiviScreen() {
  const router = useRouter();
  const { isDemo, user } = useAuth();
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);
  const [filter, setFilter] = useState<Filter>('all');
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadReports = useCallback(async () => {
    try {
      const userId = isDemo ? 'demo-user-id' : user?.id;
      const data = await fetchDenonciations(userId);
      setReports(
        data.map((r) => ({
          ...r,
          title: getReportTitle(r.type),
          description: r.description || 'Aucune description disponible.',
          displayDate: formatDate(r.created_at),
        }))
      );
    } catch (err) {
      console.log('Erreur chargement rapports:', err);
      setReports([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isDemo, user?.id]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const onRefresh = () => {
    setRefreshing(true);
    loadReports();
  };

  const filteredReports = useMemo(
    () =>
      reports.filter((r) => {
        if (filter === 'active') return r.status === 'en cours';
        if (filter === 'completed') return r.status === 'traité avec succès';
        return true;
      }),
    [reports, filter]
  );

  const filters: { key: Filter; label: string }[] = [
    { key: 'all', label: 'Tous' },
    { key: 'active', label: 'En cours' },
    { key: 'completed', label: 'Résolus' },
  ];

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <OfficialHeader title="Suivi" />

      <FlatList
        ListHeaderComponent={
          <View style={styles.cardSection}>
            <Text style={styles.sectionTitle}>Filtrer les signalements</Text>
            <View style={styles.filterBar}>
              {filters.map((f) => {
                const active = filter === f.key;
                return (
                  <TouchableOpacity
                    key={f.key}
                    style={[styles.filterBtn, active && styles.filterBtnActive]}
                    onPress={() => setFilter(f.key)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={`Filtre ${f.label}`}
                  >
                    <Text style={[styles.filterText, active && styles.filterTextActive]}>{f.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        }
        data={filteredReports}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
        }
        renderItem={({ item }) => (
          <StatusCard
            title={item.title}
            description={item.description || ''}
            date={item.displayDate}
            status={(item.status as TrackingStatus) || 'en cours'}
            onPress={() => router.push(`/denonciation/${item.id}`)}
          />
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyEmoji}>{loading ? '⏳' : '📦'}</Text>
            <Text style={styles.emptyTitle}>
              {loading ? 'Chargement…' : 'Aucun signalement'}
            </Text>
            {!loading && (
              <Text style={styles.emptyDesc}>Aucun signalement trouvé pour ce filtre.</Text>
            )}
          </View>
        }
      />
    </SafeAreaView>
  );
}

const makeStyles = (colors: Palette, typography: Typography) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  cardSection: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xl,
    padding: spacing.lg,
    marginHorizontal: spacing.xl,
    marginTop: spacing.xl,
    marginBottom: spacing.lg,
    ...shadows.sm,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.text,
    marginBottom: spacing.md,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  filterBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  filterBtn: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: 20,
    backgroundColor: colors.background,
  },
  filterBtnActive: { backgroundColor: colors.primary },
  filterText: { fontSize: 13, fontWeight: '600', color: colors.textMuted },
  filterTextActive: { color: colors.white },
  listContent: { paddingVertical: spacing.md, flexGrow: 1 },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 80, paddingHorizontal: spacing.xxxl },
  emptyEmoji: { fontSize: 48, marginBottom: spacing.lg },
  emptyTitle: { ...typography.h3, marginBottom: spacing.xs },
  emptyDesc: { ...typography.caption, textAlign: 'center' },
});
