/**
 * GOUNDO — Palette de couleurs centralisée.
 * Une seule source de vérité pour toute l'application.
 */
export const colors = {
  // Marque
  primary: '#0B6E5F',
  primaryDark: '#085446',
  primaryLight: '#E6F2EF',
  secondary: '#0F9D58',
  secondaryLight: '#E7F6EE',

  // Urgence / SOS
  danger: '#E53935',
  dangerDark: '#B71C1C',
  dangerLight: '#FDECEA',

  // Statuts
  warning: '#F59E0B',
  warningLight: '#FEF3C7',
  info: '#0EA5E9',
  infoLight: '#E0F2FE',
  success: '#10B981',
  successLight: '#D1FAE5',

  // Neutres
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

export type ColorToken = keyof typeof colors;
