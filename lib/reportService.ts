import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { supabase, isSupabaseConfigured } from './supabase';
import { Database, DenonciationStatus, GraviteLevel, DenonciationType } from './database.types';
import { enqueue, flushQueue, clearQueue, QueuedDenonciation } from './offlineQueue';
import { persistQueuedMedia, removeQueuedMedia } from './mediaStore';
import { notifyLocal } from './notifications';

export type ProfileRow = Database['public']['Tables']['profiles']['Row'];
export type DenonciationRow = Database['public']['Tables']['denonciations']['Row'];
export type NewDenonciation = Database['public']['Tables']['denonciations']['Insert'];
export type ActualiteRow = Database['public']['Tables']['actualites']['Row'];
export type DenonciationEventRow = Database['public']['Tables']['denonciation_events']['Row'];
export type NotificationRow = Database['public']['Tables']['notifications']['Row'];

const DEMO_REPORTS_KEY = '@denonciations';
const DEMO_FLAG_KEY = 'is_demo_mode';
const DEMO_NOTIFICATIONS_KEY = '@notifications';

async function readLocalNotifications(userId?: string | null): Promise<NotificationRow[]> {
  const raw = await AsyncStorage.getItem(DEMO_NOTIFICATIONS_KEY);
  const list: NotificationRow[] = raw ? JSON.parse(raw) : [];
  if (!userId) return list;
  return list.filter((n) => n.user_id === userId);
}

async function writeLocalNotifications(list: NotificationRow[]): Promise<void> {
  await AsyncStorage.setItem(DEMO_NOTIFICATIONS_KEY, JSON.stringify(list));
}

// -----------------------------------------------------------------------------
// Mode démo
// -----------------------------------------------------------------------------
export async function checkDemoMode(): Promise<boolean> {
  if (!isSupabaseConfigured) return true;
  try {
    return (await AsyncStorage.getItem(DEMO_FLAG_KEY)) === 'true';
  } catch {
    return false;
  }
}

async function isOnline(): Promise<boolean> {
  try {
    const state = await NetInfo.fetch();
    return state.isConnected !== false;
  } catch {
    return true; // en cas de doute, on tente l'envoi
  }
}

// -----------------------------------------------------------------------------
// Médias
// -----------------------------------------------------------------------------
/**
 * Lit un fichier local (URI `file:`/`content:`) en octets.
 *
 * `fetch(uri).blob()` est défaillant sous React Native/Hermes pour les URI
 * locaux (blob vide ou « Network request failed ») : l'upload partait donc
 * sans contenu. On lit les octets via `expo-file-system` (API v54), ce qui est
 * fiable. `require` paresseux pour ne pas charger le module natif sous Jest
 * (les uploads court-circuitent en mode démo avant d'arriver ici).
 */
async function readFileBytes(uri: string): Promise<Uint8Array> {
  const { File } = require('expo-file-system') as typeof import('expo-file-system');
  return new File(uri).bytes();
}

const MEDIA_BUCKET = 'denonciations';
const SIGNED_URL_TTL = 60 * 60; // 1 h

/**
 * Téléverse un média et renvoie son **chemin de stockage** (pas une URL).
 * Le bucket `denonciations` étant privé, une URL publique ne serait pas accessible
 * (lecture protégée par RLS) : on stocke donc le chemin et l'URL signée est générée
 * à l'affichage via `getMediaSignedUrl`.
 */
export async function uploadDenonciationMedia(
  imageUri: string,
  denonciationId: string
): Promise<string> {
  const isDemo = await checkDemoMode();
  if (isDemo) return imageUri; // rendu local en démo

  const fileName = `${denonciationId}-${Date.now()}.jpg`;
  const bytes = await readFileBytes(imageUri);

  const { error } = await supabase.storage
    .from(MEDIA_BUCKET)
    .upload(fileName, bytes, { contentType: 'image/jpeg', cacheControl: '3600', upsert: false });
  if (error) throw error;

  return fileName;
}

/**
 * Téléverse un enregistrement audio (message vocal) et renvoie son **chemin de stockage**.
 * Même bucket privé que les photos ; l'URL signée est générée à la lecture.
 */
export async function uploadDenonciationAudio(
  audioUri: string,
  denonciationId: string
): Promise<string> {
  const isDemo = await checkDemoMode();
  if (isDemo) return audioUri; // rendu local en démo

  const fileName = `${denonciationId}-audio-${Date.now()}.m4a`;
  const bytes = await readFileBytes(audioUri);

  const { error } = await supabase.storage
    .from(MEDIA_BUCKET)
    .upload(fileName, bytes, { contentType: 'audio/m4a', cacheControl: '3600', upsert: false });
  if (error) throw error;

  return fileName;
}

