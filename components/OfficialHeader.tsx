/**
 * En-tête officiel réutilisable (identité Ministère).
 * Bandeau vert institutionnel : emblème + « République du Mali » + titre de
 * l'écran + ligne du Ministère. `onBack` ajoute une flèche de retour.
 * À poser en haut de chaque écran, sous le SafeAreaView (edges top).
 */
import React from 'react';
import { StyleSheet, Text, View, Image, TouchableOpacity } from 'react-native';
import { spacing, radius, useTheme, Palette } from '../theme';

export function OfficialHeader({
  title,
  subtitle = 'Ministère de la Sécurité et de la Protection Civile',
  onBack,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
}) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  return (
    <View style={styles.bar}>
      <View style={styles.row}>
        {onBack ? (
          <TouchableOpacity onPress={onBack} accessibilityRole="button" accessibilityLabel="Retour" style={styles.back}>
            <Text style={styles.backIcon}>‹</Text>
          </TouchableOpacity>
        ) : null}
        <Image
          source={require('../assets/mali-emblem.png')}
          style={styles.emblem}
          resizeMode="contain"
          accessibilityLabel="Emblème de la République du Mali"
        />
        <View style={{ flex: 1 }}>
          <Text style={styles.country}>République du Mali</Text>
          <Text style={styles.title} numberOfLines={1}>{title}</Text>
        </View>
      </View>
      <Text style={styles.subtitle} numberOfLines={1}>{subtitle}</Text>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    bar: {
      backgroundColor: colors.primary,
      paddingHorizontal: spacing.xl,
      paddingTop: spacing.lg,
      paddingBottom: spacing.lg,
      borderBottomLeftRadius: radius.xxl,
      borderBottomRightRadius: radius.xxl,
    },
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    back: { paddingRight: 2 },
    backIcon: { color: colors.white, fontSize: 28, fontWeight: '700', marginTop: -2 },
    emblem: { width: 36, height: 36 },
    country: { fontSize: 11, color: 'rgba(255,255,255,0.82)', letterSpacing: 0.3 },
    title: { fontSize: 18, fontWeight: '800', color: colors.white, marginTop: 1 },
    subtitle: { fontSize: 11.5, color: 'rgba(255,255,255,0.82)', marginTop: 6 },
  });
