/**
 * Service « Mon Véhicule » : enregistrement et consultation des véhicules de
 * l'utilisateur (preuves de propriété pour les contrôles routiers).
 *
 * Aligné sur reportService.ts : prise en charge du mode démo (stockage local),
 * upload des photos dans un bucket PRIVÉ (lecture par URL signée), et cache
 * local pour une consultation HORS-LIGNE (châssis/plaque restent visibles sans
 * réseau, photos persistées via expo-file-system).
 *
 * Deux photos possibles : la preuve de propriété (facture / certificat de
 * cession) et, facultative, la pièce d'identité du propriétaire.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase, isSupabaseConfigured } from './supabase';
import { checkDemoMode, submitReport } from './reportService';
import { persistQueuedMedia, removeQueuedMedia } from './mediaStore';
import { buildVehiculeQrPayload, createVehiculeQrToken } from './vehiculeQr';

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
  photo_url: string | null; // preuve de propriété (chemin de stockage privé, ou URI local en démo)
  photo_identite_url: string | null; // pièce d'identité du propriétaire (facultatif)
  qr_token: string | null;
  qr_payload: string | null;
  vole: boolean;
  date_vol: string | null;
  vol_tracking: string | null; // n° de suivi du signalement de vol
  created_at: string;
  /** URI locaux persistants pour l'affichage hors-ligne. */
  photo_local_uri?: string | null;
  photo_identite_local_uri?: string | null;
}

export interface VehiculeInput {
  userId: string;
  typeVehicule?: string;
  marque: string;
  modele?: string | null;
  numeroChassis?: string | null;
  numeroImmatriculation?: string | null;
  numeroProprietaire?: string | null;
  photoUri?: string | null; // preuve de propriété (URI local avant upload)
  photoIdentiteUri?: string | null; // pièce d'identité (URI local avant upload)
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

async function uploadPhoto(uri: string, userId: string, vehiculeId: string, kind: 'proof' | 'id'): Promise<string> {
  const tag = kind === 'id' ? '-id' : '';
  const path = `${userId}/${vehiculeId}${tag}-${Date.now()}.jpg`;
  const bytes = await readFileBytes(uri);
  const { error } = await supabase.storage
    .from(VEHICULES_BUCKET)
    .upload(path, bytes, { contentType: 'image/jpeg', cacheControl: '3600', upsert: false });
  if (error) throw error;
  return path;
}

/** Upload tolérant : renvoie le chemin, ou null si l'envoi échoue. */
async function tryUpload(uri: string, userId: string, vehiculeId: string, kind: 'proof' | 'id'): Promise<string | null> {
  try {
    return await uploadPhoto(uri, userId, vehiculeId, kind);
  } catch {
    return null;
  }
}

/**
 * Résout une photo en URI affichable :
 * - URI local persistant (hors-ligne) → renvoyé tel quel ;
 * - chemin de stockage privé → URL signée temporaire (ou null si échec).
 */
async function resolvePhoto(localUri: string | null | undefined, storedPath: string | null): Promise<string | null> {
  if (localUri) return localUri;
  if (!storedPath) return null;
  if (/^(https?:|file:|content:|data:)/.test(storedPath)) return storedPath;
  const isDemo = await checkDemoMode();
  if (isDemo) return storedPath;
  const { data, error } = await supabase.storage
    .from(VEHICULES_BUCKET)
    .createSignedUrl(storedPath, SIGNED_URL_TTL);
  if (error) return null;
  return data?.signedUrl ?? null;
}

export const getVehiculePhotoUri = (v: Vehicule) => resolvePhoto(v.photo_local_uri, v.photo_url);
export const getVehiculeIdentiteUri = (v: Vehicule) => resolvePhoto(v.photo_identite_local_uri, v.photo_identite_url);

// -----------------------------------------------------------------------------
// Lecture
// -----------------------------------------------------------------------------
function mergeLocal(row: Vehicule, cache: Vehicule[]): Vehicule {
  const c = cache.find((x) => x.id === row.id);
  return {
    ...row,
    photo_local_uri: c?.photo_local_uri ?? null,
    photo_identite_local_uri: c?.photo_identite_local_uri ?? null,
  };
}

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
    const merged = (data as Vehicule[]).map((row) => mergeLocal(row, cache));
    await writeCache(merged);
    return merged;
  } catch {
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
    return mergeLocal(data as Vehicule, list);
  } catch {
    return cached ?? null;
  }
}

