import React, { useState, useEffect } from 'react';
import { StyleSheet, Text, View, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { fetchActualites, ActualiteRow } from '../../lib/reportService';
import { colors } from '../../theme';

export default function ActualitesScreen() {
  const router = useRouter();
  const [news, setNews] = useState<ActualiteRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadActualites();
  }, []);

  const loadActualites = async () => {
    setLoading(true);
    try {
      const data = await fetchActualites();
      setNews(data);
    } catch (err) {
      console.log('Erreur chargement actualités:', err);
      setNews([]);
    } finally {
      setLoading(false);
    }
  };

  const renderContent = () => {
    if (loading) {
      return (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Chargement des actualités...</Text>
        </View>
      );
    }

    if (news.length === 0) {
      return (
        <View style={styles.loadingContainer}>
          <Text style={styles.loadingText}>Aucune actualité disponible pour le moment.</Text>
        </View>
      );
    }

    return news.map((item) => (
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
            <Text style={styles.excerptText} numberOfLines={3}>
              {item.contenu}
            </Text>
          </View>
          <View style={[styles.emojiContainer, { backgroundColor: item.type === 'campagne' ? '#FECACA' : '#DBEAFE' }]}> 
            <Text style={styles.emojiText}>{item.type === 'campagne' ? '📣' : '📰'}</Text>
          </View>
        </View>

        <View style={styles.cardFooter}>
          <Text style={styles.readMoreText}>Lire la suite →</Text>
        </View>
      </TouchableOpacity>
    ));
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Text style={styles.headerSubtitle}>Restez informé des alertes de sécurité de votre zone</Text>
        {renderContent()}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FAF9F6',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 30,
  },
  headerSubtitle: {
    fontSize: 14,
    color: '#6B7280',
    marginBottom: 20,
    marginHorizontal: 4,
    fontWeight: '500',
  },
  loadingContainer: {
    paddingVertical: 40,
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 12,
    color: '#6B7280',
    fontSize: 14,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.03,
    shadowRadius: 10,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#F3F4F6',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  categoryTag: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  categoryText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  dateText: {
    fontSize: 12,
    color: '#9CA3AF',
  },
  bodyRow: {
    flexDirection: 'row',
    gap: 16,
  },
  textColumn: {
    flex: 1,
  },
  titleText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1F2937',
    marginBottom: 6,
    lineHeight: 22,
  },
  excerptText: {
    fontSize: 13,
    color: '#4B5563',
    lineHeight: 18,
  },
  emojiContainer: {
    width: 60,
    height: 60,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#F3F4F6',
  },
  emojiText: {
    fontSize: 28,
  },
  cardFooter: {
    marginTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    paddingTop: 12,
    alignItems: 'flex-end',
  },
  readMoreText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
});
