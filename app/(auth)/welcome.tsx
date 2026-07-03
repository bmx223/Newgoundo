import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, Text, View, TouchableOpacity, Animated, ScrollView, Easing } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTranslation } from '../../lib/i18n';
import { spacing, radius, shadows, useTheme, Palette, Typography } from '../../theme';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

// Apparition en fondu + léger glissement vers le haut, décalée par index pour un
// effet en cascade — s'appuie sur Animated (natif RN, aucune dépendance ajoutée).
function useEntrance(index: number) {
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(progress, {
      toValue: 1,
      duration: 420,
      delay: 90 * index,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [progress, index]);
  return {
    opacity: progress,
    transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
  };
}

const FEATURES: Array<{ icon: IconName; tint: keyof Palette; titleKey: string; descKey: string }> = [
  { icon: 'alert-decagram-outline', tint: 'danger', titleKey: 'welcome.feature.report.title', descKey: 'welcome.feature.report.desc' },
  { icon: 'map-marker-radius-outline', tint: 'info', titleKey: 'welcome.feature.track.title', descKey: 'welcome.feature.track.desc' },
  { icon: 'bell-ring-outline', tint: 'warning', titleKey: 'welcome.feature.news.title', descKey: 'welcome.feature.news.desc' },
];

const TRUST: Array<{ icon: IconName; key: string }> = [
  { icon: 'crosshairs-gps', key: 'welcome.why.geo' },
  { icon: 'lightning-bolt-outline', key: 'welcome.why.alerts' },
  { icon: 'run-fast', key: 'welcome.why.fast' },
  { icon: 'shield-lock-outline', key: 'welcome.why.secure' },
];

export default function WelcomeScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);

  const header = useEntrance(0);
  const hero = useEntrance(1);
  const features = useEntrance(2);
  const trust = useEntrance(3);
  const cta = useEntrance(4);

  // Effet de pression sur le bouton principal (micro-interaction).
  const press = useRef(new Animated.Value(1)).current;
  const onPressIn = () => Animated.spring(press, { toValue: 0.97, useNativeDriver: true, speed: 40, bounciness: 0 }).start();
  const onPressOut = () => Animated.spring(press, { toValue: 1, useNativeDriver: true, speed: 40, bounciness: 6 }).start();

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>

        {/* En-tête de marque + ligne officielle */}
        <Animated.View style={[styles.brandBlock, header]}>
          <View style={styles.logoBadge}>
            <MaterialCommunityIcons name="shield-check" size={38} color={colors.white} />
          </View>
          <Text style={styles.brandName}>GOUNDO</Text>
          <Text style={styles.subtitle}>{t('welcome.subtitle')}</Text>
          <View style={styles.officialPill}>
            <MaterialCommunityIcons name="bank-outline" size={13} color={colors.primaryDark} />
            <Text style={styles.officialText} numberOfLines={2}>{t('welcome.official')}</Text>
          </View>
        </Animated.View>

        {/* Section héro */}
        <Animated.View style={[styles.hero, hero]}>
          <View style={styles.heroBadge}>
            <MaterialCommunityIcons name="shield-alert-outline" size={15} color={colors.primaryDark} />
            <Text style={styles.heroBadgeText}>{t('welcome.hero.badge')}</Text>
          </View>
          <Text style={styles.heroText}>{t('welcome.hero.text')}</Text>
        </Animated.View>

        {/* Feature cards */}
        <Animated.View style={[styles.featuresWrap, features]}>
          {FEATURES.map((f) => (
            <View key={f.titleKey} style={styles.featureCard}>
              <View style={[styles.featureIcon, { backgroundColor: tintBg(colors, f.tint) }]}>
                <MaterialCommunityIcons name={f.icon} size={24} color={colors[f.tint]} />
              </View>
              <View style={styles.featureTextWrap}>
                <Text style={styles.featureTitle}>{t(f.titleKey)}</Text>
                <Text style={styles.featureDesc}>{t(f.descKey)}</Text>
              </View>
            </View>
          ))}
        </Animated.View>

        {/* Bloc de confiance */}
        <Animated.View style={[styles.trustCard, trust]}>
          <Text style={styles.trustTitle}>{t('welcome.why.title')}</Text>
          <View style={styles.trustGrid}>
            {TRUST.map((item) => (
              <View key={item.key} style={styles.trustItem}>
                <MaterialCommunityIcons name={item.icon} size={18} color={colors.primary} />
                <Text style={styles.trustItemText}>{t(item.key)}</Text>
              </View>
            ))}
          </View>
        </Animated.View>

        {/* Bouton principal */}
        <Animated.View style={[styles.footer, cta, { transform: [...cta.transform, { scale: press }] }]}>
          <TouchableOpacity
            style={styles.button}
            activeOpacity={0.92}
            onPressIn={onPressIn}
            onPressOut={onPressOut}
            onPress={() => router.push('/(auth)/phone-auth')}
            accessibilityRole="button"
            accessibilityLabel={t('welcome.cta')}
          >
            <Text style={styles.buttonText}>{t('welcome.cta')}</Text>
            <MaterialCommunityIcons name="arrow-right" size={20} color={colors.white} />
          </TouchableOpacity>
        </Animated.View>

      </ScrollView>
    </SafeAreaView>
  );
}

