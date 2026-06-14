import React from 'react';
import { Linking, Pressable, StyleSheet, Text } from 'react-native';
import { colors, shadows } from '../theme';

const URGENCE_TEL = process.env.EXPO_PUBLIC_URGENCE_TEL || '+22380000000';

/**
 * Bouton d'appel d'urgence flottant, présent au-dessus de la barre d'onglets
 * sur tous les écrans : en situation d'urgence, l'accès ne doit jamais se chercher.
 */
export function SosButton({ bottom = 78 }: { bottom?: number }) {
  return (
    <Pressable
      style={({ pressed }) => [styles.fab, { bottom }, pressed && styles.pressed]}
      onPress={() => Linking.openURL(`tel:${URGENCE_TEL}`)}
      accessibilityRole="button"
      accessibilityLabel="Appeler le numéro d'urgence SOS"
      accessibilityHint="Lance un appel téléphonique vers la ligne d'urgence"
      hitSlop={8}
    >
      <Text style={styles.icon}>📞</Text>
      <Text style={styles.label}>SOS</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 16,
    minWidth: 64,
    height: 64,
    borderRadius: 32,
    paddingHorizontal: 14,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.lg,
  },
  pressed: { opacity: 0.9, transform: [{ scale: 0.96 }] },
  icon: { fontSize: 20 },
  label: { color: colors.white, fontSize: 12, fontWeight: '800', letterSpacing: 0.5, marginTop: 1 },
});
