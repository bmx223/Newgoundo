/**
 * Service « Mon Véhicule » : enregistrement et consultation des véhicules de
 * l'utilisateur (preuves de propriété pour les contrôles routiers).
 *
 * Aligné sur reportService.ts : prise en charge du mode démo (stockage local),
 * upload de la photo dans un bucket PRIVÉ (lecture par URL signée), et cache
 * local pour une consultation HORS-LIGNE (le VIN et la plaque restent visibles
 * sans réseau, photo persistée via expo-file-system).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase, isSupabaseConfigured } from './supabase';
import { checkDemoMode } from './reportService';
import { persistQueuedMedia, removeQueuedMedia } from './mediaStore';

/** Types de véhicules, centrés sur la réalité malienne (moto/tricycle d'abord). */
export const VEHICULE_TYPES = [
  { id: 'moto', label: 'Moto', emoji: '🏍️' },       // ex. « Jakarta »
  { id: 'tricycle', label: 'Tricycle', emoji: '🛺' }, // ex. Katakatani, Sanili, Téliman
  { id: 'voiture', label: 'Voiture', emoji: '🚗' },
  { id: 'autre', label: 'Autre', emoji: '🚙' },
] as const;

export type VehiculeTypeId = (typeof VEHICULE_TYPES)[number]['id'];

export function vehiculeTypeEmoji(id?: string | null): string {
  return VEHICULE_TYPES.find((t) => t.id === id)?.emoji ?? '🚗';
}
export function vehiculeTypeLabel(id?: string | null): string {
  return VEHICULE_TYPES.find((t) => t.id === id)?.label ?? 'Véhicule';
}

export interface Vehicule {
  id: string;
  user_id: string | null;
  type_vehicule: string;
  marque: string;
  modele: string | null;
  numero_chassis: string | null;
  numero_immatriculation: string | null;
  numero_proprietaire: string | null;
  date_expiration_vignette: string | null; // 'YYYY-MM-DD'
  photo_url: string | null; // chemin de stockage (bucket privé) — ou URI local en démo
  created_at: string;
  /** URI local persistant de la photo, pour l'affichage hors-ligne. */
  photo_local_uri?: string | null;
}

export interface VehiculeInput {
  userId: string;
  typeVehicule?: string;
  marque: string;
  modele?: string | null;
  numeroChassis?: string | null;
  numeroImmatriculation?: string | null;
  numeroProprietaire?: string | null;
  dateExpirationVignette?: string | null;
  photoUri?: string | null; // URI local (caméra/galerie) avant upload
}

const VEHICULES_CACHE_KEY = '@vehicules';
const VEHICULES_BUCKET = 'vehicules';
const SIGNED_URL_TTL = 60 * 60; // 1 h

// -----------------------------------------------------------------------------
// Cache local (source lue par l'UI, rafraîchie depuis le serveur quand en ligne)
// -----------------------------------------------------------------------------
async function readCache(): Promise<Vehicule[]> {
  try {
    const raw = await AsyncStorage.getItem(VEHICULES_CACHE_KEY);
    return raw ? (JSON.parse(raw) as Vehicule[]) : [];
  } catch {
    return [];
  }
}

async function writeCache(list: Vehicule[]): Promise<void> {
  try {
    await AsyncStorage.setItem(VEHICULES_CACHE_KEY, JSON.stringify(list));
  } catch {
    // silencieux
  }
}

// -----------------------------------------------------------------------------
// Médias : lecture fiable des octets (fetch().blob() est cassé en RN/Hermes)
// -----------------------------------------------------------------------------
async function readFileBytes(uri: string): Promise<Uint8Array> {
  const { File } = require('expo-file-system') as typeof import('expo-file-system');
  return new File(uri).bytes();
}