/**
 * Résout un média stocké en URL affichable :
 * - démo / URI local (`file:`, `content:`) / URL `http(s)` déjà résolue → renvoyé tel quel ;
 * - chemin de stockage privé → URL signée temporaire (ou `null` si la signature échoue).
 */
export async function getMediaSignedUrl(
  pathOrUri: string | null | undefined,
  bucket = MEDIA_BUCKET
): Promise<string | null> {
  if (!pathOrUri) return null;
  if (/^(https?:|file:|content:|data:)/.test(pathOrUri)) return pathOrUri;
  const isDemo = await checkDemoMode();
  if (isDemo) return pathOrUri;

  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(pathOrUri, SIGNED_URL_TTL);
  if (error) return null;
  return data?.signedUrl ?? null;
}

// -----------------------------------------------------------------------------
// Profil
// -----------------------------------------------------------------------------
export async function upsertProfile(profile: {
  id: string;
  phone_number: string;
  full_name?: string | null;
  push_token?: string | null;
}): Promise<void> {
  const isDemo = await checkDemoMode();
  if (isDemo) {
    await AsyncStorage.setItem('mock_profile', JSON.stringify({ ...profile }));
    return;
  }
  const { error } = await supabase.from('profiles').upsert({
    id: profile.id,
    phone_number: profile.phone_number,
    full_name: profile.full_name ?? null,
    push_token: profile.push_token ?? null,
  });
  if (error) throw error;
}

/**
 * Supprime le compte de l'utilisateur (conformité stores).
 * - Démo : efface les données locales (signalements, file d'attente, profil simulé).
 * - Réel : invoque l'Edge Function `delete-account` (suppression admin côté serveur).
 * L'appelant doit ensuite se déconnecter.
 */
export async function deleteAccount(): Promise<void> {
  const isDemo = await checkDemoMode();
  if (isDemo) {
    await AsyncStorage.multiRemove([DEMO_REPORTS_KEY, 'mock_profile']);
    await clearQueue();
    return;
  }

  const { error } = await supabase.functions.invoke('delete-account', { method: 'POST' });
  if (error) throw error;
  await clearQueue();
}

