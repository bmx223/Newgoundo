import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { StyleSheet, Text, View, ScrollView, TouchableOpacity, Alert, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useAuth } from '../../hooks/useAuth';
import { useTranslation, SUPPORTED_LOCALES } from '../../lib/i18n';
import { fetchDenonciations, deleteAccount } from '../../lib/reportService';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { spacing, radius, useTheme, Palette, Typography, ThemeMode } from '../../theme';

const THEME_LABELS: Record<ThemeMode, string> = {
  auto: 'Automatique',
  light: 'Clair',
  dark: 'Sombre',
};

export default function ProfilScreen() {
  const router = useRouter();
  const { isDemo, user, signOut } = useAuth();
  const { t, locale, setLocale } = useTranslation();
  const { colors, typography, mode, setMode } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);
  const [reportCount, setReportCount] = useState<number | null>(null);

  const currentLanguage = SUPPORTED_LOCALES.find((l) => l.code === locale)?.label ?? 'Français';

  const chooseTheme = () => {
    if (Platform.OS === 'web') {
      setMode(mode === 'auto' ? 'light' : mode === 'light' ? 'dark' : 'auto');
      return;
    }
    Alert.alert('Thème', undefined, [
      { text: THEME_LABELS.auto, onPress: () => setMode('auto') },
      { text: THEME_LABELS.light, onPress: () => setMode('light') },
      { text: THEME_LABELS.dark, onPress: () => setMode('dark') },
      { text: t('common.cancel'), style: 'cancel' as const },
    ]);
  };

  const chooseLanguage = () => {
    if (Platform.OS === 'web') {
      const next = locale === 'fr' ? 'bm' : 'fr';
      setLocale(next);
      return;
    }
    Alert.alert(t('profile.chooseLanguage'), undefined, [
      ...SUPPORTED_LOCALES.map((l) => ({ text: l.label, onPress: () => setLocale(l.code) })),
      { text: t('common.cancel'), style: 'cancel' as const },
    ]);
  };

  const displayName = isDemo
    ? 'Citoyen (Démo)'
    : user?.phone
    ? `+${user.phone.replace(/^\+/, '')}`
    : user?.email
    ? user.email
    : 'Citoyen';

  const loadStats = useCallback(async () => {
    try {
      const userId = isDemo ? 'demo-user-id' : user?.id;
      const data = await fetchDenonciations(userId);
      setReportCount(data.length);
    } catch {
      setReportCount(0);
    }
  }, [isDemo, user?.id]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const handleSignOut = async () => {
    await signOut();
    router.replace('/(auth)/welcome');
  };

  const confirmSignOut = () => {
    if (Platform.OS === 'web') {
      handleSignOut();
      return;
    }
    Alert.alert('Déconnexion', 'Voulez-vous vraiment vous déconnecter ?', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Déconnexion', style: 'destructive', onPress: handleSignOut },
    ]);
  };

  const performDelete = async () => {
    try {
      await deleteAccount();
      await signOut();
      router.replace('/(auth)/welcome');
    } catch (e: any) {
      const message = e?.message || 'Impossible de supprimer le compte. Réessayez plus tard.';
      if (Platform.OS === 'web') window.alert(message);
      else Alert.alert('Échec', message);
    }
  };

  const confirmDelete = () => {
    const warning = isDemo
      ? 'Cette action effacera définitivement vos données locales (mode démo).'
      : 'Cette action est irréversible : votre compte et votre profil seront supprimés.';
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm(warning)) performDelete();
      return;
    }
    Alert.alert('Supprimer mon compte', warning, [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Supprimer', style: 'destructive', onPress: performDelete },
    ]);
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{displayName.charAt(0).toUpperCase()}</Text>
          </View>
          <Text style={styles.name}>{displayName}</Text>
          <Text style={styles.role}>{isDemo ? 'Compte de démonstration' : 'Citoyen vérifié'}</Text>
        </View>

        <View style={styles.statsRow}>
          <Card style={styles.statCard}>
            <Text style={styles.statValue}>{reportCount ?? '—'}</Text>
            <Text style={styles.statLabel}>Signalements</Text>
          </Card>
          <Card style={styles.statCard}>
            <Text style={styles.statValue}>🇲🇱</Text>
            <Text style={styles.statLabel}>Mali</Text>
          </Card>
        </View>

        <Text style={styles.sectionTitle}>{t('profile.settings')}</Text>
        <Card padded={false}>
          <Row label="📍  Suivi de mes signalements" onPress={() => router.push('/(tabs)/suivi')} />
          <Divider />
          <Row label="🏍️  Mes Véhicules" onPress={() => router.push('/vehicules')} />
          <Divider />
          <Row label={`🌍  ${t('profile.language')} : ${currentLanguage}`} onPress={chooseLanguage} />
          <Divider />
          <Row label={`🌗  Thème : ${THEME_LABELS[mode]}`} onPress={chooseTheme} />
          <Divider />
          <Row label="🔔  Notifications" onPress={() => Alert.alert('Notifications', 'Gérées dans les réglages du téléphone.')} />
          <Divider />
          <Row label="ℹ️  À propos & mentions légales" onPress={() => router.push('/legal')} />
        </Card>

        <Button
          label="Se déconnecter"
          onPress={confirmSignOut}
          variant="ghost"
          style={{ marginTop: spacing.xxl }}
        />

        <TouchableOpacity
          style={styles.deleteAccount}
          onPress={confirmDelete}
          accessibilityRole="button"
          accessibilityLabel="Supprimer mon compte"
        >
          <Text style={styles.deleteText}>Supprimer mon compte</Text>
        </TouchableOpacity>

        <Text style={styles.version}>GOUNDO v1.0.0</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const Row = ({ label, onPress }: { label: string; onPress: () => void }) => {
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);
  return (
    <TouchableOpacity style={styles.row} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowChevron}>›</Text>
    </TouchableOpacity>
  );
};

const Divider = () => {
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);
  return <View style={styles.divider} />;
};

const makeStyles = (colors: Palette, typography: Typography) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.xl, paddingBottom: 40 },
  header: { alignItems: 'center', marginVertical: spacing.xl },
  avatar: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  avatarText: { fontSize: 36, fontWeight: '800', color: colors.white },
  name: { ...typography.h2 },
  role: { ...typography.caption, marginTop: 4 },
  statsRow: { flexDirection: 'row', gap: spacing.md, marginBottom: spacing.xl },
  statCard: { flex: 1, alignItems: 'center' },
  statValue: { fontSize: 24, fontWeight: '800', color: colors.primary },
  statLabel: { ...typography.caption, marginTop: 4 },
  sectionTitle: { ...typography.label, textTransform: 'uppercase', marginBottom: spacing.sm, marginLeft: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: spacing.lg },
  rowLabel: { fontSize: 15, fontWeight: '600', color: colors.text },
  rowChevron: { fontSize: 22, color: colors.textFaint },
  divider: { height: 1, backgroundColor: colors.border, marginLeft: spacing.lg },
  deleteAccount: { alignItems: 'center', marginTop: spacing.lg, padding: spacing.md },
  deleteText: { color: colors.danger, fontSize: 14, fontWeight: '600' },
  version: { ...typography.caption, textAlign: 'center', marginTop: spacing.xxl, color: colors.textFaint },
});
