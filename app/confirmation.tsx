import React, { useState, useMemo } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { Button } from '../components/ui/Button';
import { spacing, radius, shadows, useTheme, Palette, Typography } from '../theme';

export default function ConfirmationScreen() {
  const router = useRouter();
  const { tracking, queued } = useLocalSearchParams<{ tracking: string; queued: string }>();
  const isQueued = queued === '1';
  const [copied, setCopied] = useState(false);
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);

  const copyTracking = async () => {
    if (!tracking) return;
    await Clipboard.setStringAsync(tracking);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View style={styles.content}>
        <View style={[styles.iconCircle, isQueued ? styles.iconQueued : styles.iconSuccess]}>
          <Text style={styles.iconText}>{isQueued ? '📡' : '✓'}</Text>
        </View>

        <Text style={styles.title}>
          {isQueued ? 'Signalement enregistré' : 'Signalement envoyé'}
        </Text>
        <Text style={styles.subtitle}>
          {isQueued
            ? "Vous êtes hors-ligne. Votre signalement sera transmis automatiquement dès le retour de la connexion."
            : 'Les services compétents ont été notifiés. Vous pouvez suivre son évolution à tout moment.'}
        </Text>

        <Text style={styles.trackingLabel}>Votre numéro de suivi</Text>
        <Pressable
          style={styles.trackingCard}
          onPress={copyTracking}
          accessibilityRole="button"
          accessibilityLabel={`Copier le numéro de suivi ${tracking}`}
          accessibilityHint="Appuyez pour copier dans le presse-papiers"
        >
          <Text style={styles.trackingNumber} selectable>
            {tracking ?? '—'}
          </Text>
          <Text style={styles.copyHint}>{copied ? '✓ Copié' : 'Appuyer pour copier'}</Text>
        </Pressable>
        <Text style={styles.keepHint}>
          Conservez ce numéro : il vous permet de retrouver votre signalement.
        </Text>
      </View>

      <View style={styles.actions}>
        <Button
          label="Suivre mon signalement"
          onPress={() => router.replace('/(tabs)/suivi')}
          variant="primary"
        />
        <Button
          label="Retour à l'accueil"
          onPress={() => router.replace('/(tabs)')}
          variant="ghost"
          style={{ marginTop: spacing.md }}
        />
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (colors: Palette, typography: Typography) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, justifyContent: 'space-between' },
  content: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xxl },
  iconCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xl,
    ...shadows.md,
  },
  iconSuccess: { backgroundColor: colors.secondary },
  iconQueued: { backgroundColor: colors.warning },
  iconText: { fontSize: 44, color: colors.white, fontWeight: '800' },
  title: { ...typography.h1, textAlign: 'center', marginBottom: spacing.sm },
  subtitle: { ...typography.body, color: colors.textMuted, textAlign: 'center', lineHeight: 22, marginBottom: spacing.xxxl },
  trackingLabel: { ...typography.label, textTransform: 'uppercase', marginBottom: spacing.sm },
  trackingCard: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.primary,
    borderStyle: 'dashed',
    borderRadius: radius.lg,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.xxl,
    alignItems: 'center',
    width: '100%',
    ...shadows.sm,
  },
  trackingNumber: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.primary,
    letterSpacing: 1,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  copyHint: { ...typography.caption, color: colors.primary, marginTop: spacing.sm, fontWeight: '700' },
  keepHint: { ...typography.caption, textAlign: 'center', marginTop: spacing.md },
  actions: { paddingHorizontal: spacing.xl, paddingBottom: spacing.lg },
});
