import React, { useState, useMemo } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { Button } from '../components/ui/Button';
import { spacing, radius, shadows, useTheme, Palette, Typography } from '../theme';

// Étapes du processus d'immatriculation affichées après dépôt
const IMMAT_STEPS = [
  {
    num: '1',
    title: 'Payer les frais',
    desc: 'Régler 12 000 FCFA via le bouton « Payer » dans votre demande.',
    done: false,
  },
  {
    num: '2',
    title: 'Instruction du dossier',
    desc: 'Nos agents vérifient vos pièces et vous notifient sous 3 jours ouvrables.',
    done: false,
  },
  {
    num: '3',
    title: 'Retrait de la plaque',
    desc: "Récupérez votre plaque d'immatriculation au guichet désigné.",
    done: false,
  },
];

export default function ConfirmationScreen() {
  const router = useRouter();
  const { tracking, queued, type, rejected, motif } = useLocalSearchParams<{
    tracking: string; queued: string; type?: string; rejected?: string; motif?: string;
  }>();
  const isQueued = queued === '1';
  const isImmat = type === 'immat';
  const isRejected = isImmat && rejected === '1';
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
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Cercle de succès ── */}
        <View style={styles.heroSection}>
          <View style={[styles.iconCircle, isRejected ? styles.iconRejected : isQueued ? styles.iconQueued : isImmat ? styles.iconImmat : styles.iconSuccess]}>
            <Text style={styles.iconText}>{isRejected ? '✕' : isQueued ? '📡' : isImmat ? '📋' : '✓'}</Text>
          </View>

          <Text style={styles.title}>
            {isRejected ? 'Demande rejetée' : isImmat ? 'Demande enregistrée !' : isQueued ? 'Signalement enregistré' : 'Signalement envoyé !'}
          </Text>
          <Text style={styles.subtitle}>
            {isRejected
              ? (motif || "Votre demande a été rejetée après vérification des documents.")
              : isImmat
              ? "Votre dossier d'immatriculation a bien été reçu par nos services."
              : isQueued
              ? 'Vous êtes hors-ligne. Votre signalement sera transmis automatiquement dès le retour de la connexion.'
              : 'Les services compétents ont été notifiés. Vous pouvez suivre son évolution à tout moment.'}
          </Text>
        </View>

        {/* ── Carte numéro de suivi ── */}
        <Text style={styles.trackingLabel}>Numéro de suivi</Text>
        <Pressable
          style={({ pressed }) => [styles.trackingCard, pressed && styles.trackingCardPressed]}
          onPress={copyTracking}
          accessibilityRole="button"
          accessibilityLabel={`Copier le numéro de suivi ${tracking}`}
          accessibilityHint="Appuyez pour copier dans le presse-papiers"
        >
          <Text style={styles.trackingNumber} selectable>
            {tracking ?? '—'}
          </Text>
          <View style={[styles.copyBadge, copied && styles.copyBadgeDone]}>
            <Text style={styles.copyBadgeText}>{copied ? '✓ Copié !' : 'Copier'}</Text>
          </View>
        </Pressable>
        <Text style={styles.keepHint}>
          Conservez ce numéro pour retrouver votre dossier à tout moment.
        </Text>

        {/* ── Section Prochaines étapes (immatriculation acceptée uniquement) ── */}
        {isImmat && !isRejected && (
          <View style={styles.stepsSection}>
            <Text style={styles.stepsTitle}>Prochaines étapes</Text>
            {IMMAT_STEPS.map((step, idx) => (
              <View key={step.num} style={styles.stepRow}>
                <View style={[styles.stepNumWrap, idx === 0 && styles.stepNumActive]}>
                  <Text style={[styles.stepNum, idx === 0 && styles.stepNumTextActive]}>{step.num}</Text>
                </View>
                <View style={styles.stepBody}>
                  <Text style={[styles.stepStepTitle, idx === 0 && styles.stepStepTitleActive]}>{step.title}</Text>
                  <Text style={styles.stepDesc}>{step.desc}</Text>
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      {/* ── Boutons d'action ── */}
      <View style={styles.actions}>
        <Button
          label={isImmat ? 'Accéder à ma demande' : 'Suivre mon signalement'}
          onPress={() => router.replace(isImmat ? '/immatriculation' : '/(tabs)/suivi')}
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
  container: { flex: 1, backgroundColor: colors.background },
  scroll: { paddingHorizontal: spacing.xl, paddingTop: spacing.xxxl, paddingBottom: spacing.xxl },

  // Hero
  heroSection: { alignItems: 'center', marginBottom: spacing.xxxl },
  iconCircle: {
    width: 100,
    height: 100,
    borderRadius: 50,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xl,
    ...shadows.lg,
  },
  iconSuccess: { backgroundColor: colors.secondary },
  iconQueued: { backgroundColor: colors.warning },
  iconImmat: { backgroundColor: colors.primary },
  iconRejected: { backgroundColor: colors.danger },
  iconText: { fontSize: 46, color: colors.white, fontWeight: '800' },
  title: { ...typography.h1, textAlign: 'center', marginBottom: spacing.sm },
  subtitle: { ...typography.body, color: colors.textMuted, textAlign: 'center', lineHeight: 22, maxWidth: 300 },

  // Numéro de suivi
  trackingLabel: {
    ...typography.label,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: spacing.sm,
  },
  trackingCard: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.primary,
    borderStyle: 'dashed',
    borderRadius: radius.xl,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.xl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    ...shadows.sm,
  },
  trackingCardPressed: { opacity: 0.8 },
  trackingNumber: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.primary,
    letterSpacing: 1.5,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    flexShrink: 1,
  },
  copyBadge: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    marginLeft: spacing.md,
  },
  copyBadgeDone: { backgroundColor: colors.secondary },
  copyBadgeText: { fontSize: 12, fontWeight: '700', color: colors.primary },
  keepHint: { ...typography.caption, textAlign: 'center', marginTop: spacing.md, marginBottom: spacing.xxl },

  // Prochaines étapes
  stepsSection: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xl,
    padding: spacing.xl,
    ...shadows.sm,
  },
  stepsTitle: { ...typography.h3, marginBottom: spacing.xl },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: spacing.lg,
    gap: spacing.md,
  },
  stepNumWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.background,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    marginTop: 2,
  },
  stepNumActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  stepNum: { fontSize: 13, fontWeight: '800', color: colors.textMuted },
  stepNumTextActive: { color: colors.white },
  stepBody: { flex: 1 },
  stepStepTitle: { fontSize: 14, fontWeight: '700', color: colors.textMuted, marginBottom: 3 },
  stepStepTitleActive: { color: colors.primary },
  stepDesc: { ...typography.caption, lineHeight: 18 },

  // Boutons
  actions: { paddingHorizontal: spacing.xl, paddingBottom: spacing.lg },
});
