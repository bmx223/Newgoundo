import React, { useCallback, useEffect, useState, useMemo } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  fetchDenonciationById,
  fetchDenonciationEvents,
  DenonciationRow,
  DenonciationEventRow,
} from '../../lib/reportService';
import { TrackingBadge, TrackingStatus } from '../../components/TrackingBadge';
import { getCategory, getGravite } from '../../lib/categories';
import { spacing, radius, shadows, useTheme, Palette, Typography } from '../../theme';

const AUDIO_EXT = /\.(m4a|aac|mp3|wav|caf)(\?|$)/i;
const isAudio = (uri: string) => AUDIO_EXT.test(uri) || uri.includes('-audio-');

/**
 * Détecte simplement la présence de médias joints, sans jamais les résoudre
 * en URL affichable : une fois le signalement envoyé, l'auteur ne doit plus
 * pouvoir revoir le contenu (protection en cas de téléphone consulté sans
 * son consentement). Voir la politique storage "media_read_own" (supprimée).
 */
function detectMedia(report: DenonciationRow): { hasImage: boolean; hasAudio: boolean } {
  const urls = report.media_urls?.length ? report.media_urls : report.media_url ? [report.media_url] : [];
  let hasImage = false;
  let hasAudio = false;
  for (const url of urls) {
    if (isAudio(url)) hasAudio = true;
    else hasImage = true;
  }
  return { hasImage, hasAudio };
}

