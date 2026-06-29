/**
 * Lecture d'un article officiel (mode lecture). Ouvert depuis la liste native
 * des actualités officielles. Affiche l'article du Ministère dans une WebView
 * nettoyée (typographie, images, sans le menu/pied du site).
 */
import React, { useMemo } from 'react';
import { StyleSheet, Text, View, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { OfficialNewsView } from '../components/OfficialNewsView';
import { useTheme, Palette, Typography } from '../theme';

export default function ArticleOfficielScreen() {
  const router = useRouter();
  const { url, title } = useLocalSearchParams<{ url?: string; title?: string }>();
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Retour">
          <Text style={styles.back}>‹ Retour</Text>
        </TouchableOpacity>
        <Text style={styles.title} numberOfLines={1}>{title || 'Article'}</Text>
        <View style={{ width: 60 }} />
      </View>
      <OfficialNewsView url={url} />
    </SafeAreaView>
  );
}

const makeStyles = (colors: Palette, typography: Typography) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    back: { fontSize: 16, color: colors.primary, fontWeight: '600', width: 60 },
    title: { ...typography.h3, flex: 1, textAlign: 'center' },
  });
