import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Image,
  ActivityIndicator,
  Alert,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import * as Location from 'expo-location';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { submitReport } from '../../lib/reportService';
import { upsertProfile, checkDemoMode } from '../../lib/reportService';
import { supabase } from '../../lib/supabase';
import { notifyLocal } from '../../lib/notifications';
import { validateDescription, sanitizeText, DESCRIPTION_MAX } from '../../lib/validation';
import { GraviteLevel } from '../../lib/database.types';
import { Button } from '../../components/ui/Button';
import { OfficialHeader } from '../../components/OfficialHeader';
import { VoiceRecorder } from '../../components/VoiceRecorder';
import { CATEGORIES as categories, GRAVITES as gravites } from '../../lib/categories';
import { spacing, radius, shadows, useTheme, Palette, Typography } from '../../theme';

function notify(title: string, message: string) {
  if (Platform.OS === 'web') alert(`${title}\n${message}`);
  else Alert.alert(title, message);
}

export default function SignalerScreen() {
  const router = useRouter();
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);
  const [selectedCategory, setSelectedCategory] = useState('fire');
  const [gravite, setGravite] = useState<GraviteLevel>('moyenne');
  const [description, setDescription] = useState('');
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [audioUri, setAudioUri] = useState<string | null>(null);
  const [location, setLocation] = useState<Location.LocationObject | null>(null);
  const [locationAddress, setLocationAddress] = useState('');
  const [loadingLocation, setLoadingLocation] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const fetchLocation = useCallback(async () => {
    setLoadingLocation(true);
    try {
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setLocation(loc);
      // Le géocodage inverse couvre mal le Mali : on tente, mais on n'écrase
      // jamais un repère saisi, et l'échec ne perd pas les coordonnées GPS.
      try {
        const geocode = await Location.reverseGeocodeAsync({
          latitude: loc.coords.latitude,
          longitude: loc.coords.longitude,
        });
        if (geocode?.length > 0) {
          const a = geocode[0];
          const parts = [a.name || a.street, a.city, a.region].filter(Boolean);
          const text = parts.join(', ');
          if (text) setLocationAddress(text);
        }
      } catch {
        // géocodage indisponible — on garde les coordonnées + le repère manuel
      }
    } catch {
      // position GPS indisponible
    } finally {
      setLoadingLocation(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        // pas de GPS : l'utilisateur pourra quand même saisir un repère manuel
        return;
      }
      fetchLocation();
    })();
  }, [fetchLocation]);

  const compressImage = async (uri: string): Promise<string> => {
    try {
      const manipulate = (ImageManipulator as unknown as {
        manipulateAsync: (
          uri: string,
          actions: unknown[],
          options?: unknown
        ) => Promise<{ uri: string }>;
      }).manipulateAsync;
      const result = await manipulate(uri, [{ resize: { width: 1080 } }], { compress: 0.6 });
      return result.uri;
    } catch {
      return uri;
    }
  };

  const handleTakePhoto = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      notify('Permission requise', "L'accès à l'appareil photo est nécessaire.");
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ allowsEditing: true, aspect: [4, 3], quality: 1 });
    if (!result.canceled && result.assets?.[0]) {
      setImageUri(await compressImage(result.assets[0].uri));
    }
  };

  const handlePickFromGallery = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({ allowsEditing: true, aspect: [4, 3], quality: 1 });
    if (!result.canceled && result.assets?.[0]) {
      setImageUri(await compressImage(result.assets[0].uri));
    }
  };

  const handleSubmit = async () => {
    const cleanDescription = sanitizeText(description);
    const error = validateDescription(cleanDescription);
    if (error) {
      notify('Champs requis', error);
      return;
    }

    setSubmitting(true);
    try {
      const isDemo = await checkDemoMode();
      let userId: string | null = 'demo-user-id';

      if (!isDemo) {
        const { data } = await supabase.auth.getSession();
        userId = data.session?.user?.id ?? null;
        if (!userId) {
          notify('Connexion requise', 'Vous devez être connecté pour envoyer un signalement.');
          setSubmitting(false);
          return;
        }
        await upsertProfile({ id: userId, phone_number: data.session?.user?.phone || '' });
      }

      const trackingNumber = `DN-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;
      const result = await submitReport({
        userId,
        trackingNumber,
        categorie: selectedCategory,
        gravite,
        description: cleanDescription,
        imageUri,
        audioUri,
        latitude: location?.coords.latitude ?? null,
        longitude: location?.coords.longitude ?? null,
        repereLocal: locationAddress || 'Adresse inconnue',
      });

      if (result.queued) {
        notifyLocal('Signalement en attente', 'Il sera envoyé dès le retour de la connexion.');
      } else {
        notifyLocal('Signalement envoyé', 'Les secours ont été notifiés.');
      }

      setDescription('');
      setImageUri(null);
      setAudioUri(null);
      router.replace({
        pathname: '/confirmation',
        params: { tracking: trackingNumber, queued: result.queued ? '1' : '0' },
      });
    } catch (err: any) {
      notify('Échec du signalement', err?.message || "Impossible d'envoyer le signalement.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <OfficialHeader title="Signaler" />
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <View style={styles.cardSection}>
          <Text style={styles.sectionTitle}>Type d'Incident</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryScroll}>
          {categories.map((cat) => {
            const isSelected = selectedCategory === cat.id;
            return (
              <TouchableOpacity
                key={cat.id}
                style={[styles.categoryItem, isSelected && { backgroundColor: cat.color, borderColor: cat.color }]}
                activeOpacity={0.8}
                onPress={() => setSelectedCategory(cat.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`Catégorie ${cat.label}`}
              >
                <MaterialCommunityIcons
                  name={isSelected ? cat.icon : cat.iconOutline}
                  size={18}
                  color={isSelected ? colors.white : cat.color}
                  style={styles.categoryIcon}
                />
                <Text style={[styles.categoryLabel, isSelected && { color: colors.white }]}>{cat.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
        </View>

        <View style={styles.cardSection}>
          <Text style={styles.sectionTitle}>Niveau de Gravité</Text>
          <View style={styles.graviteRow}>
          {gravites.map((g) => {
            const isSelected = gravite === g.id;
            return (
              <TouchableOpacity
                key={g.id}
                style={[styles.graviteChip, isSelected && { backgroundColor: g.color, borderColor: g.color }]}
                onPress={() => setGravite(g.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`Gravité ${g.label}`}
              >
                <MaterialCommunityIcons
                  name={isSelected ? g.icon : g.iconOutline}
                  size={16}
                  color={isSelected ? colors.white : g.color}
                  style={styles.graviteIcon}
                />
                <Text style={[styles.graviteText, isSelected && { color: colors.white }]}>{g.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        </View>

        <View style={styles.cardSection}>
          <Text style={styles.sectionTitle}>Description des Faits</Text>
          <TextInput
          style={styles.textArea}
          placeholder="Décrivez précisément ce qu'il se passe..."
          placeholderTextColor={colors.textFaint}
          multiline
          numberOfLines={4}
          value={description}
          onChangeText={setDescription}
          maxLength={DESCRIPTION_MAX}
          textAlignVertical="top"
          accessibilityLabel="Description de l'incident"
        />
        <Text style={styles.charCount}>{description.length}/{DESCRIPTION_MAX}</Text>
        </View>

        <View style={styles.cardSection}>
          <Text style={styles.sectionTitle}>Photo du Sinistre</Text>
        {imageUri ? (
          <View style={styles.previewContainer}>
            <Image source={{ uri: imageUri }} style={styles.previewImage} accessibilityLabel="Aperçu de la photo" />
            <TouchableOpacity style={styles.deleteImageButton} onPress={() => setImageUri(null)}>
              <Text style={styles.deleteImageText}>Supprimer ×</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.photoRow}>
            <TouchableOpacity style={styles.cameraButton} activeOpacity={0.7} onPress={handleTakePhoto}>
              <MaterialCommunityIcons name="camera-outline" size={28} color={colors.primary} style={styles.cameraIcon} />
              <Text style={styles.cameraText}>Photo</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.cameraButton} activeOpacity={0.7} onPress={handlePickFromGallery}>
              <MaterialCommunityIcons name="image-multiple-outline" size={28} color={colors.primary} style={styles.cameraIcon} />
              <Text style={styles.cameraText}>Galerie</Text>
            </TouchableOpacity>
          </View>
        )}
        </View>

        <View style={styles.cardSection}>
          <Text style={styles.sectionTitle}>Message Vocal</Text>
        <VoiceRecorder
          value={audioUri}
          onChange={setAudioUri}
          onError={(message) => notify('Microphone', message)}
        />
        </View>

        <View style={styles.cardSection}>
          <Text style={styles.sectionTitle}>Localisation</Text>
        <View style={styles.locationCard}>
          <View style={styles.locationHeader}>
            <View style={styles.locationLabelRow}>
              <MaterialCommunityIcons name="map-marker-outline" size={14} color={colors.textFaint} />
              <Text style={styles.locationLabel}>Position GPS</Text>
            </View>
            <TouchableOpacity onPress={fetchLocation} disabled={loadingLocation}>
              {loadingLocation ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Text style={styles.refreshLocationText}>Actualiser</Text>
              )}
            </TouchableOpacity>
          </View>
          <Text style={styles.coordinates}>
            {location
              ? `Lat ${location.coords.latitude.toFixed(5)}, Lon ${location.coords.longitude.toFixed(5)}`
              : loadingLocation
              ? 'Localisation en cours…'
              : 'Position non disponible'}
          </Text>
          <TextInput
            style={styles.repereInput}
            placeholder="Point de repère (ex. près du marché de Médina, derrière la mosquée…)"
            placeholderTextColor={colors.textFaint}
            value={locationAddress}
            onChangeText={setLocationAddress}
            multiline
            accessibilityLabel="Point de repère"
          />
        </View>
        </View>

        <Button
          label="ENVOYER LE SIGNALEMENT"
          onPress={handleSubmit}
          variant="danger"
          loading={submitting}
          style={{ marginHorizontal: spacing.xl, marginTop: spacing.xxxl }}
          accessibilityHint="Envoie votre signalement aux services d'urgence"
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (colors: Palette, typography: Typography) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  scrollContent: { paddingBottom: 40 },
  cardSection: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.xl,
    padding: spacing.lg,
    marginHorizontal: spacing.xl,
    marginBottom: spacing.xl,
    ...shadows.sm,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.text,
    marginBottom: spacing.md,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  categoryScroll: { paddingHorizontal: 0, gap: spacing.md, paddingBottom: 4 },
  categoryItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    minHeight: 48,
    borderRadius: radius.xl,
    ...shadows.sm,
  },
  categoryIcon: { marginRight: 6 },
  categoryLabel: { fontSize: 14, fontWeight: '600', color: colors.text },
  graviteRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingHorizontal: spacing.xl },
  graviteChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  graviteIcon: { marginRight: 5 },
  graviteText: { fontSize: 13, fontWeight: '700', color: colors.textMuted },
  textArea: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginHorizontal: spacing.xl,
    fontSize: 15,
    color: colors.text,
    height: 120,
  },
  charCount: { ...typography.label, marginHorizontal: spacing.xl, marginTop: 4, textAlign: 'right' },
  photoRow: { flexDirection: 'row', gap: spacing.md, marginHorizontal: spacing.xl },
  cameraButton: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    borderStyle: 'dashed',
    borderRadius: radius.lg,
    paddingVertical: spacing.xxl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraIcon: { marginBottom: 6 },
  cameraText: { fontSize: 14, fontWeight: '600', color: colors.textMuted },
  previewContainer: { marginHorizontal: spacing.xl, position: 'relative', borderRadius: radius.lg, overflow: 'hidden' },
  previewImage: { width: '100%', height: 200, resizeMode: 'cover' },
  deleteImageButton: {
    position: 'absolute',
    top: spacing.md,
    right: spacing.md,
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.md,
  },
  deleteImageText: { color: colors.white, fontSize: 12, fontWeight: '600' },
  locationCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginHorizontal: spacing.xl,
    ...shadows.sm,
  },
  locationHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  locationLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  locationLabel: { fontSize: 12, fontWeight: '700', color: colors.textFaint, textTransform: 'uppercase' },
  repereInput: {
    marginTop: spacing.md,
    minHeight: 56,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: 14,
    color: colors.text,
    textAlignVertical: 'top',
  },
  coordinates: {
    fontSize: 11,
    color: colors.textFaint,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    marginTop: 4,
  },
  refreshLocationButton: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
  },
  refreshLocationText: { color: colors.primary, fontSize: 12, fontWeight: '700' },
});
