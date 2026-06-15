/**
 * GOUNDO — Palettes de couleurs (clair / sombre).
 * Les deux palettes partagent EXACTEMENT les mêmes clés.
 *
 * Convention des paires teinte/texte :
 *  - `xLight` = fond teinté discret (clair en mode clair, sombre en mode sombre)
 *  - `xDark`  = couleur de texte posée SUR `xLight` (foncée en clair, claire en sombre)
 *  - `x`      = couleur vive (boutons, icônes, états actifs)
 * Cette inversion préserve automatiquement les contrastes des paires existantes.
 */
export const lightColors = {
  primary: '#0B6E5F',
  primaryDark: '#085446',
  primaryLight: '#E6F2EF',
  secondary: '#0F9D58',
  secondaryLight: '#E7F6EE',

  danger: '#E53935',
  dangerDark: '#B71C1C',
  dangerLight: '#FDECEA',

  warning: '#F59E0B',
  warningDark: '#92400E',
  warningLight: '#FEF3C7',
  info: '#0EA5E9',
  infoLight: '#E0F2FE',
  success: '#10B981',
  successLight: '#D1FAE5',

  background: '#F8FAFC',
  surface: '#FFFFFF',
  text: '#1E293B',
  textMuted: '#64748B',
  textFaint: '#94A3B8',
  border: '#E2E8F0',
  borderStrong: '#CBD5E1',
  overlay: 'rgba(15, 23, 42, 0.55)',

  white: '#FFFFFF',
  black: '#0F172A',
} as const;

export type Palette = Record<keyof typeof lightColors, string>;

export const darkColors: Palette = {
  primary: '#2DD4BF',
  primaryDark: '#99F6E4',
  primaryLight: '#0C3A33',
  secondary: '#34D399',
  secondaryLight: '#0C3A2A',

  danger: '#F87171',
  dangerDark: '#FECACA',
  dangerLight: '#3F1D1C',

  warning: '#FBBF24',
  warningDark: '#FCD34D',
  warningLight: '#3A2C08',
  info: '#38BDF8',
  infoLight: '#0B2A3B',
  success: '#34D399',
  successLight: '#0C3A2A',

  background: '#0B1220',
  surface: '#1A2334',
  text: '#E8EEF6',
  textMuted: '#9FB0C3',
  textFaint: '#6B7C90',
  border: '#2A3548',
  borderStrong: '#3B4A60',
  overlay: 'rgba(0, 0, 0, 0.6)',

  white: '#FFFFFF',
  black: '#0F172A',
};

/** Palette par défaut (mode clair) — repli pour le code non encore thématisé. */
export const colors = lightColors;
export type ColorToken = keyof typeof lightColors;
