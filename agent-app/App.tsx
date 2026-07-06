import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  View,
  Button,
  Alert,
  TouchableOpacity,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import { buildResolveVehiculeQrUrl } from './edgeFunction';

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined); // undefined = chargement initial
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [step, setStep] = useState<'email' | 'otp'>('email');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authMessage, setAuthMessage] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const handleSendOtp = async () => {
    if (!email.trim()) {
      setAuthError('Adresse e-mail requise.');
      return;
    }
    setAuthError(null);
    setAuthLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({ email: email.trim().toLowerCase() });
      if (error) throw error;
      setAuthMessage('Un code de vérification a été envoyé à cette adresse.');
      setStep('otp');
    } catch (e: any) {
      setAuthError(e?.message || "Impossible d'envoyer le code.");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (!otp.trim()) {
      setAuthError('Code de vérification requis.');
      return;
    }
    setAuthError(null);
    setAuthLoading(true);
    try {
      const { error } = await supabase.auth.verifyOtp({
        email: email.trim().toLowerCase(),
        token: otp.trim(),
        type: 'email',
      });
      if (error) throw error;
    } catch (e: any) {
      setAuthError(e?.message || 'Code incorrect ou expiré.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setEmail('');
    setOtp('');
    setStep('email');
    setAuthMessage(null);
  };

  if (session === undefined) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  if (!session) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>GOUNDO — Accès agent</Text>
        <Text style={styles.hint}>Réservé aux agents de contrôle habilités.</Text>

        {authError ? <Text style={styles.error}>{authError}</Text> : null}
        {authMessage ? <Text style={styles.message}>{authMessage}</Text> : null}

        {step === 'email' ? (
          <>
            <TextInput
              style={styles.input}
              placeholder="votre.email@exemple.com"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
              editable={!authLoading}
            />
            <TouchableOpacity style={styles.button} onPress={handleSendOtp} disabled={authLoading}>
              <Text style={styles.buttonText}>{authLoading ? 'Envoi…' : 'Envoyer le code'}</Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <TextInput
              style={styles.input}
              placeholder="Code reçu par e-mail"
              keyboardType="number-pad"
              value={otp}
              onChangeText={setOtp}
              editable={!authLoading}
            />
            <TouchableOpacity style={styles.button} onPress={handleVerifyOtp} disabled={authLoading}>
              <Text style={styles.buttonText}>{authLoading ? 'Vérification…' : 'Confirmer'}</Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    );
  }

  return <Scanner accessToken={session.access_token} onSignOut={handleSignOut} />;
}

function Scanner({ accessToken, onSignOut }: { accessToken: string; onSignOut: () => void }) {
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!permission) return;
    if (!permission.granted) {
      requestPermission();
    }
  }, [permission, requestPermission]);

  const handleBarCodeScanned = async ({ data }: { data: string }) => {
    if (scanned || loading) return;
    setScanned(true);
    setLoading(true);
    setErrorMessage(null);

    try {
      const endpoint = buildResolveVehiculeQrUrl(process.env.EXPO_PUBLIC_SUPABASE_URL);
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ payload: data }),
      });

      const json = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(json.error || 'Échec de la résolution');
      if (!json.vehicule) throw new Error('Aucun véhicule trouvé pour ce QR');
      setResult(json.vehicule);
      if (json.vehicule.vole) {
        Alert.alert(
          '⚠️ VÉHICULE DÉCLARÉ VOLÉ',
          `Ce véhicule fait l'objet d'un signalement de vol${
            json.vehicule.vol_tracking ? ` (n° ${json.vehicule.vol_tracking})` : ''
          }. Ne laissez pas repartir le porteur du QR sans vérification.`
        );
      }
    } catch (e: any) {
      const message = e?.message || 'Impossible de lire le QR';
      setErrorMessage(message);
      Alert.alert('Erreur', message);
      setScanned(false);
    } finally {
      setLoading(false);
    }
  };

  const resetScan = () => {
    setScanned(false);
    setLoading(false);
    setResult(null);
    setErrorMessage(null);
  };

  if (!permission) {
    return <View style={styles.center}><Text>Initialisation...</Text></View>;
  }

  if (!permission.granted) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>Autorisation caméra requise</Text>
        <Button title="Autoriser" onPress={requestPermission} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <CameraView
        style={styles.camera}
        facing="back"
        onBarcodeScanned={handleBarCodeScanned}
      />
      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.title}>Scanner QR véhicule</Text>
          <TouchableOpacity onPress={onSignOut}>
            <Text style={styles.signOut}>Se déconnecter</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.hint}>
          {loading ? 'Analyse en cours...' : 'Pointez la caméra vers le QR du véhicule.'}
        </Text>
      </View>

      <Modal visible={!!result || !!errorMessage} transparent animationType="fade" onRequestClose={resetScan}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            {result ? (
              <>
                {result.vole ? (
                  <View style={styles.stolenBanner}>
                    <Text style={styles.stolenTitle}>⚠️ VÉHICULE DÉCLARÉ VOLÉ</Text>
                    {result.date_vol ? <Text style={styles.stolenLine}>Date du vol : {result.date_vol}</Text> : null}
                    {result.vol_tracking ? (
                      <Text style={styles.stolenLine}>N° de suivi : {result.vol_tracking}</Text>
                    ) : null}
                  </View>
                ) : null}
                <Text style={styles.modalTitle}>Véhicule trouvé</Text>
                <View style={styles.infoGrid}>
                  <InfoRow label="Type" value={result.type_vehicule} />
                  <InfoRow label="Marque" value={result.marque} />
                  <InfoRow label="Modèle" value={result.modele} />
                  <InfoRow label="Châssis" value={result.numero_chassis} />
                  <InfoRow label="Plaque" value={result.numero_immatriculation} />
                  <InfoRow label="Propriétaire" value={result.numero_proprietaire} last />
                </View>
              </>
            ) : (
              <>
                <Text style={styles.modalTitleError}>Erreur</Text>
                <Text style={styles.error}>{errorMessage}</Text>
              </>
            )}
            <TouchableOpacity style={styles.modalButton} onPress={resetScan}>
              <Text style={styles.buttonText}>{result ? 'Scanner à nouveau' : 'Réessayer'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function InfoRow({ label, value, last }: { label: string; value?: string | null; last?: boolean }) {
  return (
    <View style={[styles.infoRow, last && styles.infoRowLast]}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value || '—'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 12 },
  camera: { flex: 1 },
  panel: { padding: 16, backgroundColor: 'white' },
  panelHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  title: { fontSize: 18, fontWeight: '700' },
  hint: { color: '#666' },
  error: { color: '#b91c1c', marginBottom: 8, fontSize: 15, textAlign: 'center' },
  message: { color: '#0f766e', marginBottom: 8, textAlign: 'center' },
  signOut: { color: '#b91c1c', fontWeight: '600', fontSize: 13 },
  button: { marginTop: 12, backgroundColor: '#0f766e', paddingVertical: 10, borderRadius: 8, alignItems: 'center' },
  buttonText: { color: 'white', fontWeight: '700', fontSize: 16 },

  // Popup de résultat (bien cadré, plus lisible que l'ancien panneau bas de caméra).
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: 'white',
    borderRadius: 16,
    padding: 20,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  modalTitle: { fontSize: 20, fontWeight: '800', color: '#0f766e', textAlign: 'center', marginBottom: 14 },
  modalTitleError: { fontSize: 20, fontWeight: '800', color: '#b91c1c', textAlign: 'center', marginBottom: 10 },
  modalButton: {
    marginTop: 20,
    backgroundColor: '#0f766e',
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
  },
  infoGrid: { borderTopWidth: 1, borderTopColor: '#eee' },
  infoRow: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#eee' },
  infoRowLast: { borderBottomWidth: 0 },
  infoLabel: { fontSize: 11, fontWeight: '700', color: '#888', textTransform: 'uppercase', letterSpacing: 0.5 },
  infoValue: { fontSize: 17, fontWeight: '600', color: '#111', marginTop: 2 },
  stolenBanner: {
    backgroundColor: '#b91c1c',
    borderRadius: 10,
    padding: 14,
    marginBottom: 16,
  },
  stolenTitle: { color: 'white', fontWeight: '800', fontSize: 17, marginBottom: 4, textAlign: 'center' },
  stolenLine: { color: 'white', fontSize: 13, textAlign: 'center' },
  input: {
    width: '100%',
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
  },
});
