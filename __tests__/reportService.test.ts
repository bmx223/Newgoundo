import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  checkDemoMode,
  createDenonciation,
  fetchDenonciations,
  fetchDenonciationById,
  fetchDenonciationEvents,
  fetchActualites,
  submitReport,
  getMediaSignedUrl,
  syncPendingReports,
  deleteAccount,
  fetchNotifications,
  countUnreadNotifications,
  createNotification,
  NewDenonciation,
} from '../lib/reportService';
import { enqueue, queueLength } from '../lib/offlineQueue';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

// Supabase non configuré => l'application bascule en mode démo (stockage local).
jest.mock('../lib/supabase', () => ({
  isSupabaseConfigured: false,
  supabase: {},
}));

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: { fetch: jest.fn(() => Promise.resolve({ isConnected: true })) },
}));

const baseInput = {
  userId: 'user-1',
  trackingNumber: 'GND-123',
  categorie: 'fire',
  gravite: 'haute' as const,
  description: 'Incendie dans le quartier',
  repereLocal: 'Près du marché',
};

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe('checkDemoMode', () => {
  it('retourne true quand Supabase n\'est pas configuré', async () => {
    expect(await checkDemoMode()).toBe(true);
  });
});

describe('createDenonciation (mode démo)', () => {
  it('applique les valeurs par défaut et persiste localement', async () => {
    const created = await createDenonciation({
      tracking_number: 'GND-1',
      user_id: 'user-1',
    } as NewDenonciation);

    expect(created.tracking_number).toBe('GND-1');
    expect(created.type).toBe('textuelle');
    expect(created.categorie).toBe('other');
    expect(created.gravite).toBe('moyenne');
    expect(created.status).toBe('en cours');
    expect(created.repere_local).toBe('Adresse inconnue');
    expect(created.id).toContain('mock-id-');

    const stored = JSON.parse((await AsyncStorage.getItem('@denonciations')) ?? '[]');
    expect(stored).toHaveLength(1);
    expect(stored[0].tracking_number).toBe('GND-1');
  });

  it('insère les nouveaux signalements en tête de liste', async () => {
    await createDenonciation({ tracking_number: 'GND-1', user_id: 'u' } as NewDenonciation);
    await createDenonciation({ tracking_number: 'GND-2', user_id: 'u' } as NewDenonciation);

    const list = await fetchDenonciations('u');
    expect(list.map((r) => r.tracking_number)).toEqual(['GND-2', 'GND-1']);
  });
});

describe('fetchDenonciations (mode démo)', () => {
  it('filtre par utilisateur', async () => {
    await createDenonciation({ tracking_number: 'A', user_id: 'user-1' } as NewDenonciation);
    await createDenonciation({ tracking_number: 'B', user_id: 'user-2' } as NewDenonciation);

    const mine = await fetchDenonciations('user-1');
    expect(mine).toHaveLength(1);
    expect(mine[0].tracking_number).toBe('A');
  });

  it('retourne tout quand aucun utilisateur n\'est fourni', async () => {
    await createDenonciation({ tracking_number: 'A', user_id: 'user-1' } as NewDenonciation);
    await createDenonciation({ tracking_number: 'B', user_id: 'user-2' } as NewDenonciation);

    expect(await fetchDenonciations()).toHaveLength(2);
  });
});

describe('fetchActualites (mode démo)', () => {
  it('retourne les actualités de démonstration', async () => {
    const news = await fetchActualites();
    expect(news.length).toBeGreaterThanOrEqual(2);
    expect(news[0]).toHaveProperty('titre');
    expect(news[0]).toHaveProperty('contenu');
  });
});

describe('submitReport (mode démo)', () => {
  it('crée un signalement textuel sans image', async () => {
    const result = await submitReport(baseInput);

    expect(result.ok).toBe(true);
    expect(result.queued).toBe(false);
    if (!result.queued) {
      expect(result.report.type).toBe('textuelle');
      expect(result.report.categorie).toBe('fire');
      expect(result.report.gravite).toBe('haute');
      expect(result.report.tracking_number).toBe('GND-123');
    }
  });

  it('marque le type « combinee » quand une image est jointe', async () => {
    const result = await submitReport({ ...baseInput, imageUri: 'file:///photo.jpg' });

    expect(result.queued).toBe(false);
    if (!result.queued) {
      expect(result.report.type).toBe('combinee');
      // En démo, l'upload renvoie l'URI locale.
      expect(result.report.media_url).toBe('file:///photo.jpg');
    }
  });

  it('marque le type « vocale » quand seul un audio est joint', async () => {
    const result = await submitReport({ ...baseInput, audioUri: 'file:///voix.m4a' });

    expect(result.queued).toBe(false);
    if (!result.queued) {
      expect(result.report.type).toBe('vocale');
      expect(result.report.media_url).toBe('file:///voix.m4a');
      expect(result.report.media_urls).toEqual(['file:///voix.m4a']);
    }
  });

  it('marque le type « combinee » et liste les deux médias quand photo + audio', async () => {
    const result = await submitReport({
      ...baseInput,
      imageUri: 'file:///photo.jpg',
      audioUri: 'file:///voix.m4a',
    });

    expect(result.queued).toBe(false);
    if (!result.queued) {
      expect(result.report.type).toBe('combinee');
      // La photo prime comme média principal.
      expect(result.report.media_url).toBe('file:///photo.jpg');
      expect(result.report.media_urls).toEqual(['file:///photo.jpg', 'file:///voix.m4a']);
    }
  });

  it('persiste le signalement soumis', async () => {
    await submitReport(baseInput);
    const list = await fetchDenonciations('user-1');
    expect(list).toHaveLength(1);
    expect(list[0].tracking_number).toBe('GND-123');
  });
});