async function uploadPhoto(uri: string, userId: string, vehiculeId: string): Promise<string> {
  const path = `${userId}/${vehiculeId}-${Date.now()}.jpg`;
  const bytes = await readFileBytes(uri);
  const { error } = await supabase.storage
    .from(VEHICULES_BUCKET)
    .upload(path, bytes, { contentType: 'image/jpeg', cacheControl: '3600', upsert: false });
  if (error) throw error;
  return path;
}

/**
 * Résout la photo en URI affichable :
 * - URI local persistant (hors-ligne) → renvoyé tel quel ;
 * - chemin de stockage privé → URL signée temporaire (ou null si échec).
 */
export async function getVehiculePhotoUri(v: Vehicule): Promise<string | null> {
  if (v.photo_local_uri) return v.photo_local_uri;
  if (!v.photo_url) return null;
  if (/^(https?:|file:|content:|data:)/.test(v.photo_url)) return v.photo_url;
  const isDemo = await checkDemoMode();
  if (isDemo) return v.photo_url;
  const { data, error } = await supabase.storage
    .from(VEHICULES_BUCKET)
    .createSignedUrl(v.photo_url, SIGNED_URL_TTL);
  if (error) return null;
  return data?.signedUrl ?? null;
}

// -----------------------------------------------------------------------------
// Lecture
// -----------------------------------------------------------------------------
export async function fetchVehicules(userId?: string | null): Promise<Vehicule[]> {
  const isDemo = await checkDemoMode();
  if (isDemo || !isSupabaseConfigured) {
    const list = await readCache();
    return userId ? list.filter((v) => v.user_id === userId) : list;
  }
  try {
    let query = supabase.from('vehicules').select('*').order('created_at', { ascending: false });
    if (userId) query = query.eq('user_id', userId);
    const { data, error } = await query;
    if (error) throw error;
    const cache = await readCache();
    // Conserve l'URI photo local (hors-ligne) déjà associé à chaque véhicule.
    const merged: Vehicule[] = (data as Vehicule[]).map((row) => ({
      ...row,
      photo_local_uri: cache.find((c) => c.id === row.id)?.photo_local_uri ?? null,
    }));
    await writeCache(merged);
    return merged;
  } catch {
    // Hors-ligne / erreur réseau : on sert le cache.
    const list = await readCache();
    return userId ? list.filter((v) => v.user_id === userId) : list;
  }
}

export async function fetchVehiculeById(id: string): Promise<Vehicule | null> {
  const list = await readCache();
  const cached = list.find((v) => v.id === id);
  const isDemo = await checkDemoMode();
  if (isDemo || !isSupabaseConfigured) return cached ?? null;
  try {
    const { data, error } = await supabase.from('vehicules').select('*').eq('id', id).maybeSingle();
    if (error || !data) return cached ?? null;
    return { ...(data as Vehicule), photo_local_uri: cached?.photo_local_uri ?? null };
  } catch {
    return cached ?? null;
  }
}

