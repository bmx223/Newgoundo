/**
 * Formulaire d'enregistrement d'un véhicule (preuve de propriété).
 * Photo de la facture / certificat de cession via expo-image-picker.
 * Aligné sur les conventions GOUNDO : makeStyles(colors, typography), Button.
 */
import React, { useEffect, useMemo, useState } from 'react';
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
import { Button } from './ui/Button';
import {
  saveVehicule,
  updateVehicule,
  getVehiculePhotoUri,
  VEHICULE_TYPES,
  Vehicule,
} from '../lib/vehiculeService';
import { scheduleVignetteReminder, cancelVignetteReminders } from '../lib/vehicleReminders';
import { spacing, radius, useTheme, Palette, Typography } from '../theme';

function notify(title: string, message: string) {
  if (Platform.OS === 'web') alert(`${title}\n${message}`);
  else Alert.alert(title, message);
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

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
  const [vignette, setVignette] = useState(vehicule?.date_expiration_vignette ?? '');
  const [photoUri, setPhotoUri] = useState<string | null>(null); // nouvelle photo choisie
  const [existingPhoto, setExistingPhoto] = useState<string | null>(null); // preuve déjà enregistrée
  const [saving, setSaving] = useState(false);

  // En édition : résout la photo existante pour l'afficher (sans la re-téléverser).
  useEffect(() => {
    let active = true;
    if (vehicule) {
      getVehiculePhotoUri(vehicule).then((uri) => {
        if (active) setExistingPhoto(uri);
      });
    }
    return () => {
      active = false;
    };
  }, [vehicule]);

  const pickPhoto = async (fromCamera: boolean) => {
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
    if (!result.canceled && result.assets?.[0]) setPhotoUri(result.assets[0].uri);
  };

  const validate = (): string | null => {
    if (!marque.trim()) return 'La marque est requise (ex. Jakarta, Téliman, Sanili…).';
    if (vignette.trim() && !DATE_RE.test(vignette.trim()))
      return "La date d'expiration doit être au format AAAA-MM-JJ.";
    return null;
  };

  const submit = async () => {
    const err = validate();
    if (err) {
      notify('Champs requis', err);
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
        dateExpirationVignette: vignette.trim() || null,
        photoUri,
      };
      const saved = isEdit ? await updateVehicule(vehicule!.id, payload) : await saveVehicule(payload);
      // (Re)planifie ou annule le rappel de vignette selon la date.
      if (saved.date_expiration_vignette) {
        const label = `${saved.marque}${saved.modele ? ' ' + saved.modele : ''}`;
        await scheduleVignetteReminder(saved.id, label, saved.date_expiration_vignette);
      } else if (isEdit) {
        await cancelVignetteReminders(saved.id);
      }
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
      <Field label="Expiration de la vignette" hint="Format AAAA-MM-JJ — un rappel vous alertera">
        <TextInput
          style={styles.input}
          value={vignette}
          onChangeText={setVignette}
          placeholder="2026-12-31"
          placeholderTextColor={colors.textFaint}
          keyboardType="numbers-and-punctuation"
        />
      </Field>

      <Field label="Preuve (facture / certificat de cession)">
        {photoUri || existingPhoto ? (
          <View style={styles.previewContainer}>
            <Image source={{ uri: photoUri ?? existingPhoto! }} style={styles.preview} />
            <TouchableOpacity
              style={styles.deleteBtn}
              onPress={() => (photoUri ? setPhotoUri(null) : setExistingPhoto(null))}
            >
              <Text style={styles.deleteText}>{photoUri ? 'Annuler' : 'Remplacer'} ×</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.photoRow}>
            <TouchableOpacity style={styles.photoBtn} onPress={() => pickPhoto(true)}>
              <Text style={styles.photoEmoji}>📷</Text>
              <Text style={styles.photoText}>Photo</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.photoBtn} onPress={() => pickPhoto(false)}>
              <Text style={styles.photoEmoji}>🖼️</Text>
              <Text style={styles.photoText}>Galerie</Text>
            </TouchableOpacity>
          </View>
        )}
      </Field>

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
