import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  getQueue,
  enqueue,
  clearQueue,
  queueLength,
  flushQueue,
  QueuedDenonciation,
} from '../lib/offlineQueue';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

const makeItem = (tracking: string): QueuedDenonciation => ({
  payload: {
    tracking_number: tracking,
    repere_local: 'Bamako',
  } as QueuedDenonciation['payload'],
  localImageUri: null,
  queuedAt: new Date().toISOString(),
});

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe('getQueue', () => {
  it('retourne une file vide quand rien n\'est stocké', async () => {
    expect(await getQueue()).toEqual([]);
  });

  it('retourne une file vide si le contenu stocké est corrompu', async () => {
    await AsyncStorage.setItem('@pending_denonciations', '{pas du json');
    expect(await getQueue()).toEqual([]);
  });
});

describe('enqueue / queueLength', () => {
  it('ajoute des éléments en conservant l\'ordre d\'insertion', async () => {
    await enqueue(makeItem('A'));
    await enqueue(makeItem('B'));

    const queue = await getQueue();
    expect(queue).toHaveLength(2);
    expect(queue.map((i) => i.payload.tracking_number)).toEqual(['A', 'B']);
    expect(await queueLength()).toBe(2);
  });
});

describe('clearQueue', () => {
  it('vide entièrement la file', async () => {
    await enqueue(makeItem('A'));
    await clearQueue();
    expect(await queueLength()).toBe(0);
  });
});

describe('flushQueue', () => {
  it('ne fait rien sur une file vide', async () => {
    const processor = jest.fn();
    const result = await flushQueue(processor);
    expect(result).toEqual({ sent: 0, remaining: 0 });
    expect(processor).not.toHaveBeenCalled();
  });

  it('retire les éléments traités avec succès', async () => {
    await enqueue(makeItem('A'));
    await enqueue(makeItem('B'));

    const result = await flushQueue(async () => {});

    expect(result).toEqual({ sent: 2, remaining: 0 });
    expect(await queueLength()).toBe(0);
  });

  it('conserve les éléments dont le traitement échoue', async () => {
    await enqueue(makeItem('A'));
    await enqueue(makeItem('B'));

    // Échoue uniquement pour B
    const result = await flushQueue(async (item) => {
      if (item.payload.tracking_number === 'B') throw new Error('réseau');
    });

    expect(result).toEqual({ sent: 1, remaining: 1 });
    const queue = await getQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0].payload.tracking_number).toBe('B');
  });
});
