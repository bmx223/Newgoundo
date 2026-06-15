import React, { createContext, useCallback, useContext, useMemo, useState, ReactNode } from 'react';
import { Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EMERGENCY_NUMBERS } from '../lib/emergencyNumbers';
import { radius, shadows, spacing, useTheme, Palette } from '../theme';

interface EmergencyContextValue {
  /** Ouvre le menu des numéros d'urgence. */
  open: () => void;
}

const EmergencyContext = createContext<EmergencyContextValue | undefined>(undefined);

/**
 * Fournit un menu d'appel d'urgence partagé : tout bouton « SOS » l'ouvre via
 * `useEmergency().open()`, et l'utilisateur choisit le service à appeler.
 */
export function EmergencyProvider({ children }: { children: ReactNode }) {
  const [visible, setVisible] = useState(false);
  const open = useCallback(() => setVisible(true), []);
  const close = useCallback(() => setVisible(false), []);
  const value = useMemo(() => ({ open }), [open]);

  return (
    <EmergencyContext.Provider value={value}>
      {children}
      <EmergencyModal visible={visible} onClose={close} />
    </EmergencyContext.Provider>
  );
}

export function useEmergency(): EmergencyContextValue {
  const ctx = useContext(EmergencyContext);
  if (!ctx) throw new Error('useEmergency doit être utilisé à l’intérieur d’un EmergencyProvider.');
  return ctx;
}

function EmergencyModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const call = (numero: string) => {
    onClose();
    Linking.openURL(`tel:${numero}`).catch(() => {});
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Fermer" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.lg }]}>
        <View style={styles.handle} />
        <Text style={styles.title}>Numéros d'urgence</Text>
        <Text style={styles.subtitle}>Choisissez le service à appeler.</Text>

        {EMERGENCY_NUMBERS.map((item) => (
          <Pressable
            key={item.numero}
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            onPress={() => call(item.numero)}
            accessibilityRole="button"
            accessibilityLabel={`Appeler ${item.nom}, ${item.numero}`}
          >
            <Text style={styles.rowEmoji}>{item.emoji}</Text>
            <View style={styles.rowText}>
              <Text style={styles.rowName}>{item.nom}</Text>
              <Text style={styles.rowDesc}>{item.description}</Text>
            </View>
            <View style={styles.callPill}>
              <Text style={styles.callNumber}>{item.numero}</Text>
              <Text style={styles.callIcon}>📞</Text>
            </View>
          </Pressable>
        ))}

        <Pressable style={styles.cancel} onPress={onClose} accessibilityRole="button" accessibilityLabel="Annuler">
          <Text style={styles.cancelText}>Annuler</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: colors.overlay },
    sheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: radius.xxl,
      borderTopRightRadius: radius.xxl,
      paddingHorizontal: spacing.xl,
      paddingTop: spacing.md,
      ...shadows.lg,
    },
    handle: {
      alignSelf: 'center',
      width: 40,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.borderStrong,
      marginBottom: spacing.lg,
    },
    title: { fontSize: 20, fontWeight: '800', color: colors.text, textAlign: 'center' },
    subtitle: { fontSize: 13, color: colors.textMuted, textAlign: 'center', marginTop: 4, marginBottom: spacing.lg },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.lg,
      padding: spacing.md,
      marginBottom: spacing.md,
    },
    rowPressed: { opacity: 0.85, transform: [{ scale: 0.99 }] },
    rowEmoji: { fontSize: 26 },
    rowText: { flex: 1 },
    rowName: { fontSize: 15, fontWeight: '700', color: colors.text },
    rowDesc: { fontSize: 12, color: colors.textMuted, marginTop: 2, lineHeight: 16 },
    callPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.danger,
      borderRadius: radius.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    callNumber: { color: colors.white, fontWeight: '800', fontSize: 15 },
    callIcon: { fontSize: 13 },
    cancel: { alignItems: 'center', paddingVertical: spacing.md, marginTop: spacing.xs },
    cancelText: { fontSize: 15, fontWeight: '700', color: colors.textMuted },
  });