function formatDateTime(iso: string | null) {
  if (!iso) return 'Date inconnue';
  return new Date(iso).toLocaleString('fr-FR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function DenonciationDetailScreen() {
  const router = useRouter();
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);
  const { id } = useLocalSearchParams<{ id: string }>();

  const [report, setReport] = useState<DenonciationRow | null>(null);
  const [events, setEvents] = useState<DenonciationEventRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const data = await fetchDenonciationById(id);
      if (!data) {
        setNotFound(true);
        return;
      }
      setReport(data);
      setEvents(await fetchDenonciationEvents(data.id));
    } catch (err) {
      console.log('Erreur chargement détail:', err);
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const category = report ? getCategory(report.categorie) : null;
  const gravite = report ? getGravite(report.gravite) : null;
  const { hasImage, hasAudio } = report ? detectMedia(report) : { hasImage: false, hasAudio: false };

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
        <Text style={styles.headerTitle}>Détail du signalement</Text>
        <View style={styles.backBtn} />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : notFound || !report ? (
        <View style={styles.center}>
          <Text style={styles.emptyEmoji}>🔍</Text>
          <Text style={styles.emptyTitle}>Signalement introuvable</Text>
          <Pressable style={styles.emptyBtn} onPress={() => router.back()}>
            <Text style={styles.emptyBtnText}>Retour</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {/* En-tête : catégorie + statut */}
          <View style={styles.titleRow}>
            <View style={[styles.categoryIconBadge, { backgroundColor: category?.color }]}>
              <MaterialCommunityIcons name={category?.icon ?? 'dots-horizontal-circle'} size={22} color={colors.white} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.categoryLabel}>{category?.label}</Text>
              <Text style={styles.tracking}>N° {report.tracking_number}</Text>
            </View>
            <TrackingBadge status={(report.status as TrackingStatus) || 'en cours'} />
          </View>

          {/* Méta : gravité + date */}
          <View style={styles.metaRow}>
            <View style={[styles.graviteChip, { backgroundColor: gravite?.color }]}>
              <MaterialCommunityIcons name={gravite?.icon ?? 'gauge'} size={13} color={colors.white} style={styles.graviteIcon} />
              <Text style={styles.graviteText}>Gravité : {gravite?.label}</Text>
            </View>
            <Text style={styles.date}>{formatDateTime(report.created_at)}</Text>
          </View>

          {/* Médias joints — non consultables après l'envoi, pour la protection du signalant */}
          {(hasImage || hasAudio) && (
            <>
              <Text style={styles.sectionTitle}>Médias joints</Text>
              <View style={styles.mediaLockedCard}>
                <Text style={styles.mediaLockedIcon}>🔒</Text>
                <Text style={styles.mediaLockedText}>
                  {hasImage && hasAudio
                    ? 'Photo et message vocal transmis aux secours. '
                    : hasImage
                    ? 'Photo transmise aux secours. '
                    : 'Message vocal transmis aux secours. '}
                  Par mesure de protection, ils ne sont plus consultables depuis l'application après l'envoi.
                </Text>
              </View>
            </>
          )}

          {/* Description */}
          <Text style={styles.sectionTitle}>Description</Text>
          <Text style={styles.description}>{report.description || 'Aucune description.'}</Text>

          {/* Localisation */}
          <Text style={styles.sectionTitle}>Localisation</Text>
          <View style={styles.locationCard}>
            <View style={styles.locationValueRow}>
              <MaterialCommunityIcons name="map-marker-outline" size={15} color={colors.text} />
              <Text style={styles.locationValue}>{report.repere_local}</Text>
            </View>
            {report.latitude != null && report.longitude != null && (
              <Text style={styles.coordinates}>
                Lat {report.latitude.toFixed(5)}, Lon {report.longitude.toFixed(5)}
              </Text>
            )}
          </View>

          {/* Timeline */}
          <Text style={styles.sectionTitle}>Suivi</Text>
          <View style={styles.timeline}>
            {events.length === 0 ? (
              <Text style={styles.description}>Aucun évènement de suivi.</Text>
            ) : (
              events.map((evt, index) => (
                <View key={evt.id} style={styles.eventRow}>
                  <View style={styles.eventMarkerColumn}>
                    <View style={[styles.eventDot, index === events.length - 1 && styles.eventDotActive]} />
                    {index < events.length - 1 && <View style={styles.eventLine} />}
                  </View>
                  <View style={styles.eventBody}>
                    <TrackingBadge status={(evt.status as TrackingStatus) || 'en cours'} />
                    {!!evt.message && <Text style={styles.eventMessage}>{evt.message}</Text>}
                    <Text style={styles.eventDate}>{formatDateTime(evt.created_at)}</Text>
                  </View>
                </View>
              ))
            )}
          </View>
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
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.lg },
  categoryIconBadge: {
    width: 44,
    height: 44,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryLabel: { ...typography.h2 },
  tracking: { ...typography.caption, fontFamily: 'monospace', marginTop: 2 },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.lg },
  graviteChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  graviteIcon: { marginRight: 5 },
  graviteText: { color: colors.white, fontSize: 12, fontWeight: '700' },
  date: { ...typography.caption },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.text,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: spacing.xl,
    marginBottom: spacing.md,
  },
  description: { ...typography.body, lineHeight: 22, color: colors.textMuted },
  mediaLockedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.lg,
    ...shadows.sm,
  },
  mediaLockedIcon: { fontSize: 22 },
  mediaLockedText: { ...typography.body, flex: 1, color: colors.textMuted, lineHeight: 20 },
  locationCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.lg,
    ...shadows.sm,
  },
  locationValueRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  locationValue: { fontSize: 14, fontWeight: '600', color: colors.text },
  coordinates: { fontSize: 11, color: colors.textFaint, fontFamily: 'monospace', marginTop: 4 },
  timeline: { marginTop: spacing.xs },
  eventRow: { flexDirection: 'row', gap: spacing.md },
  eventMarkerColumn: { alignItems: 'center', width: 16 },
  eventDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.border, marginTop: 4 },
  eventDotActive: { backgroundColor: colors.primary },
  eventLine: { flex: 1, width: 2, backgroundColor: colors.border, marginVertical: 4 },
  eventBody: { flex: 1, paddingBottom: spacing.lg, gap: 4 },
  eventMessage: { ...typography.body, color: colors.text },
  eventDate: { ...typography.caption },
});
