import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import {
  fetchDenonciationById,
  fetchDenonciationEvents,
  getMediaSignedUrl,
  DenonciationRow,
  DenonciationEventRow,
} from '../../lib/reportService';
import { TrackingBadge, TrackingStatus } from '../../components/TrackingBadge';
import { colors, spacing, radius, shadows, typography } from '../../theme';

const CATEGORIES: Record<string, { label: string; emoji: string }> = {
  fire: { label: 'Incendie', emoji: '🔥' },
  flood: { label: 'Inondation', emoji: '🌊' },
  accident: { label: 'Accident', emoji: '🚗' },
  power: { label: 'Panne', emoji: '⚡' },
  security: { label: 'Sécurité', emoji: '🛡️' },
  other: { label: 'Autre', emoji: '📂' },
};

const GRAVITES: Record<string, { label: string; color: string }> = {
  faible: { label: 'Faible', color: colors.success },
  moyenne: { label: 'Moyenne', color: colors.warning },
  haute: { label: 'Haute', color: '#F97316' },
  critique: { label: 'Critique', color: colors.danger },
};

const AUDIO_EXT = /\.(m4a|aac|mp3|wav|caf)(\?|$)/i;
const isAudio = (uri: string) => AUDIO_EXT.test(uri) || uri.includes('-audio-');

/** Sépare les médias d'un signalement en photo / audio. */
function splitMedia(report: DenonciationRow): { image: string | null; audio: string | null } {
  const urls = report.media_urls?.length ? report.media_urls : report.media_url ? [report.media_url] : [];
  let image: string | null = null;
  let audio: string | null = null;
  for (const url of urls) {
    if (isAudio(url)) audio = url;
    else image = url;
  }
  return { image, audio };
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

function formatTime(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export default function DenonciationDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [report, setReport] = useState<DenonciationRow | null>(null);
  const [events, setEvents] = useState<DenonciationEventRow[]>([]);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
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
      const { image, audio } = splitMedia(data);
      const [signedImage, signedAudio, timeline] = await Promise.all([
        getMediaSignedUrl(image),
        getMediaSignedUrl(audio),
        fetchDenonciationEvents(data.id),
      ]);
      setImageUrl(signedImage);
      setAudioUrl(signedAudio);
      setEvents(timeline);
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

  const category = report ? CATEGORIES[report.categorie ?? 'other'] ?? CATEGORIES.other : null;
  const gravite = report ? GRAVITES[report.gravite] ?? GRAVITES.moyenne : null;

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
            <Text style={styles.categoryEmoji}>{category?.emoji}</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.categoryLabel}>{category?.label}</Text>
              <Text style={styles.tracking}>N° {report.tracking_number}</Text>
            </View>
            <TrackingBadge status={(report.status as TrackingStatus) || 'en cours'} />
          </View>

          {/* Méta : gravité + date */}
          <View style={styles.metaRow}>
            <View style={[styles.graviteChip, { backgroundColor: gravite?.color }]}>
              <Text style={styles.graviteText}>Gravité : {gravite?.label}</Text>
            </View>
            <Text style={styles.date}>{formatDateTime(report.created_at)}</Text>
          </View>

          {/* Photo */}
          {imageUrl && (
            <>
              <Text style={styles.sectionTitle}>Photo</Text>
              <Image source={{ uri: imageUrl }} style={styles.photo} accessibilityLabel="Photo du signalement" />
            </>
          )}

          {/* Message vocal */}
          {audioUrl && (
            <>
              <Text style={styles.sectionTitle}>Message vocal</Text>
              <AudioPlayback url={audioUrl} />
            </>
          )}

          {/* Description */}
          <Text style={styles.sectionTitle}>Description</Text>
          <Text style={styles.description}>{report.description || 'Aucune description.'}</Text>

          {/* Localisation */}
          <Text style={styles.sectionTitle}>Localisation</Text>
          <View style={styles.locationCard}>
            <Text style={styles.locationValue}>📍 {report.repere_local}</Text>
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

/** Lecteur audio pour le message vocal du signalement. */
function AudioPlayback({ url }: { url: string }) {
  const player = useAudioPlayer(url);
  const status = useAudioPlayerStatus(player);

  const togglePlay = () => {
    if (status.playing) {
      player.pause();
      return;
    }
    const finished =
      status.didJustFinish || (status.duration > 0 && status.currentTime >= status.duration);
    if (finished) player.seekTo(0);
    player.play();
  };

  return (
    <View style={styles.audioCard}>
      <Pressable
        style={styles.audioBtn}
        onPress={togglePlay}
        accessibilityRole="button"
        accessibilityLabel={status.playing ? 'Mettre en pause' : 'Écouter le message vocal'}
      >
        <Text style={styles.audioIcon}>{status.playing ? '⏸' : '▶'}</Text>
      </Pressable>
      <Text style={styles.audioTime}>
        {formatTime((status.currentTime || 0) * 1000)} / {formatTime((status.duration || 0) * 1000)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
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
  categoryEmoji: { fontSize: 32 },
  categoryLabel: { ...typography.h2 },
  tracking: { ...typography.caption, fontFamily: 'monospace', marginTop: 2 },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.lg },
  graviteChip: { paddingHorizontal: spacing.md, paddingVertical: 6, borderRadius: radius.pill },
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
  photo: { width: '100%', height: 220, borderRadius: radius.lg, resizeMode: 'cover' },
  description: { ...typography.body, lineHeight: 22, color: colors.textMuted },
  locationCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.lg,
    ...shadows.sm,
  },
  locationValue: { fontSize: 14, fontWeight: '600', color: colors.text },
  coordinates: { fontSize: 11, color: colors.textFaint, fontFamily: 'monospace', marginTop: 4 },
  audioCard: {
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
  audioBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  audioIcon: { fontSize: 18, color: colors.white },
  audioTime: { fontSize: 13, fontWeight: '600', color: colors.textMuted },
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
