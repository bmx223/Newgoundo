/**
 * Validation & assainissement des entrées utilisateur.
 * Centralisé pour éviter la duplication et garantir une UX cohérente.
 */

export const PHONE_MIN_DIGITS = 8;
export const DESCRIPTION_MIN = 10;
export const DESCRIPTION_MAX = 1000;

// Caractères de contrôle (U+0000–U+001F et U+007F) construits sans octet littéral.
const CONTROL_CHARS = new RegExp('[\\u0000-\\u001F\\u007F]', 'g');

/** Retire les caractères de contrôle et limite la longueur. */
export function sanitizeText(input: string, max = DESCRIPTION_MAX): string {
  return input.replace(CONTROL_CHARS, '').trim().slice(0, max);
}

/** Normalise un numéro malien vers le format E.164 (+223XXXXXXXX). */
export function normalizePhone(raw: string): string {
  const cleaned = raw.replace(/[^\d+]/g, '');
  if (cleaned.startsWith('+')) return cleaned;
  return `+223${cleaned}`;
}

export function validatePhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < PHONE_MIN_DIGITS) {
    return 'Numéro de téléphone invalide.';
  }
  return null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(raw: string): string | null {
  if (!EMAIL_RE.test(raw.trim())) {
    return 'Adresse e-mail invalide.';
  }
  return null;
}

export function validateOtp(otp: string): string | null {
  if (!/^\d{4,10}$/.test(otp.trim())) {
    return 'Le code doit contenir 4 à 10 chiffres.';
  }
  return null;
}

export function validateDescription(description: string): string | null {
  const value = description.trim();
  if (value.length < DESCRIPTION_MIN) {
    return `La description doit contenir au moins ${DESCRIPTION_MIN} caractères.`;
  }
  if (value.length > DESCRIPTION_MAX) {
    return `La description ne peut pas dépasser ${DESCRIPTION_MAX} caractères.`;
  }
  return null;
}
