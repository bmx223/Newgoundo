import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { supabase, isSupabaseConfigured } from './supabase';
import { Database, DenonciationStatus, GraviteLevel, DenonciationType } from './database.types';
import { enqueue, flushQueue, QueuedDenonciation } from './offlineQueue';

export type ProfileRow = Database['public']['Tables']['profiles']['Row'];
export type DenonciationRow = Database['public']['Tables']['denonciations']['Row'];
export type NewDenonciation = Database['public']['Tables']['denonciations']['Insert'];
export type ActualiteRow = Database['public']['Tables']['actualites']['Row'];

const DEMO_REPORTS_KEY = '@denonciations';
const DEMO_FLAG_KEY = 'is_demo_mode';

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
async function uriToBlob(uri: string): Promise<Blob> {
  const response = await fetch(uri);
  return response.blob();
}

export async function uploadDenonciationMedia(
  imageUri: string,
  denonciationId: string
): Promise<string> {
  const isDemo = await checkDemoMode();
  if (isDemo) return imageUri; // rendu local en démo

  const bucketName = 'denonciations';
  const fileName = `${denonciationId}-${Date.now()}.jpg`;
  const blob = await uriToBlob(imageUri);

  const { error } = await supabase.storage
    .from(bucketName)
    .upload(fileName, blob, { contentType: 'image/jpeg', cacheControl: '3600', upsert: false });
  if (error) throw error;

  const { data } = supabase.storage.from(bucketName).getPublicUrl(fileName);
  return data.publicUrl;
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
  latitude?: number | null;
  longitude?: number | null;
  repereLocal: string;
}

export type SubmitResult =
  | { ok: true; queued: false; report: DenonciationRow }
  | { ok: true; queued: true };

function buildPayload(input: SubmitReportInput): NewDenonciation {
  const type: DenonciationType = input.imageUri ? 'combinee' : 'textuelle';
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

export async function submitReport(input: SubmitReportInput): Promise<SubmitResult> {
  const payload = buildPayload(input);
  const isDemo = await checkDemoMode();
  const online = isDemo ? true : await isOnline();

  if (!online) {
    await enqueue({ payload, localImageUri: input.imageUri ?? null, queuedAt: new Date().toISOString() });
    return { ok: true, queued: true };
  }

  const report = await createDenonciation(payload);

  if (input.imageUri) {
    try {
      const mediaUrl = await uploadDenonciationMedia(input.imageUri, report.id);
      if (isDemo) {
        const existing = await AsyncStorage.getItem(DEMO_REPORTS_KEY);
        const list: DenonciationRow[] = existing ? JSON.parse(existing) : [];
        const idx = list.findIndex((r) => r.id === report.id);
        if (idx !== -1) {
          list[idx].media_url = mediaUrl;
          await AsyncStorage.setItem(DEMO_REPORTS_KEY, JSON.stringify(list));
        }
      } else {
        await supabase.from('denonciations').update({ media_url: mediaUrl }).eq('id', report.id);
      }
      report.media_url = mediaUrl;
    } catch {
      // l'échec de l'upload média ne doit pas invalider le signalement
    }
  }

  return { ok: true, queued: false, report };
}

/** Synchronise les signalements mis en file pendant une coupure réseau. */
export async function syncPendingReports(): Promise<{ sent: number; remaining: number }> {
  if (!(await isOnline())) return { sent: 0, remaining: -1 };
  return flushQueue(async (item: QueuedDenonciation) => {
    const report = await createDenonciation(item.payload);
    if (item.localImageUri) {
      const mediaUrl = await uploadDenonciationMedia(item.localImageUri, report.id);
      await supabase.from('denonciations').update({ media_url: mediaUrl }).eq('id', report.id);
    }
  });
}
