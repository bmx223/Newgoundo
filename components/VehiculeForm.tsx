/**
 * Formulaire d'enregistrement / édition d'un véhicule (moto, tricycle…).
 * Deux photos via expo-image-picker : preuve de propriété (facture / certificat
 * de cession) et, facultative, pièce d'identité du propriétaire.
 * Aligné sur les conventions GOUNDO : makeStyles(colors, typography), Button.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  Image,
  ScrollView,
  Alert,
  Platform,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as MediaLibrary from 'expo-media-library';
import { captureRef } from 'react-native-view-shot';
import { Button } from './ui/Button';
import {
  saveVehicule,
  updateVehicule,
  getVehiculePhotoUri,
  getVehiculeIdentiteUri,
  VEHICULE_TYPES,
  Vehicule,
} from '../lib/vehiculeService';
import { spacing, radius, useTheme, Palette, Typography } from '../theme';
import QRCode from 'react-native-qrcode-svg';
import { getVehiculeQrDisplayValue } from '../lib/vehiculeQr';

function notify(title: string, message: string) {
  if (Platform.OS === 'web') alert(`${title}\n${message}`);
  else Alert.alert(title, message);
}

export function VehiculeForm({
  userId,
  vehicule,
  onSaved,
}: {
  userId: string;
  /** Si fourni, le formulaire passe en mode édition. */
  vehicule?: Vehicule;
  onSaved: (v: Vehicule) => void;
}) {
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);
  const isEdit = !!vehicule;

  const [type, setType] = useState<string>(vehicule?.type_vehicule ?? 'moto');
  const [marque, setMarque] = useState(vehicule?.marque ?? '');
  const [modele, setModele] = useState(vehicule?.modele ?? '');
  const [chassis, setChassis] = useState(vehicule?.numero_chassis ?? '');
  const [immatriculation, setImmatriculation] = useState(vehicule?.numero_immatriculation ?? '');
  const [proprietaire, setProprietaire] = useState(vehicule?.numero_proprietaire ?? '');

  // Photos : nouvelle (choisie) + existante (mode édition).
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [existingPhoto, setExistingPhoto] = useState<string | null>(null);
  const [identiteUri, setIdentiteUri] = useState<string | null>(null);
  const [existingIdentite, setExistingIdentite] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [savingQr, setSavingQr] = useState(false);
  const qrRef = useRef<View | null>(null);

  // En édition : résout les photos existantes pour les afficher (sans re-téléverser).
  useEffect(() => {
    let active = true;
    if (vehicule) {
      getVehiculePhotoUri(vehicule).then((uri) => active && setExistingPhoto(uri));
      getVehiculeIdentiteUri(vehicule).then((uri) => active && setExistingIdentite(uri));
    }
    return () => {
      active = false;
    };
  }, [vehicule]);

  const pick = async (fromCamera: boolean, setter: (uri: string) => void) => {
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
    if (!result.canceled && result.assets?.[0]) setter(result.assets[0].uri);
  };

  const saveQrToGallery = async () => {
    if (!qrRef.current) {
      notify('QR introuvable', 'Impossible de préparer l’image du QR pour l’export.');
      return;
    }

    const permission = await MediaLibrary.requestPermissionsAsync();
    if (!permission.granted) {
      notify('Permission requise', 'Autorisez l’accès à la galerie pour enregistrer le QR.');
      return;
    }

    try {
      setSavingQr(true);
      const uri = await captureRef(qrRef.current, {
        format: 'png',
        quality: 1,
        result: 'tmpfile',
      });
      await MediaLibrary.saveToLibraryAsync(uri);
      notify('QR enregistré', 'Le QR a été enregistré dans votre galerie pour impression.');
    } catch (e: any) {
      notify('Échec', e?.message || 'Impossible d’enregistrer le QR.');
    } finally {
      setSavingQr(false);
    }
  };

  const submit = async () => {
    if (!marque.trim()) {
      notify('Champs requis', 'La marque est requise (ex. Jakarta, Téliman, Sanili…).');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        userId,
        typeVehicule: type,
        marque: marque.trim(),
        modele: modele.trim() || null,
        numeroChassis: chassis.trim() || null,
        numeroImmatriculation: immatriculation.trim() || null,
        numeroProprietaire: proprietaire.trim() || null,
        photoUri,
        photoIdentiteUri: identiteUri,
      };
      const saved = isEdit ? await updateVehicule(vehicule!.id, payload) : await saveVehicule(payload);
      onSaved(saved);
    } catch (e: any) {
      notify('Échec', e?.message || "Impossible d'enregistrer le véhicule.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Field label="Type de véhicule">
        <View style={styles.typeRow}>
          {VEHICULE_TYPES.map((tp) => {
            const selected = type === tp.id;
            return (
              <TouchableOpacity
                key={tp.id}
                style={[styles.typeChip, selected && { backgroundColor: colors.primary, borderColor: colors.primary }]}
                onPress={() => setType(tp.id)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={tp.label}
              >
                <Text style={styles.typeEmoji}>{tp.emoji}</Text>
                <Text style={[styles.typeText, selected && { color: colors.white }]}>{tp.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </Field>

      <Field label="Marque *" hint="Ex. Jakarta, Téliman, Sanili, Katakatani…">
        <TextInput style={styles.input} value={marque} onChangeText={setMarque} placeholder="Jakarta" placeholderTextColor={colors.textFaint} />
      </Field>
      <Field label="Modèle (facultatif)">
        <TextInput style={styles.input} value={modele} onChangeText={setModele} placeholder="Ex. TVS, Boxer…" placeholderTextColor={colors.textFaint} />
      </Field>
      <Field label="Numéro de châssis / cadre" hint="Recommandé pour les contrôles — gravé sur le cadre">
        <TextInput
          style={styles.input}
          value={chassis}
          onChangeText={setChassis}
          autoCapitalize="characters"
          placeholder="Numéro gravé sur le cadre"
          placeholderTextColor={colors.textFaint}
        />
      </Field>
      <Field label="Immatriculation (plaque)" hint="Pour anticiper la future obligation">
        <TextInput
          style={styles.input}
          value={immatriculation}
          onChangeText={setImmatriculation}
          autoCapitalize="characters"
          placeholder="Ex. BA-1234-MD"
          placeholderTextColor={colors.textFaint}
        />
      </Field>
      <Field label="Numéro du propriétaire" hint="Téléphone à joindre lors d'un contrôle">
        <TextInput
          style={styles.input}
          value={proprietaire}
          onChangeText={setProprietaire}
          keyboardType="phone-pad"
          placeholder="Ex. +223 70 00 00 00"
          placeholderTextColor={colors.textFaint}
        />
      </Field>

      <PhotoField
        label="Preuve (facture / certificat de cession)"
        newUri={photoUri}
        existingUri={existingPhoto}
        onPick={(fromCamera) => pick(fromCamera, setPhotoUri)}
        onClear={() => (photoUri ? setPhotoUri(null) : setExistingPhoto(null))}
      />
      <PhotoField
        label="Pièce d'identité du propriétaire"
        hint="Facultatif"
        newUri={identiteUri}
        existingUri={existingIdentite}
        onPick={(fromCamera) => pick(fromCamera, setIdentiteUri)}
        onClear={() => (identiteUri ? setIdentiteUri(null) : setExistingIdentite(null))}
      />

      <View style={styles.qrSection}>
        <Text style={styles.qrTitle}>QR sécurisé</Text>
        <Text style={styles.qrHint}>Un QR unique sera généré après enregistrement pour protéger l’identité du propriétaire.</Text>
        <View ref={qrRef} collapsable={false} style={styles.qrPreviewBox}>
          <QRCode value={vehicule?.qr_payload ?? 'goundo:vehicule:v1:demo'} size={180} backgroundColor="white" color={colors.primary} />
        </View>
        {vehicule?.qr_payload ? <Text style={styles.qrValue}>{getVehiculeQrDisplayValue(vehicule.qr_payload)}</Text> : null}
        <TouchableOpacity style={styles.qrSaveBtn} onPress={saveQrToGallery} disabled={savingQr} accessibilityRole="button">
          <Text style={styles.qrSaveText}>{savingQr ? 'Enregistrement…' : 'Enregistrer le QR pour l’imprimer'}</Text>
        </TouchableOpacity>
      </View>

      <Button
        label={isEdit ? 'Enregistrer les modifications' : 'Enregistrer le véhicule'}
        onPress={submit}
        loading={saving}
        style={{ marginTop: spacing.xl }}
      />
    </ScrollView>
  );
}

const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => {
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      {children}
    </View>
  );
};

const PhotoField = ({
  label,
  hint,
  newUri,
  existingUri,
  onPick,
  onClear,
}: {
  label: string;
  hint?: string;
  newUri: string | null;
  existingUri: string | null;
  onPick: (fromCamera: boolean) => void;
  onClear: () => void;
}) => {
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);
  const shown = newUri ?? existingUri;
  return (
    <Field label={label} hint={hint}>
      {shown ? (
        <View style={styles.previewContainer}>
          <Image source={{ uri: shown }} style={styles.preview} />
          <TouchableOpacity style={styles.deleteBtn} onPress={onClear}>
            <Text style={styles.deleteText}>{newUri ? 'Annuler' : 'Remplacer'} ×</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.photoRow}>
          <TouchableOpacity style={styles.photoBtn} onPress={() => onPick(true)}>
            <Text style={styles.photoEmoji}>📷</Text>
            <Text style={styles.photoText}>Photo</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.photoBtn} onPress={() => onPick(false)}>
            <Text style={styles.photoEmoji}>🖼️</Text>
            <Text style={styles.photoText}>Galerie</Text>
          </TouchableOpacity>
        </View>
      )}
    </Field>
  );
};

const makeStyles = (colors: Palette, typography: Typography) =>
  StyleSheet.create({
    content: { padding: spacing.xl, paddingBottom: 40 },
    field: { marginBottom: spacing.lg },
    label: { fontSize: 14, fontWeight: '700', color: colors.text, marginBottom: 4 },
    hint: { ...typography.label, color: colors.textFaint, marginBottom: 6 },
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
    typeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    typeChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      minHeight: 44,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    typeEmoji: { fontSize: 16 },
    typeText: { fontSize: 13, fontWeight: '700', color: colors.textMuted },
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
    qrSection: { marginTop: spacing.xl, padding: spacing.lg, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border },
    qrTitle: { fontSize: 15, fontWeight: '800', color: colors.text, marginBottom: 4 },
    qrHint: { ...typography.label, color: colors.textFaint, marginBottom: spacing.md },
    qrPreviewBox: { alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.md, backgroundColor: colors.white, borderRadius: radius.md },
    qrValue: { marginTop: spacing.sm, fontSize: 12, color: colors.textMuted, textAlign: 'center' },
    qrSaveBtn: { marginTop: spacing.md, backgroundColor: colors.primary, borderRadius: radius.pill, paddingVertical: spacing.md, alignItems: 'center' },
    qrSaveText: { color: colors.white, fontSize: 14, fontWeight: '700' },
    previewContainer: { position: 'relative', borderRadius: radius.lg, overflow: 'hidden' },
    preview: { width: '100%', height: 200, resizeMode: 'cover' },
    deleteBtn: {
      position: 'absolute',
      top: spacing.md,
      right: spacing.md,
      backgroundColor: 'rgba(0,0,0,0.6)',
      paddingHorizontal: spacing.md,
      paddingVertical: 6,
      borderRadius: radius.md,
    },
    deleteText: { color: colors.white, fontSize: 12, fontWeight: '600' },
  });
