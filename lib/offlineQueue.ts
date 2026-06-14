import AsyncStorage from '@react-native-async-storage/async-storage';
import type { NewDenonciation } from './reportService';

/**
 * File d'attente hors-ligne des signalements.
 * Les signalements créés sans connexion sont stockés localement puis
 * synchronisés automatiquement au retour du réseau.
 */
const QUEUE_KEY = '@pending_denonciations';

export interface QueuedDenonciation {
  payload: NewDenonciation;
  localImageUri?: string | null;
  localAudioUri?: string | null;
  queuedAt: string;
}

export async function getQueue(): Promise<QueuedDenonciation[]> {
  try {
    const raw = await AsyncStorage.getItem(QUEUE_KEY);
    return raw ? (JSON.parse(raw) as QueuedDenonciation[]) : [];
  } catch {
    return [];
  }
}

export async function enqueue(item: QueuedDenonciation): Promise<void> {
  const queue = await getQueue();
  queue.push(item);
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
}

export async function clearQueue(): Promise<void> {
  await AsyncStorage.removeItem(QUEUE_KEY);
}

export async function queueLength(): Promise<number> {
  return (await getQueue()).length;
}

/**
 * Tente d'envoyer chaque élément en attente via `processor`.
 * Les éléments traités avec succès sont retirés ; les autres restent en file.
 */
export async function flushQueue(
  processor: (item: QueuedDenonciation) => Promise<void>
): Promise<{ sent: number; remaining: number }> {
  const queue = await getQueue();
  if (queue.length === 0) return { sent: 0, remaining: 0 };

  const remaining: QueuedDenonciation[] = [];
  let sent = 0;

  for (const item of queue) {
    try {
      await processor(item);
      sent += 1;
    } catch {
      remaining.push(item);
    }
  }

  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(remaining));
  return { sent, remaining: remaining.length };
}
