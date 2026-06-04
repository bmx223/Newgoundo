import { TextStyle, ViewStyle } from 'react-native';
import { colors } from './colors';

export { colors };

/** Échelle d'espacement (multiples de 4). */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

/** Rayons de bordure. */
export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  pill: 999,
} as const;

/** Styles typographiques réutilisables. */
export const typography = {
  h1: { fontSize: 28, fontWeight: '800', color: colors.text } as TextStyle,
  h2: { fontSize: 22, fontWeight: '800', color: colors.text } as TextStyle,
  h3: { fontSize: 18, fontWeight: '700', color: colors.text } as TextStyle,
  body: { fontSize: 15, fontWeight: '500', color: colors.text } as TextStyle,
  caption: { fontSize: 13, fontWeight: '500', color: colors.textMuted } as TextStyle,
  label: { fontSize: 12, fontWeight: '700', color: colors.textMuted } as TextStyle,
} as const;

/** Ombres cohérentes (cross-platform). */
export const shadows: Record<'sm' | 'md' | 'lg', ViewStyle> = {
  sm: {
    shadowColor: colors.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  md: {
    shadowColor: colors.black,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 14,
    elevation: 4,
  },
  lg: {
    shadowColor: colors.black,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.12,
    shadowRadius: 24,
    elevation: 8,
  },
};
