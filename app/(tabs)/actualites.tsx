import React, { useState, useEffect, useMemo } from 'react';
import { StyleSheet, Text, View, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { fetchActualites, ActualiteRow } from '../../lib/reportService';
import { OfficialNewsList } from '../../components/OfficialNewsList';
import { useTheme, Palette } from '../../theme';

/**
 * Navigation par catégories façon Google Play Store : une barre d'onglets
 * horizontale en haut, et le contenu change selon l'onglet sélectionné.
 * - « Officielles » : actualités du Ministère (WebView, mode lecture).
 * - Les autres : actualités internes (Supabase) filtrées par `type`.
 */
const TABS: { id: string; label: string }[] = [
  { id: 'toutes', label: 'Toutes' },
  { id: 'officielles', label: 'Officielles' },
  { id: 'alerte', label: 'Alertes' },
  { id: 'campagne', label: 'Campagnes' },
  { id: 'annonce', label: 'Annonces' },
];

export default function ActualitesScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [news, setNews] = useState<ActualiteRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('officielles');
  // Monte la WebView officielle dès l’ouverture si l’onglet officiel est actif,
  // puis la garde montée pour éviter le rechargement quand on change d'onglet.
  const [visitedOfficielles, setVisitedOfficielles] = useState(true);

  const selectTab = (id: string) => {
    if (id === 'officielles') setVisitedOfficielles(true);
    setActiveTab(id);
  };

  useEffect(() => {
    loadActualites();
  }, []);

  const loadActualites = async () => {
    setLoading(true);
    try {
      setNews(await fetchActualites());
    } catch (err) {
      console.log('Erreur chargement actualités:', err);
      setNews([]);
    } finally {
      setLoading(false);
    }
  };

  const filtered = activeTab === 'toutes' ? news : news.filter((n) => n.type === activeTab);

  const renderCard = (item: ActualiteRow) => (
    <TouchableOpacity
      key={item.id}
      style={styles.card}
      activeOpacity={0.85}
      onPress={() => router.push(`/actualite/${item.id}`)}
      accessibilityRole="button"
      accessibilityLabel={`Lire : ${item.titre}`}
    >
      <View style={styles.cardHeader}>
        <View style={[styles.categoryTag, { backgroundColor: item.type === 'campagne' ? '#D8B4FE15' : '#BFDBFE15' }]}>
          <Text style={[styles.categoryText, { color: item.type === 'campagne' ? '#8B5CF6' : '#3B82F6' }]}>
            {item.type.toUpperCase()}
          </Text>
        </View>
        <Text style={styles.dateText}>
          {item.date_event ? new Date(item.date_event).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' }) : 'Date inconnue'}
        </Text>
      </View>

      <View style={styles.bodyRow}>
        <View style={styles.textColumn}>
          <Text style={styles.titleText}>{item.titre}</Text>
          <Text style={styles.excerptText} numberOfLines={3}>{item.contenu}</Text>
        </View>
        <View style={[styles.emojiContainer, { backgroundColor: item.type === 'campagne' ? '#FECACA' : '#DBEAFE' }]}>
          <Text style={styles.emojiText}>{item.type === 'campagne' ? '📣' : '📰'}</Text>
        </View>
      </View>

      <View style={styles.cardFooter}>
        <Text style={styles.readMoreText}>Lire la suite →</Text>
      </View>
    </TouchableOpacity>
  );

  const renderList = () => {
    if (loading) {
      return (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Chargement des actualités...</Text>
        </View>
      );
    }
    if (filtered.length === 0) {
      return (
        <View style={styles.loadingContainer}>
          <Text style={styles.loadingText}>Aucune actualité dans cette catégorie pour le moment.</Text>
        </View>
      );
    }
    return <ScrollView contentContainerStyle={styles.scrollContent}>{filtered.map(renderCard)}</ScrollView>;
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Barre d'onglets horizontale (scrollable) */}
      <View style={styles.tabsWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsContent}
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <TouchableOpacity
                key={tab.id}
                style={[styles.tab, active && styles.tabActive]}
                onPress={() => selectTab(tab.id)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={tab.label}
              >
                <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{tab.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Contenu : WebView pour « Officielles » (gardée montée), sinon liste filtrée */}
      <View style={styles.content}>
        {visitedOfficielles && (
          <View style={[styles.fill, activeTab === 'officielles' ? null : styles.hidden]}>
            <OfficialNewsList />
          </View>
        )}
        {activeTab !== 'officielles' && <View style={styles.fill}>{renderList()}</View>}
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    tabsWrap: { borderBottomWidth: 1, borderBottomColor: colors.border },
    tabsContent: { paddingHorizontal: 12, paddingVertical: 10, gap: 8 },
    tab: {
      paddingHorizontal: 16,
      paddingVertical: 8,
      borderRadius: 20,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    tabActive: { backgroundColor: colors.primary, borderColor: colors.primary },
    tabLabel: { fontSize: 13, fontWeight: '700', color: colors.textMuted },
    tabLabelActive: { color: colors.white },
    content: { flex: 1 },
    fill: { flex: 1 },
    hidden: { display: 'none' },
    scrollContent: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 30 },
    loadingContainer: { paddingVertical: 40, alignItems: 'center', paddingHorizontal: 24 },
    loadingText: { marginTop: 12, color: colors.textMuted, fontSize: 14, textAlign: 'center' },
    card: {
      backgroundColor: colors.surface,
      borderRadius: 20,
      padding: 16,
      marginBottom: 16,
      shadowColor: colors.black,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.03,
      shadowRadius: 10,
      elevation: 2,
      borderWidth: 1,
      borderColor: colors.border,
    },
    cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
    categoryTag: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
    categoryText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
    dateText: { fontSize: 12, color: colors.textFaint },
    bodyRow: { flexDirection: 'row', gap: 16 },
    textColumn: { flex: 1 },
    titleText: { fontSize: 16, fontWeight: '700', color: colors.text, marginBottom: 6, lineHeight: 22 },
    excerptText: { fontSize: 13, color: colors.textMuted, lineHeight: 18 },
    emojiContainer: {
      width: 60,
      height: 60,
      borderRadius: 16,
      justifyContent: 'center',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: colors.border,
    },
    emojiText: { fontSize: 28 },
    cardFooter: { marginTop: 16, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12, alignItems: 'flex-end' },
    readMoreText: { fontSize: 12, fontWeight: '700', color: colors.primary },
  });
