import React, { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { shadows, useTheme } from '../theme';
import { AssistantChatSheet } from './AssistantChatSheet';

/**
 * Bouton flottant d'assistant virtuel, présent au-dessus de la barre d'onglets.
 * Ouvre un panneau guidé (suivi de dossier, actualités, aide générale, accès
 * rapide au signalement) ; la conversation libre en langage naturel n'est pas
 * encore implémentée.
 */
export function SosButton({ bottom = 78 }: { bottom?: number }) {
  const { colors } = useTheme();
  const [chatVisible, setChatVisible] = useState(false);

  return (
    <>
      <Pressable
        style={({ pressed }) => [
          styles.fab,
          { bottom, backgroundColor: colors.primary },
          pressed && styles.pressed,
        ]}
        onPress={() => setChatVisible(true)}
        accessibilityRole="button"
        accessibilityLabel="Ouvrir l'assistant virtuel GOUNDO"
        accessibilityHint="Affiche une conversation de présentation de l'assistant"
        hitSlop={8}
      >
        <MaterialCommunityIcons name="forum-outline" size={18} color={colors.white} />
        <Text style={[styles.label, { color: colors.white }]}>Assistant</Text>
      </Pressable>

      <AssistantChatSheet visible={chatVisible} onClose={() => setChatVisible(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 16,
    minWidth: 72,
    height: 64,
    borderRadius: 32,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.lg,
  },
  pressed: { opacity: 0.9, transform: [{ scale: 0.96 }] },
  label: { fontSize: 11, fontWeight: '800', letterSpacing: 0.4, marginTop: 2 },
});
