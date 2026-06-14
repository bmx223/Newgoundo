import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ErrorBoundaryProps } from 'expo-router';
import { Button } from './ui/Button';
import { colors, spacing, radius, typography } from '../theme';

/**
 * Écran de repli affiché en cas d'erreur de rendu (au lieu d'un écran blanc).
 * Exporté comme `ErrorBoundary` depuis le layout racine (convention expo-router).
 */
export function AppErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <SafeAreaView style={styles.container}>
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
            <Text style={styles.detailText} numberOfLines={4}>
              {error.message}
            </Text>
          </View>
        )}

        <Button label="Réessayer" onPress={() => retry()} style={{ marginTop: spacing.xxl }} />
      </ScrollView>
    </SafeAreaView>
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
});
