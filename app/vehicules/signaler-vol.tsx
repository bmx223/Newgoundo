/**
 * Signaler le vol d'un véhicule.
 * Ordre voulu : on recueille d'abord LES FAITS du vol, puis on demande la PIÈCE
 * D'IDENTITÉ du propriétaire (vérification), puis on envoie. Le signalement part
 * vers la Police (catégorie `vol_vehicule`) et le véhicule est marqué « volé ».
 */
import React, { useCallback, useMemo, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  Image,
  ScrollView,
  ActivityIndicator,
  Alert,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Button } from '../../components/ui/Button';
import {
  fetchVehiculeById,
  getVehiculeIdentiteUri,
  signalerVol,
  vehiculeTypeLabel,
  Vehicule,
} from '../../lib/vehiculeService';
import { spacing, radius, shadows, useTheme, Palette, Typography } from '../../theme';

function notify(title: string, message: string) {
  if (Platform.OS === 'web') alert(`${title}\n${message}`);
  else Alert.alert(title, message);
}

export default function SignalerVolScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);

  const [vehicule, setVehicule] = useState<Vehicule | null>(null);
  const [loading, setLoading] = useState(true);

  const [dateVol, setDateVol] = useState('');
  const [lieu, setLieu] = useState('');
  const [circonstances, setCirconstances] = useState('');
  const [identiteUri, setIdentiteUri] = useState<string | null>(null); // nouvelle photo
  const [existingIdentite, setExistingIdentite] = useState<string | null>(null); // déjà enregistrée
  const [submitting, setSubmitting] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        const v = await fetchVehiculeById(String(id));
        if (!active) return;
        setVehicule(v);
        setLoading(false);
        if (v) setExistingIdentite(await getVehiculeIdentiteUri(v));
      })();
      return () => {
        active = false;
      };
    }, [id])
  );

  const pickIdentite = async (fromCamera: boolean) => {
    const perm = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (perm.status !== 'granted') {
      notify('Permission requise', "L'accès à la caméra / galerie est nécessaire.");
      return;
    }
    const result = fromCamera
      ? await ImagePicker.launchCameraAsync({ quality: 0.7 })
      : await ImagePicker.launchImageLibraryAsync({ quality: 0.7 });
    if (!result.canceled && result.assets?.[0]) setIdentiteUri(result.assets[0].uri);
  };

  const submit = async () => {
    if (!vehicule) return;
    if (!circonstances.trim()) {
      notify('Décrivez les faits', 'Racontez les circonstances du vol avant de poursuivre.');
      return;
    }
    // La pièce d'identité est exigée : nouvelle photo, ou pièce déjà enregistrée localement.
    const hasIdentite = !!identiteUri || !!vehicule.photo_identite_local_uri;
    if (!hasIdentite) {
      notify('Pièce d’identité requise', "Ajoutez la pièce d'identité du propriétaire pour confirmer le signalement.");
      return;
    }
    setSubmitting(true);
    try {
      const { tracking, queued } = await signalerVol(vehicule, {
        dateVol: dateVol.trim() || null,
        lieu: lieu.trim() || null,
        circonstances: circonstances.trim(),
        identitePhotoUri: identiteUri,
      });
      notify(
        queued ? 'Signalement en attente' : 'Vol signalé',
        queued
          ? 'Il sera transmis à la Police dès le retour de la connexion.'
          : `La Police a été notifiée. N° de suivi : ${tracking}`
      );
      router.back();
    } catch (e: any) {
      notify('Échec', e?.message || "Impossible d'envoyer le signalement.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Retour">
          <Text style={styles.back}>‹ Retour</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Signaler un vol</Text>
        <View style={{ width: 60 }} />
      </View>

      {loading ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xxl }} />
      ) : !vehicule ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>Véhicule introuvable.</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.vehCard}>
            <Text style={styles.vehText}>
              {vehiculeTypeLabel(vehicule.type_vehicule)} · {vehicule.marque}
              {vehicule.modele ? ` ${vehicule.modele}` : ''}
            </Text>
            <Text style={styles.vehSub}>Châssis : {vehicule.numero_chassis || '—'} · Plaque : {vehicule.numero_immatriculation || '—'}</Text>
          </View>

          <Text style={styles.section}>1. Les faits du vol</Text>
          <Text style={styles.label}>Date du vol</Text>
          <TextInput style={styles.input} value={dateVol} onChangeText={setDateVol} placeholder="AAAA-MM-JJ" placeholderTextColor={colors.textFaint} keyboardType="numbers-and-punctuation" />
          <Text style={styles.label}>Lieu du vol</Text>
          <TextInput style={styles.input} value={lieu} onChangeText={setLieu} placeholder="Ex. marché de Médina, Bamako" placeholderTextColor={colors.textFaint} />
          <Text style={styles.label}>Circonstances *</Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            value={circonstances}
            onChangeText={setCirconstances}
            placeholder="Racontez comment le vol s'est produit…"
            placeholderTextColor={colors.textFaint}
            multiline
            textAlignVertical="top"
          />

          <Text style={styles.section}>2. Pièce d'identité du propriétaire</Text>
          <Text style={styles.hint}>Obligatoire — pour confirmer que vous êtes bien le propriétaire.</Text>
          {identiteUri || existingIdentite ? (
            <View style={styles.previewContainer}>
              <Image source={{ uri: identiteUri ?? existingIdentite! }} style={styles.preview} />
              <TouchableOpacity style={styles.replaceBtn} onPress={() => setIdentiteUri(null)}>
                <Text style={styles.replaceText}>{identiteUri ? 'Annuler' : 'Remplacer'} ×</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.photoRow}>
              <TouchableOpacity style={styles.photoBtn} onPress={() => pickIdentite(true)}>
                <Text style={styles.photoEmoji}>📷</Text>
                <Text style={styles.photoText}>Photo</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.photoBtn} onPress={() => pickIdentite(false)}>
                <Text style={styles.photoEmoji}>🖼️</Text>
                <Text style={styles.photoText}>Galerie</Text>
              </TouchableOpacity>
            </View>
          )}

          <Button
            label="Envoyer le signalement de vol"
            onPress={submit}
            variant="danger"
            loading={submitting}
            style={{ marginTop: spacing.xxl }}
          />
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
    vehCard: {
      backgroundColor: colors.dangerLight,
      borderRadius: radius.lg,
      padding: spacing.lg,
      marginBottom: spacing.lg,
    },
    vehText: { fontSize: 15, fontWeight: '800', color: colors.dangerDark },
    vehSub: { fontSize: 12, color: colors.dangerDark, marginTop: 2 },
    section: { ...typography.label, textTransform: 'uppercase', fontWeight: '800', color: colors.text, marginTop: spacing.lg, marginBottom: spacing.sm },
    label: { fontSize: 14, fontWeight: '700', color: colors.text, marginTop: spacing.md, marginBottom: 4 },
    hint: { ...typography.label, color: colors.textFaint, marginBottom: spacing.sm },
    input: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
      fontSize: 15,
      color: colors.text,
    },
    textArea: { minHeight: 110 },
    photoRow: { flexDirection: 'row', gap: spacing.md },
    photoBtn: {
      flex: 1,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.borderStrong,
      borderStyle: 'dashed',
      borderRadius: radius.lg,
      paddingVertical: spacing.xl,
      alignItems: 'center',
      justifyContent: 'center',
    },
    photoEmoji: { fontSize: 26, marginBottom: 4 },
    photoText: { fontSize: 13, fontWeight: '600', color: colors.textMuted },
    previewContainer: { position: 'relative', borderRadius: radius.lg, overflow: 'hidden' },
    preview: { width: '100%', height: 200, resizeMode: 'cover' },
    replaceBtn: {
      position: 'absolute',
      top: spacing.md,
      right: spacing.md,
      backgroundColor: 'rgba(0,0,0,0.6)',
      paddingHorizontal: spacing.md,
      paddingVertical: 6,
      borderRadius: radius.md,
    },
    replaceText: { color: colors.white, fontSize: 12, fontWeight: '600' },
  });
