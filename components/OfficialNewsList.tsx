/**
 * Liste NATIVE des actualités officielles du Ministère (cartes GOUNDO).
 * Récupère et analyse le site (lib/officialNews) puis affiche des cartes —
 * scroll normal, style de l'app, pas de rechargement. Un tap ouvre l'article
 * en mode lecture (WebView).
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View, Image, ScrollView, TouchableOpacity, ActivityIndicator, Linking } from 'react-native';
import { useRouter } from 'expo-router';
import { fetchOfficialNews, OfficialArticle, OFFICIAL_NEWS_URL } from '../lib/officialNews';
import { spacing, radius, shadows, useTheme, Palette, Typography } from '../theme';

export function OfficialNewsList() {
  const router = useRouter();
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);

  const [articles, setArticles] = useState<OfficialArticle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const data = await fetchOfficialNews();
      if (data.length === 0) throw new Error('empty');
      setArticles(data);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openArticle = (a: OfficialArticle) =>
    router.push({ pathname: '/article-officiel', params: { url: a.url, title: a.title } });

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.muted}>Chargement des actualités officielles…</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.emoji}>📰</Text>
        <Text style={styles.title}>Impossible de charger les actualités officielles.</Text>
        <Text style={styles.muted}>Vérifiez votre connexion, puis réessayez.</Text>
        <View style={styles.actions}>
          <TouchableOpacity style={styles.btnGhost} onPress={load}>
            <Text style={styles.btnGhostText}>Réessayer</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.btn} onPress={() => Linking.openURL(OFFICIAL_NEWS_URL).catch(() => {})}>
            <Text style={styles.btnText}>Ouvrir le site</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.list}>
      {articles.map((a) => (
        <TouchableOpacity key={a.id} style={styles.card} activeOpacity={0.85} onPress={() => openArticle(a)} accessibilityRole="button" accessibilityLabel={a.title}>
          {a.image ? <Image source={{ uri: a.image }} style={styles.cardImage} resizeMode="cover" /> : null}
          <View style={styles.cardBody}>
            <View style={styles.cardTop}>
              <Text style={styles.tag}>OFFICIEL</Text>
              {a.date ? <Text style={styles.date}>{a.date}</Text> : null}
            </View>
            <Text style={styles.cardTitle}>{a.title}</Text>
            {a.excerpt ? <Text style={styles.excerpt} numberOfLines={3}>{a.excerpt}</Text> : null}
            <Text style={styles.readMore}>Lire l'article →</Text>
          </View>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}

const makeStyles = (colors: Palette, typography: Typography) =>
  StyleSheet.create({
    list: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 30 },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
    emoji: { fontSize: 40, marginBottom: spacing.md },
    title: { ...typography.h3, textAlign: 'center' },
    muted: { ...typography.caption, textAlign: 'center', marginTop: 8 },
    actions: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.xl },
    btn: { backgroundColor: colors.primary, paddingHorizontal: spacing.xl, paddingVertical: spacing.md, borderRadius: radius.pill },
    btnText: { color: colors.white, fontWeight: '700', fontSize: 14 },
    btnGhost: { borderWidth: 1.5, borderColor: colors.primary, paddingHorizontal: spacing.xl, paddingVertical: spacing.md, borderRadius: radius.pill },
    btnGhostText: { color: colors.primary, fontWeight: '700', fontSize: 14 },
    card: {
      backgroundColor: colors.surface,
      borderRadius: 18,
      marginBottom: 16,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: 'hidden',
      ...shadows.sm,
    },
    cardImage: { width: '100%', height: 180, backgroundColor: colors.background },
    cardBody: { padding: 16 },
    cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
    tag: { fontSize: 10, fontWeight: '800', letterSpacing: 0.8, color: colors.primary, backgroundColor: colors.primaryLight, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, overflow: 'hidden' },
    date: { fontSize: 12, color: colors.textFaint },
    cardTitle: { fontSize: 16, fontWeight: '800', color: colors.text, lineHeight: 22 },
    excerpt: { fontSize: 13, color: colors.textMuted, lineHeight: 19, marginTop: 6 },
    readMore: { fontSize: 12, fontWeight: '700', color: colors.primary, marginTop: 12 },
  });
