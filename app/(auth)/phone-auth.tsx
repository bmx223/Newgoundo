import React, { useState, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../../lib/supabase';
import { upsertProfile } from '../../lib/reportService';
import { registerForPushNotificationsAsync } from '../../lib/notifications';
import { validatePhone, validateEmail, validateOtp, normalizePhone } from '../../lib/validation';
import { useAuth } from '../../hooks/useAuth';
import { Button } from '../../components/ui/Button';
import { spacing, radius, useTheme, Palette, Typography } from '../../theme';

export default function PhoneAuthScreen() {
  const router = useRouter();
  const { refresh } = useAuth();
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);
  const [method, setMethod] = useState<'email' | 'phone'>('email');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [step, setStep] = useState<'input' | 'otp'>('input');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const handleSendOtp = async () => {
    const err = method === 'email' ? validateEmail(email) : validatePhone(phone);
    if (err) {
      setError(err);
      return;
    }
    setError('');
    setLoading(true);
    try {
      await AsyncStorage.removeItem('is_demo_mode');
      const { error } =
        method === 'email'
          ? await supabase.auth.signInWithOtp({ email: email.trim().toLowerCase() })
          : await supabase.auth.signInWithOtp({ phone: normalizePhone(phone) });
      if (error) throw error;
      setMessage(
        method === 'email'
          ? 'Un code de vérification a été envoyé à votre adresse e-mail.'
          : 'Le code de vérification a été envoyé par SMS.'
      );
      setStep('otp');
    } catch (err: any) {
      setError(err.message || "Une erreur est survenue lors de l'envoi du code.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    const err = validateOtp(otp);
    if (err) {
      setError(err);
      return;
    }
    setError('');
    setLoading(true);
    try {
      const { data, error } =
        method === 'email'
          ? await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: otp.trim(), type: 'email' })
          : await supabase.auth.verifyOtp({ phone: normalizePhone(phone), token: otp.trim(), type: 'sms' });
      if (error) throw error;

      const u = data.session?.user;
      if (u) {
        const pushToken = await registerForPushNotificationsAsync();
        await upsertProfile({
          id: u.id,
          phone_number: u.phone || (method === 'phone' ? normalizePhone(phone) : ''),
          push_token: pushToken,
        });
      }
      await AsyncStorage.removeItem('is_demo_mode');
      await refresh();
      router.replace('/(tabs)');
    } catch (err: any) {
      setError(err.message || 'Code incorrect ou expiré.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoMode = async () => {
    await AsyncStorage.setItem('is_demo_mode', 'true');
    await refresh();
    router.replace('/(tabs)');
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <TouchableOpacity onPress={() => router.back()} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Retour">
              <Text style={styles.backButtonText}>← Retour</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.content}>
            <Text style={styles.title}>Connexion</Text>
            <Text style={styles.subtitle}>
              {step === 'input'
                ? method === 'email'
                  ? 'Saisissez votre adresse e-mail pour vous connecter ou créer un compte.'
                  : 'Saisissez votre numéro de téléphone pour vous connecter ou créer un compte.'
                : `Saisissez le code à 6 chiffres reçu ${method === 'email' ? 'par e-mail.' : 'par SMS.'}`}
            </Text>

            {error ? <Text style={styles.errorText}>{error}</Text> : null}
            {message ? <Text style={styles.messageText}>{message}</Text> : null}

            {step === 'input' ? (
              <>
                <View style={styles.toggleRow}>
                  <TouchableOpacity
                    style={[styles.toggleBtn, method === 'email' && styles.toggleBtnActive]}
                    onPress={() => { setMethod('email'); setError(''); }}
                    disabled={loading}
                    accessibilityRole="button"
                    accessibilityState={{ selected: method === 'email' }}
                  >
                    <Text style={[styles.toggleText, method === 'email' && styles.toggleTextActive]}>E-mail</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.toggleBtn, method === 'phone' && styles.toggleBtnActive]}
                    onPress={() => { setMethod('phone'); setError(''); }}
                    disabled={loading}
                    accessibilityRole="button"
                    accessibilityState={{ selected: method === 'phone' }}
                  >
                    <Text style={[styles.toggleText, method === 'phone' && styles.toggleTextActive]}>Téléphone</Text>
                  </TouchableOpacity>
                </View>

                {method === 'email' ? (
                  <View style={styles.inputContainer}>
                    <Text style={styles.inputLabel}>Adresse e-mail</Text>
                    <TextInput
                      style={[styles.input, styles.emailInput]}
                      placeholder="vous@exemple.com"
                      placeholderTextColor={colors.textFaint}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoCorrect={false}
                      value={email}
                      onChangeText={setEmail}
                      editable={!loading}
                      accessibilityLabel="Adresse e-mail"
                    />
                  </View>
                ) : (
                  <View style={styles.inputContainer}>
                    <Text style={styles.inputLabel}>Numéro de téléphone</Text>
                    <View style={styles.phoneInputWrapper}>
                      <Text style={styles.prefixText}>🇲🇱 +223</Text>
                      <TextInput
                        style={styles.input}
                        placeholder="80 00 00 00"
                        placeholderTextColor={colors.textFaint}
                        keyboardType="phone-pad"
                        value={phone}
                        onChangeText={setPhone}
                        editable={!loading}
                        accessibilityLabel="Numéro de téléphone"
                      />
                    </View>
                  </View>
                )}
              </>
            ) : (
              <View style={styles.inputContainer}>
                <Text style={styles.inputLabel}>Code de vérification (OTP)</Text>
                <TextInput
                  style={[styles.input, styles.otpInput]}
                  placeholder="Code reçu par e-mail"
                  placeholderTextColor={colors.textFaint}
                  keyboardType="number-pad"
                  maxLength={10}
                  value={otp}
                  onChangeText={setOtp}
                  editable={!loading}
                  accessibilityLabel="Code de vérification"
                />
              </View>
            )}

            <Button
              label={step === 'input' ? 'Envoyer le code' : 'Confirmer'}
              onPress={step === 'input' ? handleSendOtp : handleVerifyOtp}
              loading={loading}
              style={{ marginTop: spacing.md }}
            />

            <TouchableOpacity style={styles.demoButton} activeOpacity={0.8} onPress={handleDemoMode} disabled={loading}>
              <Text style={styles.demoButtonText}>Accéder en Mode Démo (test rapide) →</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const makeStyles = (colors: Palette, typography: Typography) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  scrollContent: { flexGrow: 1, paddingHorizontal: spacing.xxl, paddingBottom: 40 },
  header: { paddingVertical: spacing.lg },
  backButton: { alignSelf: 'flex-start', paddingVertical: spacing.sm },
  backButtonText: { fontSize: 16, fontWeight: '600', color: colors.textMuted },
  content: { flex: 1, marginTop: spacing.xl },
  title: { ...typography.h1, marginBottom: spacing.sm },
  subtitle: { ...typography.body, color: colors.textMuted, lineHeight: 22, marginBottom: spacing.xxxl },
  errorText: {
    color: colors.dangerDark,
    backgroundColor: colors.dangerLight,
    padding: spacing.md,
    borderRadius: radius.md,
    fontSize: 14,
    fontWeight: '500',
    marginBottom: spacing.xl,
  },
  messageText: {
    color: colors.primaryDark,
    backgroundColor: colors.primaryLight,
    padding: spacing.md,
    borderRadius: radius.md,
    fontSize: 14,
    fontWeight: '500',
    marginBottom: spacing.xl,
  },
  toggleRow: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: 4,
    marginBottom: spacing.xl,
  },
  toggleBtn: { flex: 1, paddingVertical: spacing.md, borderRadius: radius.md, alignItems: 'center' },
  toggleBtnActive: { backgroundColor: colors.primary },
  toggleText: { fontSize: 14, fontWeight: '700', color: colors.textMuted },
  toggleTextActive: { color: colors.white },
  inputContainer: { marginBottom: spacing.xxl },
  inputLabel: { fontSize: 14, fontWeight: '600', color: colors.text, marginBottom: spacing.sm },
  emailInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.lg,
    height: 56,
  },
  phoneInputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.lg,
    height: 56,
  },
  prefixText: { fontSize: 16, fontWeight: '600', color: colors.text, marginRight: spacing.md },
  input: { flex: 1, fontSize: 16, color: colors.text, height: '100%' },
  otpInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.lg,
    height: 56,
    textAlign: 'center',
    fontSize: 20,
    letterSpacing: 8,
    fontWeight: '700',
  },
  demoButton: { paddingVertical: spacing.md, alignItems: 'center', marginTop: spacing.lg },
  demoButtonText: { color: colors.textMuted, fontSize: 14, fontWeight: '600', textDecorationLine: 'underline' },
});
