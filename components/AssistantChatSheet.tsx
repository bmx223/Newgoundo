import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { radius, shadows, spacing, useTheme, Palette, Typography } from '../theme';

export function AssistantChatSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);
  const translateY = useRef(new Animated.Value(320)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.timing(translateY, { toValue: 0, duration: 240, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: true }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(translateY, { toValue: 320, duration: 220, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0, duration: 180, useNativeDriver: true }),
      ]).start();
      setToastMessage(null);
    }
  }, [opacity, translateY, visible]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 1800);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  const quickActions = [
    { label: 'Aide générale', icon: 'help-circle-outline' as const },
    { label: 'Signaler un problème', icon: 'alert-circle-outline' as const },
    { label: 'Suivi de dossier', icon: 'file-search-outline' as const },
    { label: 'Informations utiles', icon: 'information-outline' as const },
  ];

  const handleQuickAction = (label: string) => {
    setToastMessage('Cette fonctionnalité sera disponible prochainement.');
  };

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Animated.View
          style={[styles.sheet, { backgroundColor: colors.surface, opacity, transform: [{ translateY }] }]}
        >
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <View style={styles.avatar}>
                <MaterialCommunityIcons name="robot-happy-outline" size={22} color={colors.white} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>Assistant virtuel GOUNDO</Text>
                <Text style={styles.subtitle}>Bientôt disponible</Text>
              </View>
            </View>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Fermer l'assistant">
              <MaterialCommunityIcons name="close" size={20} color={colors.textMuted} />
            </Pressable>
          </View>

          <ScrollView
            style={styles.messages}
            contentContainerStyle={styles.messagesContent}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.messageRow}>
              <View style={styles.botBubble}>
                <Text style={styles.messageText}>
                  {'👋 Bonjour et bienvenue sur GOUNDO.\n\nJe suis l\'assistant virtuel de la plateforme.\nLe service de conversation assistée est actuellement en cours de développement et n\'est pas encore disponible.\nTrès prochainement, je pourrai répondre à vos questions, vous orienter dans les services disponibles et vous accompagner dans vos démarches.\n\nMerci de votre compréhension.'}
                </Text>
              </View>
            </View>

            <View style={styles.suggestionsWrap}>
              <Text style={styles.suggestionsTitle}>Suggestions rapides</Text>
              <View style={styles.suggestionsRow}>
                {quickActions.map((item) => (
                  <Pressable key={item.label} style={styles.suggestionChip} onPress={() => handleQuickAction(item.label)}>
                    <MaterialCommunityIcons name={item.icon} size={15} color={colors.primary} />
                    <Text style={styles.suggestionText}>{item.label}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </ScrollView>

          <View style={styles.inputWrap}>
            <View style={styles.inputBox}>
              <MaterialCommunityIcons name="message-processing-outline" size={18} color={colors.primary} />
              <Text style={styles.inputHint}>Le chat sera bientôt disponible…</Text>
            </View>
            <Text style={styles.footerHint}>Assistant support · bientôt en ligne</Text>
          </View>

          {toastMessage ? (
            <View style={styles.toast}>
              <Text style={styles.toastText}>{toastMessage}</Text>
            </View>
          ) : null}
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

const makeStyles = (colors: Palette, typography: Typography) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: 'rgba(8, 15, 24, 0.42)',
    },
    sheet: {
      borderTopLeftRadius: radius.xxl,
      borderTopRightRadius: radius.xxl,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.sm,
      paddingBottom: Platform.OS === 'ios' ? spacing.xl : spacing.lg,
      maxHeight: '82%',
      ...shadows.lg,
    },
    handle: {
      width: 44,
      height: 5,
      borderRadius: 999,
      backgroundColor: colors.border,
      alignSelf: 'center',
      marginBottom: spacing.md,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingBottom: spacing.md,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    headerLeft: { flexDirection: 'row', alignItems: 'center', flex: 1 },
    avatar: {
      width: 42,
      height: 42,
      borderRadius: 21,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: spacing.md,
    },
    title: { ...typography.h3, fontSize: 16, color: colors.text },
    subtitle: { ...typography.caption, color: colors.textFaint, marginTop: 2 },
    messages: { maxHeight: 360, marginTop: spacing.md },
    messagesContent: { paddingBottom: spacing.md },
    messageRow: { flexDirection: 'row', alignItems: 'flex-start' },
    botBubble: {
      maxWidth: '88%',
      backgroundColor: colors.primaryLight,
      borderRadius: radius.xl,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    messageText: { fontSize: 14, lineHeight: 21, color: colors.primaryDark },
    suggestionsWrap: { marginTop: spacing.lg },
    suggestionsTitle: { fontSize: 12, fontWeight: '700', color: colors.textMuted, marginBottom: spacing.sm, textTransform: 'uppercase', letterSpacing: 0.4 },
    suggestionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    suggestionChip: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      gap: 6,
    },
    suggestionText: { fontSize: 12, fontWeight: '600', color: colors.text },
    inputWrap: { marginTop: spacing.md },
    inputBox: {
      flexDirection: 'row',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.xl,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
      backgroundColor: colors.background,
      gap: spacing.sm,
    },
    inputHint: { fontSize: 13, color: colors.textMuted, flex: 1 },
    footerHint: { fontSize: 11, color: colors.textFaint, marginTop: spacing.sm, textAlign: 'center' },
    toast: {
      position: 'absolute',
      left: spacing.lg,
      right: spacing.lg,
      bottom: 86,
      backgroundColor: colors.primary,
      borderRadius: radius.xl,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
      ...shadows.sm,
    },
    toastText: { color: colors.white, fontSize: 13, fontWeight: '600', textAlign: 'center' },
  });
