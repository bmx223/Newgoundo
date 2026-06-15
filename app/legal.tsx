import React, { useMemo } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import Constants from 'expo-constants';
import { useEmergency } from '../components/EmergencyProvider';
import { spacing, radius, shadows, useTheme, Palette, Typography } from '../theme';

const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL || '';
const TERMS_URL = process.env.EXPO_PUBLIC_TERMS_URL || '';
const SUPPORT_EMAIL = process.env.EXPO_PUBLIC_SUPPORT_EMAIL || 'support@goundo.ml';

const version = Constants.expoConfig?.version ?? '1.0.0';

function notify(message: string) {
  if (Platform.OS === 'web') window.alert(message);
}

function openUrl(url: string) {
  if (!url) {
    notify('Lien bientôt disponible.');
    return;
  }
  Linking.openURL(url).catch(() => notify("Impossible d'ouvrir le lien."));
}

const DATA_ITEMS = [
  { emoji: '📍', label: 'Localisation', desc: 'pour situer précisément les incidents que vous signalez.' },
  { emoji: '📷', label: 'Photos & audio', desc: 'les médias que vous joignez volontairement à un signalement.' },
  { emoji: '📞', label: 'Numéro de téléphone', desc: 'pour créer votre compte et vous authentifier.' },
];

export default function LegalScreen() {
  const router = useRouter();
  const { colors, typography } = useTheme();
  const { open: openEmergency } = useEmergency();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);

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
        <Text style={styles.headerTitle}>À propos & mentions légales</Text>
        <View style={styles.backBtn} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.brandRow}>
          <View style={styles.logo}>
            <Text style={styles.logoText}>G</Text>
          </View>
          <View>
            <Text style={styles.brand}>GOUNDO</Text>
            <Text style={styles.version}>Version {version}</Text>
          </View>
        </View>

        {/* Avertissement d'urgence */}
        <View style={styles.warningCard}>
          <Text style={styles.warningTitle}>⚠️ Important</Text>
          <Text style={styles.warningText}>
            GOUNDO ne remplace pas les services d'urgence officiels. En cas de danger
            immédiat, appelez directement le numéro d'urgence.
          </Text>
          <Pressable
            style={styles.warningBtn}
            onPress={openEmergency}
            accessibilityRole="button"
            accessibilityLabel="Ouvrir les numéros d'urgence"
          >
            <Text style={styles.warningBtnText}>📞 Numéros d'urgence</Text>
          </Pressable>
        </View>

        {/* Données collectées */}
        <Text style={styles.sectionTitle}>Données collectées</Text>
        <View style={styles.card}>
          {DATA_ITEMS.map((item, i) => (
            <View key={item.label} style={[styles.dataRow, i > 0 && styles.dataRowBorder]}>
              <Text style={styles.dataEmoji}>{item.emoji}</Text>
              <Text style={styles.dataText}>
                <Text style={styles.dataLabel}>{item.label} </Text>
                {item.desc}
              </Text>
            </View>
          ))}
        </View>

        {/* Liens légaux */}
        <Text style={styles.sectionTitle}>Documents</Text>
        <View style={styles.card}>
          <LinkRow label="🔒  Politique de confidentialité" onPress={() => openUrl(PRIVACY_URL)} />
          <View style={styles.divider} />
          <LinkRow label="📄  Conditions d'utilisation" onPress={() => openUrl(TERMS_URL)} />
          <View style={styles.divider} />
          <LinkRow label="✉️  Contacter le support" onPress={() => openUrl(`mailto:${SUPPORT_EMAIL}`)} />
        </View>

        <Text style={styles.footer}>© {new Date().getFullYear()} GOUNDO — Mali</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function LinkRow({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);
  return (
    <Pressable style={styles.linkRow} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      <Text style={styles.linkLabel}>{label}</Text>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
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
  content: { padding: spacing.xl, paddingBottom: 40 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.xl },
  logo: {
    width: 56,
    height: 56,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoText: { fontSize: 28, fontWeight: '800', color: colors.white },
  brand: { ...typography.h2, letterSpacing: 1 },
  version: { ...typography.caption },
  warningCard: {
    backgroundColor: colors.dangerLight,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginBottom: spacing.xl,
  },
  warningTitle: { fontSize: 14, fontWeight: '800', color: colors.dangerDark, marginBottom: 6 },
  warningText: { fontSize: 13, color: colors.dangerDark, lineHeight: 19, marginBottom: spacing.md },
  warningBtn: {
    backgroundColor: colors.danger,
    borderRadius: radius.pill,
    paddingVertical: spacing.sm,
    alignItems: 'center',
  },
  warningBtnText: { color: colors.white, fontWeight: '700', fontSize: 14 },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.text,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: spacing.md,
  },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    marginBottom: spacing.xl,
    ...shadows.sm,
  },
  dataRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, padding: spacing.lg },
  dataRowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  dataEmoji: { fontSize: 20 },
  dataText: { flex: 1, fontSize: 13, color: colors.textMuted, lineHeight: 19 },
  dataLabel: { fontWeight: '700', color: colors.text },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.lg,
    minHeight: 48,
  },
  linkLabel: { fontSize: 15, fontWeight: '600', color: colors.text },
  chevron: { fontSize: 22, color: colors.textFaint },
  divider: { height: 1, backgroundColor: colors.border, marginLeft: spacing.lg },
  footer: { ...typography.caption, textAlign: 'center', marginTop: spacing.lg },
});