// -----------------------------------------------------------------------------
// Écriture
// -----------------------------------------------------------------------------
export async function saveVehicule(input: VehiculeInput): Promise<Vehicule> {
  const isDemo = await checkDemoMode();

  // Photos persistées pour la consultation hors-ligne (le cache système peut être purgé).
  const localPhoto = input.photoUri ? persistQueuedMedia(input.photoUri) : null;
  const localIdentite = input.photoIdentiteUri ? persistQueuedMedia(input.photoIdentiteUri) : null;

  const qrToken = createVehiculeQrToken();
  const qrPayload = buildVehiculeQrPayload(qrToken);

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
      photo_url: localPhoto,
      photo_identite_url: localIdentite,
      qr_token: qrToken,
      qr_payload: qrPayload,
      vole: false,
      date_vol: null,
      vol_tracking: null,
      created_at: new Date().toISOString(),
      photo_local_uri: localPhoto,
      photo_identite_local_uri: localIdentite,
    };
    const list = await readCache();
    await writeCache([vehicule, ...list]);
    return vehicule;
  }

  // Réel : insertion → upload des photos → mise à jour des chemins.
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
      qr_token: qrToken,
      qr_payload: qrPayload,
    })
    .select('*')
    .single();
  if (error) throw error;

  let row = data as Vehicule;
  const patch: { photo_url?: string; photo_identite_url?: string } = {};
  if (input.photoUri) {
    const p = await tryUpload(input.photoUri, input.userId, row.id, 'proof');
    if (p) patch.photo_url = p;
  }
  if (input.photoIdentiteUri) {
    const p = await tryUpload(input.photoIdentiteUri, input.userId, row.id, 'id');
    if (p) patch.photo_identite_url = p;
  }
  if (Object.keys(patch).length) {
    const { data: upd } = await supabase.from('vehicules').update(patch).eq('id', row.id).select('*').single();
    if (upd) row = upd as Vehicule;
  }

  const vehicule: Vehicule = { ...row, photo_local_uri: localPhoto, photo_identite_local_uri: localIdentite };
  const list = await readCache();
  await writeCache([vehicule, ...list.filter((v) => v.id !== vehicule.id)]);
  return vehicule;
}

/**
 * Met à jour un véhicule existant. Une photo n'est re-téléversée que si une
 * NOUVELLE a été choisie (sinon l'existante est conservée).
 */
export async function updateVehicule(id: string, input: VehiculeInput): Promise<Vehicule> {
  const isDemo = await checkDemoMode();
  const list = await readCache();
  const current = list.find((v) => v.id === id);

  let localPhoto = current?.photo_local_uri ?? null;
  if (input.photoUri) {
    if (current?.photo_local_uri) removeQueuedMedia(current.photo_local_uri);
    localPhoto = persistQueuedMedia(input.photoUri);
  }
  let localIdentite = current?.photo_identite_local_uri ?? null;
  if (input.photoIdentiteUri) {
    if (current?.photo_identite_local_uri) removeQueuedMedia(current.photo_identite_local_uri);
    localIdentite = persistQueuedMedia(input.photoIdentiteUri);
  }

  const fields = {
    type_vehicule: input.typeVehicule ?? current?.type_vehicule ?? 'moto',
    marque: input.marque,
    modele: input.modele ?? null,
    numero_chassis: input.numeroChassis ?? null,
    numero_immatriculation: input.numeroImmatriculation ?? null,
    numero_proprietaire: input.numeroProprietaire ?? null,
  };

  if (isDemo || !isSupabaseConfigured) {
    const updated: Vehicule = {
      ...(current as Vehicule),
      ...fields,
      photo_url: input.photoUri ? localPhoto : current?.photo_url ?? null,
      photo_identite_url: input.photoIdentiteUri ? localIdentite : current?.photo_identite_url ?? null,
      photo_local_uri: localPhoto,
      photo_identite_local_uri: localIdentite,
    };
    await writeCache(list.map((v) => (v.id === id ? updated : v)));
    return updated;
  }

  const { data, error } = await supabase.from('vehicules').update(fields).eq('id', id).select('*').single();
  if (error) throw error;
  let row = data as Vehicule;

  const patch: { photo_url?: string; photo_identite_url?: string } = {};
  if (input.photoUri) {
    const p = await tryUpload(input.photoUri, input.userId, id, 'proof');
    if (p) patch.photo_url = p;
  }
  if (input.photoIdentiteUri) {
    const p = await tryUpload(input.photoIdentiteUri, input.userId, id, 'id');
    if (p) patch.photo_identite_url = p;
  }
  if (Object.keys(patch).length) {
    const { data: upd } = await supabase.from('vehicules').update(patch).eq('id', id).select('*').single();
    if (upd) row = upd as Vehicule;
  }

  const updated: Vehicule = { ...row, photo_local_uri: localPhoto, photo_identite_local_uri: localIdentite };
  await writeCache(list.map((v) => (v.id === id ? updated : v)));
  return updated;
}