// Fond teinté discret pour l'icône d'une feature card, dérivé du token de teinte.
function tintBg(colors: Palette, tint: keyof Palette): string {
  if (tint === 'danger') return colors.dangerLight;
  if (tint === 'info') return colors.infoLight;
  if (tint === 'warning') return colors.warningLight;
  return colors.primaryLight;
}

const makeStyles = (colors: Palette, typography: Typography) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    scroll: { paddingHorizontal: spacing.xxl, paddingTop: spacing.xl, paddingBottom: spacing.xxl },

    brandBlock: { alignItems: 'center', marginBottom: spacing.xxl },
    logoBadge: {
      width: 80,
      height: 80,
      borderRadius: radius.xxl,
      backgroundColor: colors.primary,
      justifyContent: 'center',
      alignItems: 'center',
      marginBottom: spacing.lg,
      shadowColor: colors.primary,
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.22,
      shadowRadius: 16,
      elevation: 6,
    },
    brandName: { fontSize: 30, fontWeight: '900', color: colors.text, letterSpacing: 2 },
    subtitle: { fontSize: 15, color: colors.textMuted, marginTop: 4, fontWeight: '500' },
    officialPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.primaryLight,
      borderRadius: radius.pill,
      paddingVertical: 6,
      paddingHorizontal: spacing.md,
      marginTop: spacing.lg,
      maxWidth: '95%',
    },
    officialText: { flex: 1, fontSize: 11, fontWeight: '600', color: colors.primaryDark, lineHeight: 15 },

    hero: {
      backgroundColor: colors.primaryLight,
      borderRadius: radius.xxl,
      padding: spacing.xl,
      marginBottom: spacing.xxl,
    },
    heroBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      alignSelf: 'flex-start',
      backgroundColor: colors.surface,
      borderRadius: radius.pill,
      paddingVertical: 6,
      paddingHorizontal: spacing.md,
      marginBottom: spacing.md,
    },
    heroBadgeText: { fontSize: 12.5, fontWeight: '800', color: colors.primaryDark },
    heroText: { fontSize: 16, lineHeight: 24, color: colors.text, fontWeight: '500' },

    featuresWrap: { gap: spacing.md, marginBottom: spacing.xxl },
    featureCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderRadius: radius.xxl,
      padding: spacing.lg,
      borderWidth: 1,
      borderColor: colors.border,
      ...shadows.sm,
    },
    featureIcon: {
      width: 52,
      height: 52,
      borderRadius: radius.lg,
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: spacing.lg,
    },
    featureTextWrap: { flex: 1 },
    featureTitle: { fontSize: 16, fontWeight: '800', color: colors.text, marginBottom: 3 },
    featureDesc: { fontSize: 13, color: colors.textMuted, lineHeight: 18 },

    trustCard: {
      backgroundColor: colors.surface,
      borderRadius: radius.xxl,
      padding: spacing.xl,
      borderWidth: 1,
      borderColor: colors.border,
      marginBottom: spacing.xxl,
      ...shadows.sm,
    },
    trustTitle: { fontSize: 17, fontWeight: '800', color: colors.text, marginBottom: spacing.lg },
    trustGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.md },
    trustItem: { width: '50%', flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingRight: spacing.sm },
    trustItemText: { flex: 1, fontSize: 13.5, fontWeight: '600', color: colors.text },

    footer: { marginTop: spacing.xs },
    button: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      height: 58,
      backgroundColor: colors.primary,
      borderRadius: radius.pill,
      shadowColor: colors.primary,
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.28,
      shadowRadius: 16,
      elevation: 6,
    },
    buttonText: { color: colors.white, fontSize: 17, fontWeight: '800', letterSpacing: 0.3 },
  });
