import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  ViewStyle,
  TextStyle,
} from 'react-native';
import { radius, shadows, useTheme, Palette } from '../../theme';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';
type Size = 'md' | 'lg';

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  /** Texte affiché à côté du spinner pendant `loading` (ex. « Analyse des documents… »). Si absent, seul le spinner s'affiche. */
  loadingLabel?: string;
  disabled?: boolean;
  style?: ViewStyle;
  accessibilityHint?: string;
}

const bgFor = (c: Palette): Record<Variant, string> => ({
  primary: c.primary,
  secondary: c.secondary,
  danger: c.danger,
  ghost: 'transparent',
});

const fgFor = (c: Palette): Record<Variant, string> => ({
  primary: c.white,
  secondary: c.white,
  danger: c.white,
  ghost: c.primary,
});

export const Button: React.FC<ButtonProps> = ({
  label,
  onPress,
  variant = 'primary',
  size = 'lg',
  loading = false,
  loadingLabel,
  disabled = false,
  style,
  accessibilityHint,
}) => {
  const { colors } = useTheme();
  const bg = bgFor(colors);
  const fg = fgFor(colors);
  const isDisabled = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={loading && loadingLabel ? loadingLabel : label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={({ pressed }) => [
        styles.base,
        size === 'lg' ? styles.lg : styles.md,
        { backgroundColor: bg[variant] },
        variant !== 'ghost' && shadows.sm,
        variant === 'ghost' && { borderWidth: 1.5, borderColor: colors.primary },
        pressed && !isDisabled && styles.pressed,
        isDisabled && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <>
          <ActivityIndicator color={fg[variant]} />
          {loadingLabel ? (
            <Text style={[styles.label, styles.loadingLabel, { color: fg[variant] } as TextStyle]} numberOfLines={1}>
              {loadingLabel}
            </Text>
          ) : null}
        </>
      ) : (
        <Text style={[styles.label, { color: fg[variant] } as TextStyle]}>{label}</Text>
      )}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
  },
  md: { height: 48, paddingHorizontal: 20 },
  lg: { height: 56, paddingHorizontal: 24 },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  disabled: { opacity: 0.5 },
  label: { fontSize: 16, fontWeight: '700', letterSpacing: 0.3 },
  loadingLabel: { marginLeft: 10 },
});
