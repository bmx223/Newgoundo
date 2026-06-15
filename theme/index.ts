import { TextStyle, ViewStyle } from 'react-native';
import { colors, lightColors, darkColors, Palette } from './colors';

export { colors, lightColors, darkColors };
export type { Palette };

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

export type Typography = Record<'h1' | 'h2' | 'h3' | 'body' | 'caption' | 'label', TextStyle>;

/** Construit les styles typographiques pour une palette donnée. */
export function makeTypography(c: Palette): Typography {
  return {
    h1: { fontSize: 28, fontWeight: '800', color: c.text },
    h2: { fontSize: 22, fontWeight: '800', color: c.text },
    h3: { fontSize: 18, fontWeight: '700', color: c.text },
    body: { fontSize: 15, fontWeight: '500', color: c.text },
    caption: { fontSize: 13, fontWeight: '500', color: c.textMuted },
    label: { fontSize: 12, fontWeight: '700', color: c.textMuted },
  };
}

/** Typographie par défaut (mode clair) — repli pour le code non encore thématisé. */
export const typography = makeTypography(lightColors);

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

export { ThemeProvider, useTheme } from './ThemeProvider';
export type { ThemeMode } from './ThemeProvider';