describe('fetchDenonciationById / fetchDenonciationEvents (mode démo)', () => {
  it('retrouve un signalement par son id, ou null', async () => {
    const created = await createDenonciation({
      tracking_number: 'GND-ID',
      user_id: 'u',
    } as NewDenonciation);

    const found = await fetchDenonciationById(created.id);
    expect(found?.tracking_number).toBe('GND-ID');
    expect(await fetchDenonciationById('inconnu')).toBeNull();
  });

  it('synthétise une étape de timeline reflétant le statut du signalement', async () => {
    const created = await createDenonciation({
      tracking_number: 'GND-EVT',
      user_id: 'u',
    } as NewDenonciation);

    const events = await fetchDenonciationEvents(created.id);
    expect(events).toHaveLength(1);
    expect(events[0].status).toBe('en cours');
    expect(events[0].denonciation_id).toBe(created.id);
  });
});

describe('deleteAccount (mode démo)', () => {
  it('efface les signalements locaux et la file d\'attente', async () => {
    await createDenonciation({ tracking_number: 'GND-DEL', user_id: 'u' } as NewDenonciation);
    await enqueue({
      payload: { tracking_number: 'GND-Q', repere_local: 'Bamako' } as NewDenonciation,
      localImageUri: null,
      queuedAt: new Date().toISOString(),
    });

    await deleteAccount();

    expect(await fetchDenonciations()).toHaveLength(0);
    expect(await queueLength()).toBe(0);
  });
});

describe('notifications (mode démo)', () => {
  it('retourne une notification de bienvenue et 0 non-lu', async () => {
    const list = await fetchNotifications('u');
    expect(list.length).toBeGreaterThanOrEqual(1);
    expect(list[0]).toHaveProperty('titre');
    expect(await countUnreadNotifications('u')).toBe(0);
  });

  it('persiste une notification personnalisée pour un utilisateur', async () => {
    await createNotification({
      userId: 'user-1',
      title: 'En attente de paiement',
      body: 'Votre demande d’immatriculation est bien reçue. Poursuivez le paiement pour finaliser votre dossier.',
      data: { type: 'immatriculation' },
    });

    const list = await fetchNotifications('user-1');
    expect(list.some((n) => n.titre === 'En attente de paiement')).toBe(true);
    expect(await countUnreadNotifications('user-1')).toBe(1);
  });
});

describe('getMediaSignedUrl', () => {
  it('retourne null pour une valeur absente', async () => {
    expect(await getMediaSignedUrl(null)).toBeNull();
    expect(await getMediaSignedUrl(undefined)).toBeNull();
    expect(await getMediaSignedUrl('')).toBeNull();
  });

  it('renvoie tel quel un URI local ou une URL http', async () => {
    expect(await getMediaSignedUrl('file:///photo.jpg')).toBe('file:///photo.jpg');
    expect(await getMediaSignedUrl('content://media/42')).toBe('content://media/42');
    expect(await getMediaSignedUrl('https://cdn.example/x.jpg')).toBe('https://cdn.example/x.jpg');
  });

  it('renvoie le chemin inchangé en mode démo', async () => {
    // En démo, pas de signature Supabase : le chemin sert directement de référence locale.
    expect(await getMediaSignedUrl('mock-id-1-123.jpg')).toBe('mock-id-1-123.jpg');
  });
});

describe('syncPendingReports (idempotence)', () => {
  const queued = (tracking: string): Parameters<typeof enqueue>[0] => ({
    payload: { tracking_number: tracking, repere_local: 'Bamako' } as NewDenonciation,
    localImageUri: null,
    queuedAt: new Date().toISOString(),
  });

  it('envoie les signalements en file et vide la file', async () => {
    await enqueue(queued('GND-Q1'));
    const result = await syncPendingReports();

    expect(result).toEqual({ sent: 1, remaining: 0 });
    expect(await queueLength()).toBe(0);
    const list = await fetchDenonciations();
    expect(list.map((r) => r.tracking_number)).toContain('GND-Q1');
  });

  it('ne crée pas de doublon si le même tracking_number est resynchronisé', async () => {
    // 1re synchro : insertion.
    await enqueue(queued('GND-DUP'));
    await syncPendingReports();

    // Le même signalement se retrouve à nouveau en file (ex. tentative précédente
    // ayant échoué après l'insert) : la 2e synchro doit le réutiliser, pas le recréer.
    await enqueue(queued('GND-DUP'));
    await syncPendingReports();

    const matches = (await fetchDenonciations()).filter((r) => r.tracking_number === 'GND-DUP');
    expect(matches).toHaveLength(1);
  });
});
