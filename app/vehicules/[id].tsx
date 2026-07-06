/**
 * Carte de contrôle d'un véhicule : affiche le VIN et la plaque EN GRAND pour
 * un contrôle routier, lisible même HORS-LIGNE (données + photo servies depuis
 * le cache local). Permet aussi de supprimer le véhicule.
 */
import React, { useCallback, useMemo, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  Alert,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import {
  fetchVehiculeById,
  deleteVehicule,
  getVehiculePhotoUri,
  getVehiculeIdentiteUri,
  vehiculeTypeEmoji,
  vehiculeTypeLabel,
  Vehicule,
} from '../../lib/vehiculeService';
import { VehiculeForm } from '../../components/VehiculeForm';
import { spacing, radius, shadows, useTheme, Palette, Typography } from '../../theme';
import QRCode from 'react-native-qrcode-svg';
import { getVehiculeQrDisplayValue } from '../../lib/vehiculeQr';

export default function VehiculeDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);

  const [vehicule, setVehicule] = useState<Vehicule | null>(null);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [identiteUri, setIdentiteUri] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);

  const reload = useCallback(async () => {
    const v = await fetchVehiculeById(String(id));
    setVehicule(v);
    setLoading(false);
    if (v) {
      setPhotoUri(await getVehiculePhotoUri(v));
      setIdentiteUri(await getVehiculeIdentiteUri(v));
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        const v = await fetchVehiculeById(String(id));
        if (!active) return;
        setVehicule(v);
        setLoading(false);
        if (v) {
          setPhotoUri(await getVehiculePhotoUri(v));
          setIdentiteUri(await getVehiculeIdentiteUri(v));
        }
      })();
      return () => {
        active = false;
      };
    }, [id])
  );

  const performDelete = async () => {
    await deleteVehicule(String(id));
    router.back();
  };

  const confirmDelete = () => {
    const msg = 'Supprimer définitivement ce véhicule ?';
    if (Platform.OS === 'web') {
      if (typeof globalThis.window !== 'undefined' && globalThis.window.confirm(msg)) performDelete();
      return;
    }
    Alert.alert('Supprimer', msg, [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Supprimer', style: 'destructive', onPress: performDelete },
    ]);
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Retour">
          <Text style={styles.back}>‹ Retour</Text>
        </TouchableOpacity>
        <Text style={styles.title}>{editing ? 'Modifier' : 'Contrôle'}</Text>
        <View style={{ width: 60 }} />
      </View>

      {loading ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xxl }} />
      ) : !vehicule ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>Véhicule introuvable.</Text>
        </View>
      ) : editing ? (
        <VehiculeForm
          userId={vehicule.user_id ?? ''}
          vehicule={vehicule}
          onSaved={async () => {
            setEditing(false);
            await reload();
          }}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {/* Carte de contrôle : VIN + plaque mis en avant */}
          <View style={styles.controlCard}>
            <Text style={styles.vehType}>{vehiculeTypeEmoji(vehicule.type_vehicule)}  {vehiculeTypeLabel(vehicule.type_vehicule)}</Text>
            <Text style={styles.vehName}>{vehicule.marque}{vehicule.modele ? ` ${vehicule.modele}` : ''}</Text>

            <Text style={styles.bigLabel}>NUMÉRO DE CHÂSSIS / CADRE</Text>
            <Text style={styles.bigValue} selectable>{vehicule.numero_chassis || '—'}</Text>

            <Text style={[styles.bigLabel, { marginTop: spacing.lg }]}>IMMATRICULATION</Text>
            <Text style={styles.plate} selectable>{vehicule.numero_immatriculation || '—'}</Text>
          </View>

          {vehicule.numero_proprietaire ? (
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Propriétaire</Text>
              <Text style={styles.infoValue} selectable>{vehicule.numero_proprietaire}</Text>
            </View>
          ) : null}

          <View style={styles.qrCard}>
            <Text style={styles.qrTitle}>QR de contrôle</Text>
            <Text style={styles.qrHint}>Ce QR est opaque pour un citoyen lambda ; seul un agent disposant de l’application dédiée peut le lire.</Text>
            <View style={styles.qrBox}>
              <QRCode value={vehicule.qr_payload ?? 'goundo:vehicule:v1:demo'} size={180} backgroundColor="white" color={colors.primary} />
            </View>
            <Text style={styles.qrValue}>{getVehiculeQrDisplayValue(vehicule.qr_payload ?? '')}</Text>
          </View>

          <Text style={styles.proofLabel}>Preuve de propriété</Text>
          {photoUri ? (
            <Image source={{ uri: photoUri }} style={styles.proof} accessibilityLabel="Preuve de propriété" />
          ) : (
            <View style={styles.noProof}>
              <Text style={styles.noProofText}>Aucune preuve enregistrée</Text>
            </View>
          )}

          {identiteUri ? (
            <>
              <Text style={styles.proofLabel}>Pièce d'identité du propriétaire</Text>
              <Image source={{ uri: identiteUri }} style={styles.proof} accessibilityLabel="Pièce d'identité du propriétaire" />
            </>
          ) : null}

          {vehicule.vole ? (
            <View style={styles.stolenBanner}>
              <Text style={styles.stolenTitle}>🚨 VÉHICULE DÉCLARÉ VOLÉ</Text>
              <Text style={styles.stolenSub}>
                Signalé à la Police{vehicule.vol_tracking ? ` · N° ${vehicule.vol_tracking}` : ''}
                {vehicule.date_vol ? ` · ${vehicule.date_vol}` : ''}
              </Text>
            </View>
          ) : (
            <TouchableOpacity style={styles.stolenBtn} onPress={() => router.push(`/vehicules/signaler-vol?id=${vehicule.id}`)} accessibilityRole="button">
              <Text style={styles.stolenBtnText}>🚨 Signaler le vol de ce véhicule</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity style={styles.editBtn} onPress={() => setEditing(true)} accessibilityRole="button">
            <Text style={styles.editText}>✎ Modifier</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.deleteBtn} onPress={confirmDelete} accessibilityRole="button">
            <Text style={styles.deleteText}>Supprimer ce véhicule</Text>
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
    empty: { alignItems: 'center', paddingVertical: spacing.xxxl },
    emptyText: { ...typography.caption },
    controlCard: {
      backgroundColor: colors.primary,
      borderRadius: radius.xxl,
      padding: spacing.xxl,
      ...shadows.lg,
    },
    vehType: { fontSize: 13, fontWeight: '700', color: 'rgba(255,255,255,0.85)', marginBottom: 2 },
    vehName: { fontSize: 18, fontWeight: '800', color: colors.white, marginBottom: spacing.lg },
    bigLabel: { fontSize: 11, fontWeight: '700', color: 'rgba(255,255,255,0.8)', letterSpacing: 1 },
    bigValue: {
      fontSize: 22,
      fontWeight: '800',
      color: colors.white,
      letterSpacing: 1,
      marginTop: 4,
      fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    },
    plate: {
      fontSize: 30,
      fontWeight: '900',
      color: colors.white,
      letterSpacing: 2,
      marginTop: 4,
    },
    infoRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.lg,
      padding: spacing.lg,
      marginTop: spacing.lg,
    },
    infoLabel: { fontSize: 14, fontWeight: '600', color: colors.textMuted },
    infoValue: { fontSize: 14, fontWeight: '700', color: colors.text },
    qrCard: { marginBottom: spacing.lg, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
    qrTitle: { fontSize: 15, fontWeight: '800', color: colors.text, marginBottom: 4 },
    qrHint: { ...typography.label, color: colors.textFaint, marginBottom: spacing.md },
    qrBox: { alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.md },
    qrValue: { marginTop: spacing.sm, fontSize: 12, color: colors.textMuted, textAlign: 'center' },
    proofLabel: { ...typography.label, textTransform: 'uppercase', marginTop: spacing.xl, marginBottom: spacing.sm },
    proof: { width: '100%', height: 240, borderRadius: radius.lg, resizeMode: 'cover' },
    noProof: {
      height: 120,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      borderStyle: 'dashed',
      alignItems: 'center',
      justifyContent: 'center',
    },
    noProofText: { ...typography.caption },
    stolenBtn: {
      marginTop: spacing.xxl,
      backgroundColor: colors.danger,
      borderRadius: radius.pill,
      paddingVertical: spacing.lg,
      alignItems: 'center',
      ...shadows.sm,
    },
    stolenBtnText: { color: colors.white, fontSize: 15, fontWeight: '800' },
    stolenBanner: {
      marginTop: spacing.xxl,
      backgroundColor: colors.dangerLight,
      borderWidth: 1,
      borderColor: colors.danger,
      borderRadius: radius.lg,
      padding: spacing.lg,
      alignItems: 'center',
    },
    stolenTitle: { color: colors.dangerDark, fontSize: 15, fontWeight: '800' },
    stolenSub: { color: colors.dangerDark, fontSize: 12, marginTop: 4, textAlign: 'center' },
    editBtn: {
      marginTop: spacing.lg,
      borderWidth: 1.5,
      borderColor: colors.primary,
      borderRadius: radius.pill,
      paddingVertical: spacing.md,
      alignItems: 'center',
    },
    editText: { color: colors.primary, fontSize: 15, fontWeight: '700' },
    deleteBtn: { alignItems: 'center', marginTop: spacing.lg, padding: spacing.md },
    deleteText: { color: colors.danger, fontSize: 14, fontWeight: '600' },
  });
