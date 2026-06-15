import React, { useCallback, useEffect, useState, useMemo } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { fetchActualiteById, ActualiteRow } from '../../lib/reportService';
import { colors, spacing, radius, shadows, useTheme, Palette, Typography } from '../../theme';

const TYPE_META: Record<string, { label: string; emoji: string; color: string }> = {
  annonce: { label: 'Annonce', emoji: '📰', color: colors.info },
  campagne: { label: 'Campagne', emoji: '📣', color: '#8B5CF6' },
  alerte: { label: 'Alerte', emoji: '⚠️', color: colors.danger },
};

function formatDate(iso: string | null) {
  if (!iso) return 'Date inconnue';
  return new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
}

export default function ActualiteDetailScreen() {
  const router = useRouter();
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);
  const { id } = useLocalSearchParams<{ id: string }>();
  const [item, setItem] = useState<ActualiteRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const data = await fetchActualiteById(id);
      if (!data) setNotFound(true);
      else setItem(data);
    } catch (err) {
      console.log('Erreur chargement actualité:', err);
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const meta = item ? TYPE_META[item.type] ?? TYPE_META.annonce : null;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          style={styles.backBtn}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Retour"
          hitSlop={8}
        >
          <Text style={styles.backIcon}>‹</Text>
        </Pressable>
        <Text style={styles.headerTitle}>Actualité</Text>
        <View style={styles.backBtn} />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : notFound || !item ? (
        <View style={styles.center}>
          <Text style={styles.emptyEmoji}>🔍</Text>
          <Text style={styles.emptyTitle}>Actualité introuvable</Text>
          <Pressable style={styles.emptyBtn} onPress={() => router.back()}>
            <Text style={styles.emptyBtnText}>Retour</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.metaRow}>
            <View style={[styles.typeTag, { backgroundColor: `${meta?.color}1A` }]}>
              <Text style={[styles.typeText, { color: meta?.color }]}>
                {meta?.emoji} {meta?.label.toUpperCase()}
              </Text>
            </View>
            <Text style={styles.date}>{formatDate(item.date_event)}</Text>
          </View>

          <Text style={styles.title}>{item.titre}</Text>

          {!!item.image_url && (
            <Image source={{ uri: item.image_url }} style={styles.image} accessibilityLabel="Image de l'actualité" />
          )}

          <Text style={styles.body}>{item.contenu}</Text>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const makeStyles = (colors: Palette, typography: Typography) => StyleSheet.create({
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
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  backIcon: { fontSize: 32, color: colors.text, marginTop: -4 },
  headerTitle: { ...typography.h3 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xxxl, gap: spacing.md },
  emptyEmoji: { fontSize: 44 },
  emptyTitle: { ...typography.h3 },
  emptyBtn: { backgroundColor: colors.primary, paddingHorizontal: spacing.xl, paddingVertical: spacing.md, borderRadius: radius.xl },
  emptyBtnText: { color: colors.white, fontWeight: '700' },
  content: { padding: spacing.xl, paddingBottom: 40 },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.lg },
  typeTag: { paddingHorizontal: spacing.md, paddingVertical: 6, borderRadius: radius.md },
  typeText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  date: { ...typography.caption },
  title: { ...typography.h1, marginBottom: spacing.lg, lineHeight: 34 },
  image: { width: '100%', height: 200, borderRadius: radius.lg, resizeMode: 'cover', marginBottom: spacing.lg },
  body: { ...typography.body, color: colors.textMuted, lineHeight: 24 },
});
