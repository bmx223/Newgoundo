/**
 * Rappels locaux d'expiration de la vignette (expo-notifications).
 *
 * À l'enregistrement/modification d'un véhicule, on planifie des notifications
 * locales à J-7 et J-1 de la date d'expiration (à 9 h). Les identifiants sont
 * mémorisés par véhicule pour pouvoir les annuler/replanifier proprement.
 * Tolérant aux erreurs (Expo Go, permissions refusées) : ne bloque jamais le flux.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';

const REMINDERS_KEY = '@vignette_reminders';
/** Nombre de jours avant l'expiration où l'on alerte l'utilisateur. */
const REMINDER_OFFSETS_DAYS = [7, 1];
const REMINDER_HOUR = 9;

type ReminderMap = Record<string, string[]>;

async function readMap(): Promise<ReminderMap> {
  try {
    const raw = await AsyncStorage.getItem(REMINDERS_KEY);
    return raw ? (JSON.parse(raw) as ReminderMap) : {};
  } catch {
    return {};
  }
}

async function writeMap(map: ReminderMap): Promise<void> {
  try {
    await AsyncStorage.setItem(REMINDERS_KEY, JSON.stringify(map));
  } catch {
    // silencieux
  }
}

/** Annule tous les rappels planifiés pour un véhicule. */
export async function cancelVignetteReminders(vehiculeId: string): Promise<void> {
  try {
    const map = await readMap();
    const ids = map[vehiculeId] ?? [];
    await Promise.all(ids.map((id) => Notifications.cancelScheduledNotificationAsync(id).catch(() => {})));
    delete map[vehiculeId];
    await writeMap(map);
  } catch {
    // silencieux
  }
}

/**
 * (Re)planifie les rappels pour un véhicule. Remplace les rappels existants.
 * `isoDate` au format 'YYYY-MM-DD'. Les échéances déjà passées sont ignorées.
 */
export async function scheduleVignetteReminder(
  vehiculeId: string,
  label: string,
  isoDate: string
): Promise<void> {
  try {
    await cancelVignetteReminders(vehiculeId);

    const expiry = new Date(`${isoDate}T00:00:00`);
    if (Number.isNaN(expiry.getTime())) return;

    const ids: string[] = [];
    for (const offset of REMINDER_OFFSETS_DAYS) {
      const when = new Date(expiry);
      when.setDate(when.getDate() - offset);
      when.setHours(REMINDER_HOUR, 0, 0, 0);
      if (when.getTime() <= Date.now()) continue; // échéance passée

      const id = await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Vignette à renouveler',
          body:
            offset === 1
              ? `La vignette de votre ${label} expire demain.`
              : `La vignette de votre ${label} expire dans ${offset} jours.`,
          data: { vehiculeId, type: 'vignette_reminder' },
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when },
      });
      ids.push(id);
    }

    if (ids.length) {
      const map = await readMap();
      map[vehiculeId] = ids;
      await writeMap(map);
    }
  } catch {
    // silencieux : un rappel manqué ne doit jamais bloquer l'enregistrement
  }
}
