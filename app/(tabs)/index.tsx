import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Image,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Animated,
  Easing,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StatusCard } from '../../components/StatusCard';
import { TrackingStatus } from '../../components/TrackingBadge';
import { fetchDenonciations, countUnreadNotifications, DenonciationRow } from '../../lib/reportService';
import { queueLength } from '../../lib/offlineQueue';
import { useAuth } from '../../hooks/useAuth';
import { useEmergency } from '../../components/EmergencyProvider';
import { spacing, radius, shadows, useTheme, Palette, Typography } from '../../theme';

interface RecentReport extends DenonciationRow {
  title: string;
  formattedDate: string;
}

const getCategoryTitle = (type: string) => {
  if (type === 'combinee') return 'Signalement multimédia';
  if (type === 'vocale') return 'Signalement vocal';
  return 'Signalement textuel';
};

const formatDate = (isoDate: string) => {
  const date = new Date(isoDate);
  const diffDays = Math.floor((Date.now() - date.getTime()) / 86400000);
  const time = date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  if (diffDays === 0) return `Aujourd'hui, ${time}`;
  if (diffDays === 1) return `Hier, ${time}`;
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long' });
};

export default function HomeScreen() {
  const router = useRouter();
  const { isDemo, user } = useAuth();
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);
  const { open: openEmergency } = useEmergency();

  const [recentReports, setRecentReports] = useState<RecentReport[]>([]);
  const [pending, setPending] = useState(0);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.06, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const userName = isDemo
    ? 'Citoyen (Démo)'
    : user?.phone
    ? `+${user.phone.replace(/^\+/, '')}`
    : user?.email
    ? user.email
    : 'Citoyen';

  const loadData = useCallback(async () => {
    try {
      const userId = isDemo ? 'demo-user-id' : user?.id;
      const data = await fetchDenonciations(userId);
      setRecentReports(
        data.slice(0, 3).map((r) => ({
          ...r,
          title: getCategoryTitle(r.type),
          formattedDate: r.created_at ? formatDate(r.created_at) : 'Date inconnue',
        }))
      );
      setPending(await queueLength());
      setUnread(await countUnreadNotifications(userId));
    } catch (err) {
      console.log('Erreur chargement accueil:', err);
      setRecentReports([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isDemo, user?.id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  const renderRecentReports = () => {
    if (loading) {
      return (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={styles.loadingText}>Chargement...</Text>
        </View>
      );
    }
    if (recentReports.length === 0) {
      return (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyEmoji}>📋</Text>
          <Text style={styles.emptyTitle}>Aucun signalement</Text>
          <Text style={styles.emptyDesc}>Vous n'avez pas encore fait de signalement.</Text>
          <TouchableOpacity style={styles.emptyButton} onPress={() => router.push('/(tabs)/signaler')}>
            <Text style={styles.emptyButtonText}>Faire un signalement →</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return recentReports.map((report) => (
      <StatusCard
        key={report.id}
        title={report.title}
        description={report.description || 'Aucune description.'}
        date={report.formattedDate}
        status={(report.status as TrackingStatus) || 'en cours'}
        onPress={() => router.push(`/denonciation/${report.id}`)}
      />
    ));
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        <View style={styles.officialBar}>
          <View style={styles.officialRow}>
            <Image
              source={require('../../assets/mali-emblem.png')}
              style={styles.officialEmblem}
              resizeMode="contain"
              accessibilityLabel="Emblème de la République du Mali"
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.officialCountry}>République du Mali</Text>
              <Text style={styles.officialMinistry} numberOfLines={2}>
                Ministère de la Sécurité et de la Protection Civile
              </Text>
            </View>
          </View>
          <View style={styles.officialBrandRow}>
            <Text style={styles.officialBrand}>GOUNDO</Text>
            <Text style={styles.officialTagline}>Sécurité citoyenne</Text>
          </View>
        </View>

        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.welcomeText}>Bonjour,</Text>
            <Text style={styles.userName} numberOfLines={1}>{userName}</Text>
          </View>
          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.bellBtn}
              onPress={() => router.push('/notifications')}
              accessibilityRole="button"
              accessibilityLabel={`Notifications${unread > 0 ? `, ${unread} non lues` : ''}`}
            >
              <MaterialCommunityIcons name="bell-outline" size={20} color={colors.text} />
              {unread > 0 && (
                <View style={styles.bellBadge}>
                  <Text style={styles.bellBadgeText}>{unread > 9 ? '9+' : unread}</Text>
                </View>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.profileBadge}
              onPress={() => router.push('/(tabs)/profil')}
              accessibilityRole="button"
              accessibilityLabel="Ouvrir mon profil"
            >
              <Image
                source={require('../../assets/mali-emblem.png')}
                style={styles.profileEmblem}
                resizeMode="contain"
                accessibilityLabel="Emblème de la République du Mali"
              />
            </TouchableOpacity>
          </View>
        </View>

        {pending > 0 && (
          <View style={styles.offlineBanner}>
            <Text style={styles.offlineText}>
              📡 {pending} signalement{pending > 1 ? 's' : ''} en attente de synchronisation
            </Text>
          </View>
        )}

        <View style={styles.sosCard}>
          <View style={styles.sosContent}>
            <View style={styles.sosLeft}>
              <View style={styles.sosTextContainer}>
                <Text style={styles.sosTitle}>Besoin d'aide immédiate ?</Text>
                <Text style={styles.sosDesc}>Contactez directement la ligne d'urgence GOUNDO.</Text>
              </View>
              <Animated.View style={{ transform: [{ scale: pulse }] }}>
                <TouchableOpacity
                  style={styles.sosButton}
                  activeOpacity={0.9}
                  onPress={openEmergency}
                  accessibilityRole="button"
                  accessibilityLabel="Ouvrir les numéros d'urgence"
                >
                  <Text style={styles.sosButtonText}>📞 APPELER SOS</Text>
                </TouchableOpacity>
              </Animated.View>
            </View>
            <View style={styles.sosRight}>
              <Image
                source={require('../../assets/sos-shield.jpg')}
                style={styles.sosImage}
                resizeMode="contain"
              />
            </View>
          </View>
        </View>

        <Text style={styles.sectionTitle}>Actions Rapides</Text>
        <View style={styles.grid}>
          <TouchableOpacity style={[styles.gridItem, { backgroundColor: colors.dangerLight }]} onPress={() => router.push('/(tabs)/signaler')}>
            <Text style={styles.gridEmoji}>🚨</Text>
            <Text style={[styles.gridLabel, { color: colors.dangerDark }]}>Signaler</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.gridItem, { backgroundColor: colors.primaryLight }]} onPress={() => router.push('/(tabs)/suivi')}>
            <Text style={styles.gridEmoji}>📍</Text>
            <Text style={[styles.gridLabel, { color: colors.primaryDark }]}>Suivi</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.gridItem, { backgroundColor: colors.warningLight }]} onPress={() => router.push('/(tabs)/actualites')}>
            <Text style={styles.gridEmoji}>💬</Text>
            <Text style={[styles.gridLabel, { color: colors.warningDark }]}>Actualités</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.gridItem, { backgroundColor: colors.infoLight }]} onPress={() => router.push('/vehicules')}>
            <Text style={styles.gridEmoji}>🏍️</Text>
            <Text style={[styles.gridLabel, { color: colors.info }]}>Mes Véhicules</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.listHeader}>
          <Text style={styles.sectionTitle}>Mes Signalements Récents</Text>
          <TouchableOpacity onPress={() => router.push('/(tabs)/suivi')}>
            <Text style={styles.seeAllLink}>Voir tout</Text>
          </TouchableOpacity>
        </View>

        {renderRecentReports()}

        <View style={styles.devise}>
          <Text style={styles.deviseText}>Un Peuple — Un But — Une Foi</Text>
          <Text style={styles.deviseSub}>République du Mali 🇲🇱</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (colors: Palette, typography: Typography) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  scrollContent: { paddingBottom: 40 },
  officialBar: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg,
    borderBottomLeftRadius: radius.xxl,
    borderBottomRightRadius: radius.xxl,
  },
  officialRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  officialEmblem: { width: 40, height: 40 },
  officialCountry: { fontSize: 11, color: 'rgba(255,255,255,0.82)', letterSpacing: 0.3 },
  officialMinistry: { fontSize: 12.5, fontWeight: '700', color: colors.white, lineHeight: 16, marginTop: 1 },
  officialBrandRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: spacing.md },
  officialBrand: { fontSize: 23, fontWeight: '900', color: colors.white, letterSpacing: 1.5 },
  officialTagline: { fontSize: 11, color: 'rgba(255,255,255,0.82)', marginBottom: 3 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    marginBottom: spacing.xl,
  },
  welcomeText: { ...typography.caption },
  userName: { ...typography.h2 },
  profileBadge: {
    width: 46,
    height: 46,
    borderRadius: 23,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  profileEmblem: { width: 42, height: 42 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  bellBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellIcon: { fontSize: 20 },
  bellBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellBadgeText: { color: colors.white, fontSize: 10, fontWeight: '800' },
  offlineBanner: {
    backgroundColor: colors.warningLight,
    marginHorizontal: spacing.xl,
    marginBottom: spacing.lg,
    padding: spacing.md,
    borderRadius: radius.md,
  },
  offlineText: { color: colors.warningDark, fontSize: 13, fontWeight: '600', textAlign: 'center' },
  sosCard: {
    backgroundColor: colors.primary,
    borderRadius: radius.xxl,
    padding: spacing.xl,
    marginHorizontal: spacing.xl,
    marginBottom: spacing.xxl,
    ...shadows.lg,
  },
  sosContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  sosLeft: {
    flex: 1,
  },
  sosRight: {
    width: 90,
    height: 90,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sosImage: {
    width: '100%',
    height: '100%',
  },
  sosTextContainer: { marginBottom: spacing.lg },
  sosTitle: { fontSize: 16, fontWeight: '800', color: colors.white, marginBottom: 4 },
  sosDesc: { fontSize: 12, color: 'rgba(255,255,255,0.85)', lineHeight: 16 },
  sosButton: {
    backgroundColor: colors.danger,
    height: 44,
    borderRadius: radius.pill,
    justifyContent: 'center',
    alignItems: 'center',
    ...shadows.md,
  },
  sosButtonText: { color: colors.white, fontWeight: '700', fontSize: 13, letterSpacing: 0.5 },
  sectionTitle: { ...typography.h3, marginHorizontal: spacing.xl, marginBottom: spacing.lg },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: spacing.xl,
    justifyContent: 'space-between',
    rowGap: spacing.md,
    marginBottom: spacing.xxl,
  },
  gridItem: {
    width: '48%',
    paddingVertical: 18,
    borderRadius: radius.xl,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.sm,
  },
  gridEmoji: { fontSize: 26, marginBottom: spacing.sm },
  gridLabel: { fontSize: 12, fontWeight: '700' },
  listHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingRight: spacing.xl, marginBottom: spacing.sm },
  seeAllLink: { fontSize: 13, fontWeight: '600', color: colors.primary },
  loadingContainer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.xxxl, gap: spacing.md },
  loadingText: { ...typography.caption },
  emptyContainer: { alignItems: 'center', paddingVertical: spacing.xxxl, paddingHorizontal: spacing.xxl },
  emptyEmoji: { fontSize: 40, marginBottom: spacing.md },
  emptyTitle: { ...typography.h3, marginBottom: 6 },
  emptyDesc: { ...typography.caption, textAlign: 'center', marginBottom: spacing.xl },
  emptyButton: { backgroundColor: colors.primary, paddingHorizontal: spacing.xl, paddingVertical: spacing.md, borderRadius: radius.xl },
  emptyButtonText: { color: colors.white, fontSize: 14, fontWeight: '700' },
  devise: { alignItems: 'center', marginTop: spacing.xxxl, paddingHorizontal: spacing.xl },
  deviseText: { fontSize: 14, fontWeight: '800', color: colors.primary, letterSpacing: 0.5, textAlign: 'center' },
  deviseSub: { ...typography.caption, marginTop: 4 },
});
