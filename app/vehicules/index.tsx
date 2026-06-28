/**
 * Écran « Mes Véhicules » : liste des véhicules de l'utilisateur + ajout.
 * Accessible depuis le Profil.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, View, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import { useAuth } from '../../hooks/useAuth';
import { VehiculeForm } from '../../components/VehiculeForm';
import { fetchVehicules, vehiculeTypeEmoji, Vehicule } from '../../lib/vehiculeService';
import { spacing, radius, shadows, useTheme, Palette, Typography } from '../../theme';

export default function VehiculesScreen() {
  const router = useRouter();
  const { isDemo, user } = useAuth();
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);
  const userId = isDemo ? 'demo-user-id' : user?.id ?? '';

  const [vehicules, setVehicules] = useState<Vehicule[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    try {
      setVehicules(await fetchVehicules(userId));
    } catch {
      setVehicules([]);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const onSaved = () => {
    setAdding(false);
    setLoading(true);
    load();
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Retour">
          <Text style={styles.back}>‹ Retour</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Mes Véhicules</Text>
        <View style={{ width: 60 }} />
      </View>

      {adding ? (
        <VehiculeForm userId={userId} onSaved={onSaved} />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.intro}>
            Numérisez vos preuves de propriété pour faciliter les contrôles routiers et sécuriser votre patrimoine.
          </Text>

          <TouchableOpacity
            style={styles.immatBanner}
            activeOpacity={0.85}
            onPress={() => router.push('/immatriculation')}
            accessibilityRole="button"
            accessibilityLabel="Demander une immatriculation"
          >
            <Text style={styles.immatEmoji}>📋</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.immatTitle}>Demander une immatriculation</Text>
              <Text style={styles.immatSub}>Plaque pour moto / tricycle · 12 000 FCFA</Text>
            </View>
            <Text style={styles.immatChevron}>›</Text>
          </TouchableOpacity>

          {loading ? (
            <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xxl }} />
          ) : vehicules.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyEmoji}>🏍️</Text>
              <Text style={styles.emptyText}>Aucun véhicule enregistré.</Text>
            </View>
          ) : (
            vehicules.map((v) => (
              <TouchableOpacity
                key={v.id}
                style={styles.card}
                onPress={() => router.push(`/vehicules/${v.id}`)}
                accessibilityRole="button"
                accessibilityLabel={`${v.marque} ${v.modele}`}
              >
                <View style={{ flex: 1 }}>
                  <View style={styles.cardTitleRow}>
                    <Text style={styles.cardTitle}>
                      {vehiculeTypeEmoji(v.type_vehicule)}  {v.marque}{v.modele ? ` ${v.modele}` : ''}
                    </Text>
                    {v.vole ? <Text style={styles.voleBadge}>VOLÉ</Text> : null}
                  </View>
                  <Text style={styles.cardSub}>Châssis : {v.numero_chassis || '—'}</Text>
                  {v.numero_immatriculation ? <Text style={styles.cardSub}>Plaque : {v.numero_immatriculation}</Text> : null}
                </View>
                <Text style={styles.chevron}>›</Text>
              </TouchableOpacity>
            ))
          )}

          <TouchableOpacity style={styles.addBtn} onPress={() => setAdding(true)} accessibilityRole="button">
            <Text style={styles.addText}>+ Ajouter un véhicule</Text>
          </TouchableOpacity>
        </ScrollView>
      )}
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
      paddingHorizontal: spacing.xl,
      paddingVertical: spacing.md,
    },
    back: { fontSize: 16, color: colors.primary, fontWeight: '600', width: 60 },
    title: { ...typography.h3 },
    content: { padding: spacing.xl, paddingBottom: 40 },
    intro: { ...typography.caption, marginBottom: spacing.lg },
    immatBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      backgroundColor: colors.infoLight,
      borderWidth: 1,
      borderColor: colors.info,
      borderRadius: radius.lg,
      padding: spacing.lg,
      marginBottom: spacing.lg,
    },
    immatEmoji: { fontSize: 24 },
    immatTitle: { fontSize: 15, fontWeight: '800', color: colors.info },
    immatSub: { fontSize: 12, color: colors.info, marginTop: 2, opacity: 0.9 },
    immatChevron: { fontSize: 24, color: colors.info, fontWeight: '700' },
    empty: { alignItems: 'center', paddingVertical: spacing.xxxl },
    emptyEmoji: { fontSize: 40, marginBottom: spacing.md },
    emptyText: { ...typography.caption },
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.lg,
      padding: spacing.lg,
      marginBottom: spacing.md,
      ...shadows.sm,
    },
    cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
    cardTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
    voleBadge: {
      fontSize: 10,
      fontWeight: '900',
      color: colors.white,
      backgroundColor: colors.danger,
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: radius.pill,
      overflow: 'hidden',
      letterSpacing: 0.5,
    },
    cardSub: { ...typography.label, color: colors.textMuted, marginTop: 2 },
    chevron: { fontSize: 24, color: colors.textFaint },
    addBtn: {
      marginTop: spacing.lg,
      borderWidth: 1.5,
      borderColor: colors.primary,
      borderStyle: 'dashed',
      borderRadius: radius.lg,
      paddingVertical: spacing.lg,
      alignItems: 'center',
    },
    addText: { color: colors.primary, fontSize: 15, fontWeight: '700' },
  });
