/**
 * Stockage persistant des médias mis en file d'attente hors-ligne.
 *
 * Les URI fournis par la caméra / le micro pointent vers le cache, qui peut être
 * purgé par le système avant la resynchronisation réseau. On copie donc le fichier
 * dans le répertoire « document » (persistant) au moment de la mise en file, puis on
 * le supprime une fois l'envoi confirmé.
 *
 * Le module natif `expo-file-system` est chargé paresseusement : ces fonctions ne
 * sont jamais appelées dans l'environnement de test (Jest), on évite ainsi
 * d'initialiser le module natif hors d'un contexte React Native.
 */
type FileSystemModule = typeof import('expo-file-system');

let cached: FileSystemModule | null = null;
function fs(): FileSystemModule {
  if (!cached) cached = require('expo-file-system');
  return cached!;
}

const QUEUE_DIRNAME = 'offline-queue';

/** Extension (avec le point) déduite d'un URI, ou `fallback` si introuvable. */
function extensionOf(uri: string, fallback: string): string {
  const match = /\.([a-zA-Z0-9]{1,5})(?:[?#].*)?$/.exec(uri);
  return match ? `.${match[1].toLowerCase()}` : fallback;
}

/**
 * Copie un média (URI de cache) vers le stockage persistant et renvoie le nouvel URI.
 * En cas d'échec, renvoie l'URI d'origine : dégradation gracieuse, on ne perd jamais
 * le signalement même si la copie échoue.
 */
export function persistQueuedMedia(uri: string, fallbackExt = '.jpg'): string {
  try {
    const { File, Directory, Paths } = fs();
    const dir = new Directory(Paths.document, QUEUE_DIRNAME);
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
    const name = `${Date.now()}-${Math.floor(Math.random() * 1e9)}${extensionOf(uri, fallbackExt)}`;
    const dest = new File(dir, name);
    new File(uri).copy(dest);
    return dest.uri;
  } catch {
    return uri;
  }
}

/** Supprime un fichier persistant de la file (après envoi réussi). Sans effet si absent. */
export function removeQueuedMedia(uri?: string | null): void {
  if (!uri) return;
  try {
    const { File } = fs();
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // silencieux : le nettoyage ne doit jamais bloquer le flux principal
  }
}
