import 'react-native-url-polyfill/auto';
import { getRandomBytes } from 'expo-crypto';

const QR_PREFIX = 'goundo:vehicule:v1:';

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Token opaque pour l'accès QR d'un véhicule — 128 bits d'aléa cryptographique
 * (expo-crypto), pas `Math.random()` (PRNG non sûr, devinable). Le token étant
 * la seule protection depuis que la lecture est réservée aux agents (voir
 * supabase/functions/resolve-vehicule-qr), il doit résister à la devinette/
 * force brute. `Date.now()` reste en préfixe pour le tri/débogage uniquement,
 * il n'apporte aucune sécurité.
 */
export function createVehiculeQrToken(): string {
  const randomPart = toHex(getRandomBytes(16));
  return `veh_${Date.now()}_${randomPart}`;
}

export function buildVehiculeQrPayload(token: string): string {
  return `${QR_PREFIX}${token}`;
}

export function extractVehiculeQrToken(payload: string): string | null {
  if (!payload.startsWith(QR_PREFIX)) return null;
  return payload.slice(QR_PREFIX.length);
}

export function getVehiculeQrDisplayValue(payload: string): string {
  const token = extractVehiculeQrToken(payload);
  if (!token) return 'Accès restreint';
  return `QR sécurisé • ${token.slice(0, 8)}…`;
}
