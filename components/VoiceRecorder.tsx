import React, { useCallback, useEffect, useRef, useState, useMemo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  useAudioRecorder,
  useAudioRecorderState,
  useAudioPlayer,
  useAudioPlayerStatus,
  RecordingPresets,
  setAudioModeAsync,
  requestRecordingPermissionsAsync,
} from 'expo-audio';
import { radius, spacing, shadows, useTheme, Palette } from '../theme';

const DEFAULT_MAX_DURATION_SEC = 90;

/** Formate une durée en millisecondes au format `m:ss`. */
function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

interface VoiceRecorderProps {
  /** URI du message vocal enregistré, ou `null` si aucun. */
  value: string | null;
  /** Notifie le parent du nouvel URI (ou `null` après suppression). */
  onChange: (uri: string | null) => void;
  /** Durée maximale d'enregistrement en secondes (arrêt automatique). */
  maxDurationSec?: number;
  /** Remonte un message d'erreur (permission refusée, échec…). */
  onError?: (message: string) => void;
}

/**
 * Capture d'un message vocal pour un signalement (expo-audio, SDK 54).
 * Trois états : invite à enregistrer → enregistrement en cours (minuteur +
 * arrêt) → message enregistré (ré-écoute + suppression). Complémentaire au
 * texte et à la photo.
 */
export const VoiceRecorder: React.FC<VoiceRecorderProps> = ({
  value,
  onChange,
  maxDurationSec = DEFAULT_MAX_DURATION_SEC,
  onError,
}) => {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, 250);
  const finalizingRef = useRef(false);
  const [preparing, setPreparing] = useState(false);
  const maxMs = maxDurationSec * 1000;

  const stop = useCallback(async () => {
    if (finalizingRef.current) return; // évite un double-arrêt (minuteur + appui)
    finalizingRef.current = true;
    try {
      await recorder.stop();
    } catch {
      // ignore : l'enregistrement est peut-être déjà arrêté
    }
    await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    if (recorder.uri) onChange(recorder.uri);
    finalizingRef.current = false;
  }, [recorder, onChange]);

  const start = useCallback(async () => {
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        onError?.("L'accès au microphone est nécessaire pour enregistrer un message vocal.");
        return;
      }
      setPreparing(true);
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch {
      onError?.("Impossible de démarrer l'enregistrement.");
    } finally {
      setPreparing(false);
    }
  }, [recorder, onError]);

  // Arrêt automatique à la durée maximale.
  useEffect(() => {
    if (state.isRecording && state.durationMillis >= maxMs) stop();
  }, [state.isRecording, state.durationMillis, maxMs, stop]);

  // Sécurité : arrêter l'enregistrement si l'écran est quitté en cours de route.
  useEffect(() => {
    return () => {
      recorder.stop().catch(() => {});
    };
  }, [recorder]);

  if (value) {
    return <RecordedView uri={value} onDelete={() => onChange(null)} />;
  }

  if (state.isRecording) {
    return (
      <View style={styles.card}>
        <View style={styles.recordingInfo}>
          <View style={styles.dot} />
          <Text style={styles.timer}>{formatDuration(state.durationMillis)}</Text>
          <Text style={styles.maxHint}>/ {formatDuration(maxMs)}</Text>
        </View>
        <Pressable
          style={[styles.circleBtn, styles.stopBtn]}
          onPress={stop}
          accessibilityRole="button"
          accessibilityLabel="Arrêter l'enregistrement"
        >
          <View style={styles.stopSquare} />
        </Pressable>
      </View>
    );
  }

  return (
    <Pressable
      style={styles.startBtn}
      onPress={start}
      disabled={preparing}
      accessibilityRole="button"
      accessibilityLabel="Enregistrer un message vocal"
      accessibilityHint={`Durée maximale ${maxDurationSec} secondes`}
    >
      {preparing ? (
        <ActivityIndicator color={colors.primary} />
      ) : (
        <>
          <MaterialCommunityIcons name="microphone-outline" size={22} color={colors.textMuted} style={styles.micIcon} />
          <Text style={styles.startText}>Enregistrer un message vocal</Text>
        </>
      )}
    </Pressable>
  );
};

/** Lecture du message enregistré avant envoi. */
function RecordedView({ uri, onDelete }: { uri: string; onDelete: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const player = useAudioPlayer(uri);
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
    <View style={styles.card}>
      <Pressable
        style={[styles.circleBtn, styles.playBtn]}
        onPress={togglePlay}
        accessibilityRole="button"
        accessibilityLabel={status.playing ? 'Mettre en pause' : 'Écouter le message vocal'}
      >
        <Text style={styles.playIcon}>{status.playing ? '⏸' : '▶'}</Text>
      </Pressable>
      <View style={styles.recordedInfo}>
        <Text style={styles.recordedLabel}>Message vocal enregistré</Text>
        <Text style={styles.recordedTime}>
          {formatDuration((status.currentTime || 0) * 1000)} /{' '}
          {formatDuration((status.duration || 0) * 1000)}
        </Text>
      </View>
      <Pressable
        style={styles.deleteBtn}
        onPress={onDelete}
        accessibilityRole="button"
        accessibilityLabel="Supprimer le message vocal"
      >
        <Text style={styles.deleteText}>Supprimer ×</Text>
      </Pressable>
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  startBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    borderStyle: 'dashed',
    borderRadius: radius.lg,
    paddingVertical: spacing.xxl,
    marginHorizontal: spacing.xl,
    gap: spacing.sm,
  },
  micIcon: {},
  startText: { fontSize: 14, fontWeight: '600', color: colors.textMuted },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginHorizontal: spacing.xl,
    gap: spacing.md,
    ...shadows.sm,
  },
  recordingInfo: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.danger },
  timer: { fontSize: 18, fontWeight: '800', color: colors.text },
  maxHint: { fontSize: 13, fontWeight: '600', color: colors.textFaint },
  circleBtn: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  stopBtn: { backgroundColor: colors.danger },
  stopSquare: { width: 16, height: 16, borderRadius: 3, backgroundColor: colors.white },
  playBtn: { backgroundColor: colors.primary },
  playIcon: { fontSize: 18, color: colors.white },
  recordedInfo: { flex: 1 },
  recordedLabel: { fontSize: 14, fontWeight: '700', color: colors.text },
  recordedTime: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textFaint,
    marginTop: 2,
  },
  deleteBtn: {
    backgroundColor: colors.dangerLight,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
  },
  deleteText: { color: colors.dangerDark, fontSize: 12, fontWeight: '700' },
});