// -----------------------------------------------------------------------------
// Dénonciations (CRUD bas niveau)
// -----------------------------------------------------------------------------
export async function createDenonciation(denonciation: NewDenonciation): Promise<DenonciationRow> {
  const isDemo = await checkDemoMode();
  if (isDemo) {
    const created: DenonciationRow = {
      id: `mock-id-${Date.now()}`,
      user_id: denonciation.user_id ?? null,
      tracking_number: denonciation.tracking_number,
      type: denonciation.type ?? 'textuelle',
      categorie: denonciation.categorie ?? 'other',
      gravite: denonciation.gravite ?? 'moyenne',
      description: denonciation.description ?? null,
      media_url: denonciation.media_url ?? null,
      media_urls: denonciation.media_urls ?? [],
      latitude: denonciation.latitude ?? null,
      longitude: denonciation.longitude ?? null,
      repere_local: denonciation.repere_local ?? 'Adresse inconnue',
      status: denonciation.status ?? 'en cours',
      agent_assigne: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const existing = await AsyncStorage.getItem(DEMO_REPORTS_KEY);
    const list: DenonciationRow[] = existing ? JSON.parse(existing) : [];
    list.unshift(created);
    await AsyncStorage.setItem(DEMO_REPORTS_KEY, JSON.stringify(list));
    return created;
  }

  const { data, error } = await supabase
    .from('denonciations')
    .insert(denonciation)
    .select()
    .single();
  if (error) throw error;
  return data;
}

/**
 * Recherche un signalement par son numéro de suivi (unique), ou `null`.
 * Sert à rendre la resynchronisation idempotente : on évite de recréer un
 * signalement déjà inséré lors d'une tentative précédente.
 */
export async function findDenonciationByTracking(
  trackingNumber: string
): Promise<DenonciationRow | null> {
  const isDemo = await checkDemoMode();
  if (isDemo) {
    const existing = await AsyncStorage.getItem(DEMO_REPORTS_KEY);
    const list: DenonciationRow[] = existing ? JSON.parse(existing) : [];
    return list.find((r) => r.tracking_number === trackingNumber) ?? null;
  }

  const { data, error } = await supabase
    .from('denonciations')
    .select('*')
    .eq('tracking_number', trackingNumber)
    .maybeSingle();
  if (error) throw error;
  return data ?? null;
}

export async function fetchDenonciations(userId?: string | null): Promise<DenonciationRow[]> {
  const isDemo = await checkDemoMode();
  if (isDemo) {
    const existing = await AsyncStorage.getItem(DEMO_REPORTS_KEY);
    let list: DenonciationRow[] = existing ? JSON.parse(existing) : [];
    if (userId) list = list.filter((r) => r.user_id === userId);
    return list;
  }

  let query = supabase
    .from('denonciations')
    .select('*')
    .order('created_at', { ascending: false });
  if (userId) query = query.eq('user_id', userId);

  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}

/** Récupère un signalement par son identifiant, ou `null`. */
export async function fetchDenonciationById(id: string): Promise<DenonciationRow | null> {
  const isDemo = await checkDemoMode();
  if (isDemo) {
    const existing = await AsyncStorage.getItem(DEMO_REPORTS_KEY);
    const list: DenonciationRow[] = existing ? JSON.parse(existing) : [];
    return list.find((r) => r.id === id) ?? null;
  }

  const { data, error } = await supabase
    .from('denonciations')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return data ?? null;
}

/**
 * Récupère la timeline de suivi d'un signalement (ordre chronologique).
 * En démo, faute de table d'événements, on synthétise une étape de création.
 */
export async function fetchDenonciationEvents(
  denonciationId: string
): Promise<DenonciationEventRow[]> {
  const isDemo = await checkDemoMode();
  if (isDemo) {
    const report = await fetchDenonciationById(denonciationId);
    if (!report) return [];
    return [
      {
        id: `evt-${denonciationId}`,
        denonciation_id: denonciationId,
        status: report.status,
        message: null,
        created_at: report.created_at,
      },
    ];
  }

  const { data, error } = await supabase
    .from('denonciation_events')
    .select('*')
    .eq('denonciation_id', denonciationId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function fetchActualites(): Promise<ActualiteRow[]> {
  const isDemo = await checkDemoMode();
  if (isDemo) {
    const now = Date.now();
    return [
      {
        id: 'mock-news-1',
        titre: 'Sensibilisation aux Inondations',
        contenu:
          "Avec le début de la saison des pluies, veuillez dégager les canaux d'évacuation d'eau devant vos habitations.",
        type: 'campagne',
        image_url: null,
        date_event: new Date(now).toISOString(),
        created_at: new Date(now).toISOString(),
      },
      {
        id: 'mock-news-2',
        titre: "Ligne d'Urgence GOUNDO active",
        contenu:
          'Vous pouvez désormais signaler tout incident directement depuis l\'application ou appeler le numéro SOS.',
        type: 'annonce',
        image_url: null,
        date_event: new Date(now - 86400000).toISOString(),
        created_at: new Date(now - 86400000).toISOString(),
      },
    ];
  }

  const { data, error } = await supabase
    .from('actualites')
    .select('*')
    .order('date_event', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/** Récupère une actualité par son identifiant, ou `null`. */
export async function fetchActualiteById(id: string): Promise<ActualiteRow | null> {
  const isDemo = await checkDemoMode();
  if (isDemo) {
    const list = await fetchActualites();
    return list.find((a) => a.id === id) ?? null;
  }

  const { data, error } = await supabase
    .from('actualites')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return data ?? null;
}

// -----------------------------------------------------------------------------
// Notifications (boîte de réception du citoyen)
// -----------------------------------------------------------------------------
export interface CreateNotificationInput {
  userId?: string | null;
  title: string;
  body?: string | null;
  data?: Record<string, unknown>;
}

export async function createNotification(input: CreateNotificationInput): Promise<NotificationRow | null> {
  const userId = input.userId ?? null;
  if (!userId) return null;

  const row: NotificationRow = {
    id: `notif-${Date.now()}`,
    user_id: userId,
    titre: input.title,
    corps: input.body ?? null,
    data: input.data ?? {},
    lue: false,
    created_at: new Date().toISOString(),
  };

  const isDemo = await checkDemoMode();
  if (isDemo) {
    const list = await readLocalNotifications();
    list.unshift(row);
    await writeLocalNotifications(list);
    if (input.title === 'En attente de paiement') {
      notifyLocal(input.title, input.body ?? 'Votre demande d’immatriculation est en attente de paiement.').catch(() => undefined);
    }
    return row;
  }

  try {
    const { data, error } = await supabase
      .from('notifications')
      .insert({
        user_id: userId,
        titre: input.title,
        corps: input.body ?? null,
        data: input.data ?? {},
        lue: false,
      })
      .select('*')
      .single();

    if (!error && data) return data as NotificationRow;
  } catch {
    // fallback local si l’insertion Supabase échoue (RLS / config / réseau)
  }

  const list = await readLocalNotifications();
  list.unshift(row);
  await writeLocalNotifications(list);
  if (input.title === 'En attente de paiement') {
    notifyLocal(input.title, input.body ?? 'Votre demande d’immatriculation est en attente de paiement.').catch(() => undefined);
  }
  return row;
}

export async function fetchNotifications(userId?: string | null): Promise<NotificationRow[]> {
  const isDemo = await checkDemoMode();
  const local = await readLocalNotifications(userId);

  if (isDemo) {
    if (local.length > 0) {
      return local;
    }

    return [
      {
        id: 'mock-notif-1',
        user_id: userId ?? 'demo-user-id',
        titre: 'Bienvenue sur GOUNDO',
        corps: 'Vous recevrez ici les mises à jour de vos signalements.',
        data: {},
        lue: false,
        created_at: new Date().toISOString(),
      },
    ];
  }

  try {
    let query = supabase.from('notifications').select('*').order('created_at', { ascending: false });
    if (userId) query = query.eq('user_id', userId);
    const { data, error } = await query;
    if (!error && data) {
      const merged = [...local, ...(data as NotificationRow[])];
      const unique = merged.filter((n, index, arr) => arr.findIndex((x) => x.id === n.id) === index);
      return unique.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    }
  } catch {
    // fallback local si la lecture Supabase échoue
  }

  return local;
}

export async function countUnreadNotifications(userId?: string | null): Promise<number> {
  const isDemo = await checkDemoMode();
  const local = await readLocalNotifications(userId);
  if (isDemo) return local.filter((n) => !n.lue).length;

  try {
    let query = supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('lue', false);
    if (userId) query = query.eq('user_id', userId);
    const { count, error } = await query;
    if (!error) return (count ?? 0) + local.filter((n) => !n.lue).length;
  } catch {
    // fallback local si la lecture Supabase échoue
  }

  return local.filter((n) => !n.lue).length;
}

export async function markNotificationRead(id: string): Promise<void> {
  const local = await readLocalNotifications();
  const next = local.map((n) => (n.id === id ? { ...n, lue: true } : n));
  if (next.length !== local.length || next.some((n) => n.id === id && n.lue)) {
    await writeLocalNotifications(next);
  }

  if (await checkDemoMode()) return;

  try {
    await supabase.from('notifications').update({ lue: true }).eq('id', id);
  } catch {
    // silencieux
  }
}

export async function markAllNotificationsRead(userId?: string | null): Promise<void> {
  const local = await readLocalNotifications(userId);
  const next = local.map((n) => ({ ...n, lue: true }));
  const existing = await readLocalNotifications();
  const merged = existing.map((n) => (userId ? (n.user_id === userId ? { ...n, lue: true } : n) : { ...n, lue: true }));
  await writeLocalNotifications(merged);

  if (await checkDemoMode()) return;

  try {
    let query = supabase.from('notifications').update({ lue: true }).eq('lue', false);
    if (userId) query = query.eq('user_id', userId);
    await query;
  } catch {
    // silencieux
  }
}

// -----------------------------------------------------------------------------
// Orchestration de l'envoi d'un signalement (online / offline)
// -----------------------------------------------------------------------------
export interface SubmitReportInput {
  userId: string | null;
  trackingNumber: string;
  categorie: string;
  gravite: GraviteLevel;
  description: string;
  imageUri?: string | null;
  audioUri?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  repereLocal: string;
}

export type SubmitResult =
  | { ok: true; queued: false; report: DenonciationRow }
  | { ok: true; queued: true };

/** Déduit le type de signalement selon les médias joints. */
function resolveType(hasImage: boolean, hasAudio: boolean): DenonciationType {
  if (hasAudio && !hasImage) return 'vocale';
  if (hasImage) return 'combinee';
  return 'textuelle';
}

function buildPayload(input: SubmitReportInput): NewDenonciation {
  const type = resolveType(!!input.imageUri, !!input.audioUri);
  return {
    user_id: input.userId,
    tracking_number: input.trackingNumber,
    type,
    categorie: input.categorie,
    gravite: input.gravite,
    description: input.description,
    media_url: null,
    media_urls: [],
    latitude: input.latitude ?? null,
    longitude: input.longitude ?? null,
    repere_local: input.repereLocal,
    status: 'en cours' as DenonciationStatus,
  };
}

/**
 * Téléverse les médias joints (photo et/ou audio), met à jour le signalement
 * (`media_url` principal + `media_urls`) et reflète le résultat sur l'objet `report`.
 * Un échec d'upload n'invalide jamais le signalement (déjà créé).
 */
async function attachMediaToReport(
  report: DenonciationRow,
  media: { imageUri?: string | null; audioUri?: string | null },
  isDemo: boolean
): Promise<void> {
  let imagePath: string | null = null;
  let audioPath: string | null = null;

  if (media.imageUri) {
    try {
      imagePath = await uploadDenonciationMedia(media.imageUri, report.id);
    } catch {
      // ignore : l'échec de l'upload photo ne doit pas invalider le signalement
    }
  }
  if (media.audioUri) {
    try {
      audioPath = await uploadDenonciationAudio(media.audioUri, report.id);
    } catch {
      // ignore : l'échec de l'upload audio ne doit pas invalider le signalement
    }
  }

  const mediaUrls = [imagePath, audioPath].filter((p): p is string => !!p);
  if (mediaUrls.length === 0) return;

  const primary = imagePath ?? audioPath; // la photo prime comme média principal
  if (isDemo) {
    const existing = await AsyncStorage.getItem(DEMO_REPORTS_KEY);
    const list: DenonciationRow[] = existing ? JSON.parse(existing) : [];
    const idx = list.findIndex((r) => r.id === report.id);
    if (idx !== -1) {
      list[idx].media_url = primary;
      list[idx].media_urls = mediaUrls;
      await AsyncStorage.setItem(DEMO_REPORTS_KEY, JSON.stringify(list));
    }
  } else {
    await supabase
      .from('denonciations')
      .update({ media_url: primary, media_urls: mediaUrls })
      .eq('id', report.id);
  }
  report.media_url = primary;
  report.media_urls = mediaUrls;
}

export async function submitReport(input: SubmitReportInput): Promise<SubmitResult> {
  const payload = buildPayload(input);
  const isDemo = await checkDemoMode();
  const online = isDemo ? true : await isOnline();

  if (!online) {
    // Copie les médias hors du cache (purgeable) vers un stockage persistant avant la mise en file.
    const localImageUri = input.imageUri ? persistQueuedMedia(input.imageUri) : null;
    const localAudioUri = input.audioUri ? persistQueuedMedia(input.audioUri, '.m4a') : null;
    await enqueue({ payload, localImageUri, localAudioUri, queuedAt: new Date().toISOString() });
    return { ok: true, queued: true };
  }

  const report = await createDenonciation(payload);
  await attachMediaToReport(report, { imageUri: input.imageUri, audioUri: input.audioUri }, isDemo);
  return { ok: true, queued: false, report };
}

/** Synchronise les signalements mis en file pendant une coupure réseau. */
export async function syncPendingReports(): Promise<{ sent: number; remaining: number }> {
  if (!(await isOnline())) return { sent: 0, remaining: -1 };
  return flushQueue(async (item: QueuedDenonciation) => {
    // Idempotence : si une tentative précédente a déjà inséré le signalement
    // (mais échoué plus loin, ex. upload média), on le réutilise au lieu de
    // recréer un doublon — ce qui violerait l'unicité de tracking_number.
    const existing = await findDenonciationByTracking(item.payload.tracking_number);
    const report = existing ?? (await createDenonciation(item.payload));

    const imagePath = item.localImageUri
      ? await uploadDenonciationMedia(item.localImageUri, report.id)
      : null;
    const audioPath = item.localAudioUri
      ? await uploadDenonciationAudio(item.localAudioUri, report.id)
      : null;

    const mediaUrls = [imagePath, audioPath].filter((p): p is string => !!p);
    if (mediaUrls.length > 0) {
      await supabase
        .from('denonciations')
        .update({ media_url: imagePath ?? audioPath, media_urls: mediaUrls })
        .eq('id', report.id);
    }

    // Envoi confirmé : on nettoie les fichiers persistants (sans effet si déjà absents).
    removeQueuedMedia(item.localImageUri);
    removeQueuedMedia(item.localAudioUri);
  });
}