// -----------------------------------------------------------------------------
// Signalement de vol
// -----------------------------------------------------------------------------
export interface VolInput {
  dateVol?: string | null; // 'YYYY-MM-DD'
  lieu?: string | null;
  circonstances: string; // récit des faits
  identitePhotoUri?: string | null; // pièce d'identité du propriétaire (vérification)
  latitude?: number | null;
  longitude?: number | null;
}

/**
 * Signale le vol d'un véhicule : crée un signalement (catégorie `vol_vehicule`,
 * routé vers la Police → diffusé via le back-office), joint la pièce d'identité
 * du propriétaire, et marque le véhicule comme volé.
 */
export async function signalerVol(vehicule: Vehicule, input: VolInput): Promise<{ tracking: string; queued: boolean }> {
  const userId = vehicule.user_id ?? 'demo-user-id';
  const tracking = `VOL-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;
  const veh = `${vehiculeTypeLabel(vehicule.type_vehicule)} ${vehicule.marque}${vehicule.modele ? ' ' + vehicule.modele : ''}`;
  const description =
    `VOL DE VÉHICULE\n` +
    `Véhicule : ${veh}\n` +
    `Châssis / cadre : ${vehicule.numero_chassis || '—'}\n` +
    `Plaque : ${vehicule.numero_immatriculation || '—'}\n` +
    `Propriétaire : ${vehicule.numero_proprietaire || '—'}\n` +
    (input.dateVol ? `Date du vol : ${input.dateVol}\n` : '') +
    (input.lieu ? `Lieu : ${input.lieu}\n` : '') +
    `\nCirconstances : ${input.circonstances}`;

  const result = await submitReport({
    userId,
    trackingNumber: tracking,
    categorie: 'vol_vehicule',
    gravite: 'haute',
    description,
    imageUri: input.identitePhotoUri ?? vehicule.photo_identite_local_uri ?? null,
    audioUri: null,
    latitude: input.latitude ?? null,
    longitude: input.longitude ?? null,
    repereLocal: input.lieu || 'Lieu inconnu',
  });

  await markVehiculeVole(vehicule.id, input.dateVol ?? null, tracking);
  return { tracking, queued: result.queued };
}

async function markVehiculeVole(id: string, dateVol: string | null, tracking: string): Promise<void> {
  const isDemo = await checkDemoMode();
  const list = await readCache();
  const fields = { vole: true, date_vol: dateVol, vol_tracking: tracking };

  if (!isDemo && isSupabaseConfigured) {
    try {
      await supabase.from('vehicules').update(fields).eq('id', id);
    } catch {
      // tolérant : on marque quand même le cache local
    }
  }
  await writeCache(list.map((v) => (v.id === id ? { ...v, ...fields } : v)));
}

export async function deleteVehicule(id: string): Promise<void> {
  const isDemo = await checkDemoMode();
  const list = await readCache();
  const target = list.find((v) => v.id === id);
  if (target?.photo_local_uri) removeQueuedMedia(target.photo_local_uri);
  if (target?.photo_identite_local_uri) removeQueuedMedia(target.photo_identite_local_uri);

  if (!isDemo && isSupabaseConfigured) {
    try {
      await supabase.from('vehicules').delete().eq('id', id);
    } catch {
      // tolérant : on nettoie quand même le cache local
    }
  }
  await writeCache(list.filter((v) => v.id !== id));
}