// -----------------------------------------------------------------------------
// Écriture
// -----------------------------------------------------------------------------
export async function saveVehicule(input: VehiculeInput): Promise<Vehicule> {
  const isDemo = await checkDemoMode();

  // Photo persistée pour la consultation hors-ligne (le cache du système peut être purgé).
  const localPhoto = input.photoUri ? persistQueuedMedia(input.photoUri) : null;

  if (isDemo || !isSupabaseConfigured) {
    const vehicule: Vehicule = {
      id: `veh-${Date.now()}`,
      user_id: input.userId,
      type_vehicule: input.typeVehicule ?? 'moto',
      marque: input.marque,
      modele: input.modele ?? null,
      numero_chassis: input.numeroChassis ?? null,
      numero_immatriculation: input.numeroImmatriculation ?? null,
      numero_proprietaire: input.numeroProprietaire ?? null,
      date_expiration_vignette: input.dateExpirationVignette ?? null,
      photo_url: localPhoto,
      created_at: new Date().toISOString(),
      photo_local_uri: localPhoto,
    };
    const list = await readCache();
    await writeCache([vehicule, ...list]);
    return vehicule;
  }

  // Réel : insertion → upload photo → mise à jour du chemin.
  const { data, error } = await supabase
    .from('vehicules')
    .insert({
      user_id: input.userId,
      type_vehicule: input.typeVehicule ?? 'moto',
      marque: input.marque,
      modele: input.modele ?? null,
      numero_chassis: input.numeroChassis ?? null,
      numero_immatriculation: input.numeroImmatriculation ?? null,
      numero_proprietaire: input.numeroProprietaire ?? null,
      date_expiration_vignette: input.dateExpirationVignette ?? null,
    })
    .select('*')
    .single();
  if (error) throw error;

  let row = data as Vehicule;
  if (input.photoUri) {
    try {
      const path = await uploadPhoto(input.photoUri, input.userId, row.id);
      const { data: upd } = await supabase
        .from('vehicules')
        .update({ photo_url: path })
        .eq('id', row.id)
        .select('*')
        .single();
      if (upd) row = upd as Vehicule;
    } catch {
      // L'échec d'upload n'invalide pas le véhicule (déjà créé).
    }
  }

  const vehicule: Vehicule = { ...row, photo_local_uri: localPhoto };
  const list = await readCache();
  await writeCache([vehicule, ...list.filter((v) => v.id !== vehicule.id)]);
  return vehicule;
}

/**
 * Met à jour un véhicule existant. `photoUri` n'est traité que si une NOUVELLE
 * photo a été choisie (sinon la preuve existante est conservée).
 */
export async function updateVehicule(id: string, input: VehiculeInput): Promise<Vehicule> {
  const isDemo = await checkDemoMode();
  const list = await readCache();
  const current = list.find((v) => v.id === id);

  // Nouvelle photo choisie → on remplace la persistance locale.
  let localPhoto = current?.photo_local_uri ?? null;
  if (input.photoUri) {
    if (current?.photo_local_uri) removeQueuedMedia(current.photo_local_uri);
    localPhoto = persistQueuedMedia(input.photoUri);
  }

  const fields = {
    type_vehicule: input.typeVehicule ?? current?.type_vehicule ?? 'moto',
    marque: input.marque,
    modele: input.modele ?? null,
    numero_chassis: input.numeroChassis ?? null,
    numero_immatriculation: input.numeroImmatriculation ?? null,
    numero_proprietaire: input.numeroProprietaire ?? null,
    date_expiration_vignette: input.dateExpirationVignette ?? null,
  };

  if (isDemo || !isSupabaseConfigured) {
    const updated: Vehicule = {
      ...(current as Vehicule),
      ...fields,
      photo_url: input.photoUri ? localPhoto : current?.photo_url ?? null,
      photo_local_uri: localPhoto,
    };
    await writeCache(list.map((v) => (v.id === id ? updated : v)));
    return updated;
  }

  const { data, error } = await supabase
    .from('vehicules')
    .update(fields)
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw error;
  let row = data as Vehicule;

  if (input.photoUri) {
    try {
      const path = await uploadPhoto(input.photoUri, input.userId, id);
      const { data: upd } = await supabase
        .from('vehicules')
        .update({ photo_url: path })
        .eq('id', id)
        .select('*')
        .single();
      if (upd) row = upd as Vehicule;
    } catch {
      // L'échec d'upload n'invalide pas la mise à jour.
    }
  }

  const updated: Vehicule = { ...row, photo_local_uri: localPhoto };
  await writeCache(list.map((v) => (v.id === id ? updated : v)));
  return updated;
}

export async function deleteVehicule(id: string): Promise<void> {
  const isDemo = await checkDemoMode();
  const list = await readCache();
  const target = list.find((v) => v.id === id);
  if (target?.photo_local_uri) removeQueuedMedia(target.photo_local_uri);

  if (!isDemo && isSupabaseConfigured) {
    try {
      await supabase.from('vehicules').delete().eq('id', id);
    } catch {
      // tolérant : on nettoie quand même le cache local
    }
  }
  await writeCache(list.filter((v) => v.id !== id));
}
