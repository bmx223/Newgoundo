import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ErrorBoundaryProps } from 'expo-router';
import { colors, spacing, radius, typography } from '../theme';

/**
 * Écran de repli affiché en cas d'erreur de rendu (au lieu d'un écran blanc).
 * Exporté comme `ErrorBoundary` depuis le layout racine (convention expo-router).
 *
 * IMPORTANT : ce composant doit rester AUTONOME — pas de `useTheme()` ni de
 * composants qui en dépendent — car l'error boundary peut s'afficher hors du
 * ThemeProvider. Toute dépendance au thème ferait crasher l'écran d'erreur
 * lui-même (écran blanc). On utilise donc la palette claire statique.
 */
export function AppErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.iconCircle}>
          <Text style={styles.icon}>⚠️</Text>
        </View>
        <Text style={styles.title}>Une erreur est survenue</Text>
        <Text style={styles.subtitle}>
          L'application a rencontré un problème inattendu. Vous pouvez réessayer ;
          vos signalements enregistrés sont conservés.
        </Text>

        {!!error?.message && (
          <View style={styles.detailBox}>
            <Text style={styles.detailText} numberOfLines={12}>
              {error.message}
            </Text>
          </View>
        )}

        <Pressable
          style={({ pressed }) => [styles.retryBtn, pressed && { opacity: 0.85 }]}
          onPress={() => retry()}
          accessibilityRole="button"
          accessibilityLabel="Réessayer"
        >
          <Text style={styles.retryText}>Réessayer</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xxl },
  iconCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: colors.dangerLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xl,
  },
  icon: { fontSize: 40 },
  title: { ...typography.h1, textAlign: 'center', marginBottom: spacing.sm },
  subtitle: {
    ...typography.body,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 22,
  },
  detailBox: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.xl,
    width: '100%',
  },
  detailText: { fontSize: 12, color: colors.textFaint, fontFamily: 'monospace' },
  retryBtn: {
    marginTop: spacing.xxl,
    backgroundColor: colors.primary,
    height: 52,
    paddingHorizontal: spacing.xxl,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryText: { color: colors.white, fontSize: 16, fontWeight: '700' },
});
