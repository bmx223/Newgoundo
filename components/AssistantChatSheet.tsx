import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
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
import { useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { radius, shadows, spacing, useTheme, Palette, Typography } from '../theme';
import { fetchActualites, findDenonciationByTracking } from '../lib/reportService';
import { CATEGORIES, GRAVITES, getCategory } from '../lib/categories';
import { EMERGENCY_NUMBERS } from '../lib/emergencyNumbers';
import { IMMAT_FEE_FCFA } from '../lib/immatriculationService';
import { useEmergency } from './EmergencyProvider';

const STATUS_LABEL: Record<string, string> = {
  'en cours': 'En cours de traitement',
  'traité avec succès': 'Traité avec succès',
  'rejeté': 'Rejeté',
};

const WELCOME_TEXT =
  "👋 Bonjour et bienvenue sur GOUNDO.\n\nJe suis l'assistant virtuel de la plateforme. Je peux déjà vous aider avec les actions ci-dessous. La conversation libre arrivera bientôt.\n\nComment puis-je vous aider ?";

interface ChatMessage {
  id: string;
  from: 'bot' | 'user';
  text: string;
}

let messageSeq = 0;
function nextId(from: 'bot' | 'user'): string {
  messageSeq += 1;
  return `${from}-${messageSeq}`;
}

export function AssistantChatSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const router = useRouter();
  const { open: openEmergency } = useEmergency();
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);
  const translateY = useRef(new Animated.Value(320)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const scrollRef = useRef<ScrollView>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([{ id: nextId('bot'), from: 'bot', text: WELCOME_TEXT }]);
  const [mode, setMode] = useState<'idle' | 'awaiting_tracking'>('idle');
  const [trackingInput, setTrackingInput] = useState('');
  const [loading, setLoading] = useState(false);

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
      // Repart d'une conversation neuve à chaque ouverture.
      setMessages([{ id: nextId('bot'), from: 'bot', text: WELCOME_TEXT }]);
      setMode('idle');
      setTrackingInput('');
      setLoading(false);
    }
  }, [opacity, translateY, visible]);

  useEffect(() => {
    scrollRef.current?.scrollToEnd({ animated: true });
  }, [messages, loading]);

  const appendBot = (text: string) => setMessages((prev) => [...prev, { id: nextId('bot'), from: 'bot', text }]);
  const appendUser = (text: string) => setMessages((prev) => [...prev, { id: nextId('user'), from: 'user', text }]);

  const handleEmergency = () => {
    appendBot("En cas de danger immédiat, n'attendez pas de réponse ici : appelez directement un service d'urgence. Ouverture du menu d'appel…");
    setTimeout(() => {
      onClose();
      openEmergency();
    }, 300);
  };

  const handleGeneralHelp = () => {
    const categoriesLine = CATEGORIES.map((c) => `${c.emoji} ${c.label}`).join(' · ');
    const gravitesLine = GRAVITES.map((g) => g.label).join(' · ');
    const urgencesLines = EMERGENCY_NUMBERS.map((n) => `${n.nom} : ${n.numero}`).join('\n');
    appendBot(
      `Voici les informations générales sur GOUNDO :\n\n` +
        `📋 Catégories de signalement : ${categoriesLine}\n` +
        `⚖️ Niveaux de gravité : ${gravitesLine}\n\n` +
        `🛵 Immatriculation moto/tricycle : ${IMMAT_FEE_FCFA.toLocaleString('fr-FR')} FCFA\n\n` +
        `🚨 Numéros d'urgence :\n${urgencesLines}`
    );
  };

  const handleReportRedirect = () => {
    appendBot("Je vous redirige vers le formulaire de signalement…");
    setTimeout(() => {
      onClose();
      router.push('/(tabs)/signaler');
    }, 400);
  };

  const handleTrackingRequest = () => {
    appendBot('Quel est le numéro de suivi de votre signalement ? (ex. DN-1723456789-123)');
    setMode('awaiting_tracking');
  };

  const handleNews = async () => {
    setLoading(true);
    try {
      const news = await fetchActualites();
      if (news.length === 0) {
        appendBot("Aucune actualité officielle n'est disponible pour le moment.");
        return;
      }
      const lines = news.slice(0, 3).map((a) => `• ${a.titre}`).join('\n');
      appendBot(`Dernières actualités officielles :\n${lines}\n\nConsultez l'onglet Actualités pour le détail.`);
    } catch {
      appendBot('Impossible de récupérer les actualités pour le moment. Réessayez plus tard.');
    } finally {
      setLoading(false);
    }
  };

  const quickActions = [
    { label: 'Urgence immédiate', icon: 'phone-alert' as const, onPress: handleEmergency, danger: true },
    { label: 'Aide générale', icon: 'help-circle-outline' as const, onPress: handleGeneralHelp },
    { label: 'Signaler un problème', icon: 'alert-circle-outline' as const, onPress: handleReportRedirect },
    { label: 'Suivi de dossier', icon: 'file-search-outline' as const, onPress: handleTrackingRequest },
    { label: 'Informations utiles', icon: 'information-outline' as const, onPress: handleNews },
  ];

  const handleQuickAction = (item: (typeof quickActions)[number]) => {
    if (loading) return;
    appendUser(item.label);
    item.onPress();
  };

  const submitTracking = async () => {
    const tracking = trackingInput.trim();
    if (!tracking || loading) return;
    appendUser(tracking);
    setTrackingInput('');
    setLoading(true);
    try {
      const report = await findDenonciationByTracking(tracking);
      if (!report) {
        appendBot(`Aucun signalement trouvé avec le numéro « ${tracking} ». Vérifiez le numéro reçu après l'envoi.`);
      } else {
        const statusLabel = STATUS_LABEL[report.status] ?? report.status;
        appendBot(
          `Signalement ${report.tracking_number}\nCatégorie : ${getCategory(report.categorie).label}\nStatut : ${statusLabel}`
        );
      }
    } catch {
      appendBot('Impossible de vérifier ce numéro pour le moment. Réessayez plus tard.');
    } finally {
      setLoading(false);
      setMode('idle');
    }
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
                <Text style={styles.subtitle}>Assistant guidé</Text>
              </View>
            </View>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Fermer l'assistant">
              <MaterialCommunityIcons name="close" size={20} color={colors.textMuted} />
            </Pressable>
          </View>

          <ScrollView
            ref={scrollRef}
            style={styles.messages}
            contentContainerStyle={styles.messagesContent}
            keyboardShouldPersistTaps="handled"
          >
            {messages.map((m) => (
              <View key={m.id} style={[styles.messageRow, m.from === 'user' && styles.messageRowUser]}>
                <View style={[styles.botBubble, m.from === 'user' && styles.userBubble]}>
                  <Text style={[styles.messageText, m.from === 'user' && styles.userMessageText]}>{m.text}</Text>
                </View>
              </View>
            ))}
            {loading && (
              <View style={styles.messageRow}>
                <View style={styles.botBubble}>
                  <ActivityIndicator size="small" color={colors.primary} />
                </View>
              </View>
            )}

            <View style={styles.suggestionsWrap}>
              <Text style={styles.suggestionsTitle}>Suggestions rapides</Text>
              <View style={styles.suggestionsRow}>
                {quickActions.map((item) => (
                  <Pressable
                    key={item.label}
                    style={[styles.suggestionChip, item.danger && styles.suggestionChipDanger]}
                    onPress={() => handleQuickAction(item)}
                    disabled={loading}
                  >
                    <MaterialCommunityIcons
                      name={item.icon}
                      size={15}
                      color={item.danger ? colors.danger : colors.primary}
                    />
                    <Text style={[styles.suggestionText, item.danger && styles.suggestionTextDanger]}>
                      {item.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </ScrollView>

          <View style={styles.inputWrap}>
            {mode === 'awaiting_tracking' ? (
              <View style={styles.inputBox}>
                <MaterialCommunityIcons name="pound" size={18} color={colors.primary} />
                <TextInput
                  style={styles.textInput}
                  placeholder="Numéro de suivi (ex. DN-...)"
                  placeholderTextColor={colors.textFaint}
                  value={trackingInput}
                  onChangeText={setTrackingInput}
                  onSubmitEditing={submitTracking}
                  autoCapitalize="characters"
                  returnKeyType="send"
                  editable={!loading}
                  accessibilityLabel="Numéro de suivi"
                />
                <Pressable
                  onPress={submitTracking}
                  disabled={loading || !trackingInput.trim()}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Envoyer le numéro de suivi"
                >
                  <MaterialCommunityIcons
                    name="send"
                    size={20}
                    color={trackingInput.trim() ? colors.primary : colors.textFaint}
                  />
                </Pressable>
              </View>
            ) : (
              <View style={styles.inputBox}>
                <MaterialCommunityIcons name="message-processing-outline" size={18} color={colors.primary} />
                <Text style={styles.inputHint}>Utilisez les suggestions ci-dessus pour commencer.</Text>
              </View>
            )}
            <Text style={styles.footerHint}>Assistant guidé · conversation libre bientôt disponible</Text>
          </View>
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
    messageRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: spacing.sm },
    messageRowUser: { justifyContent: 'flex-end' },
    botBubble: {
      maxWidth: '88%',
      backgroundColor: colors.primaryLight,
      borderRadius: radius.xl,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    userBubble: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    messageText: { fontSize: 14, lineHeight: 21, color: colors.primaryDark },
    userMessageText: { color: colors.white },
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
    suggestionChipDanger: { backgroundColor: colors.dangerLight, borderColor: colors.danger },
    suggestionTextDanger: { color: colors.danger },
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
    textInput: { fontSize: 14, color: colors.text, flex: 1, padding: 0 },
    footerHint: { fontSize: 11, color: colors.textFaint, marginTop: spacing.sm, textAlign: 'center' },
  });
