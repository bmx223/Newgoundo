/**
 * Demande d'immatriculation (motos / tricycles) — Bamako.
 * Formulaire épuré et mobile : infos du demandeur + documents. Le citoyen
 * choisit sa pièce d'identité (carte biométrique recto+verso+NINA, passeport
 * une page, ou permis de conduire recto+verso) — champs et photos demandés
 * adaptés en conséquence — puis certificat de résidence, justificatif de
 * propriété, DMC remplie et signée. Validation stricte des fichiers
 * (PDF/PNG/JPG, ≤ 5 Mo).
 */
import React, { useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, View, TextInput, TouchableOpacity, ScrollView, ActivityIndicator, Alert, Platform, Linking, Modal } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { Button } from '../../components/ui/Button';
import { OfficialHeader } from '../../components/OfficialHeader';
import { useAuth } from '../../hooks/useAuth';
import { validatePhone } from '../../lib/validation';
import {
  submitDemandeImmatriculation,
  fetchDemandesImmatriculation,
  validateDoc,
  validateDocQuality,
  IMMAT_FEE_FCFA,
  PickedDoc,
  DemandeImmat,
  TypePieceIdentite,
  getImmatSubmissionFeedback,
} from '../../lib/immatriculationService';
import { spacing, radius, shadows, useTheme, Palette, Typography } from '../../theme';

const DMC_TEMPLATE_URL = 'https://securite.gouv.ml';

function notify(title: string, message: string) {
  if (Platform.OS === 'web') alert(`${title}\n${message}`);
  else Alert.alert(title, message);
}

const ENGINS = [
  { id: 'moto', label: '🏍️ Moto' },
  { id: 'tricycle', label: '🛺 Tricycle' },
];

const PIECES_IDENTITE: Array<{ id: TypePieceIdentite; label: string }> = [
  { id: 'biometrique', label: '🪪 Carte biométrique' },
  { id: 'passeport', label: '📘 Passeport' },
  { id: 'permis', label: '🚗 Permis de conduire' },
];

// Compte de test autorisé à créer plusieurs demandes (le reste : 1 seule par personne).
const TEST_EMAIL = 'diosaoretra2@gmail.com';

const PAY_LABEL: Record<string, string> = {
  en_attente: 'En attente de paiement', paye: 'Payé ✓', echoue: 'Paiement échoué',
};
const STATUT_LABEL: Record<string, string> = {
  'en attente': 'Reçue',
  'en cours': 'En cours',
  'validée': 'Validée',
  'rejetée': 'Rejetée',
  'rejeté': 'Rejetée',
  'REJETÉ': 'Rejetée',
};

export default function ImmatriculationScreen() {
  const router = useRouter();
  const { isDemo, user } = useAuth();
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);
  const userId = isDemo ? 'demo-user-id' : user?.id ?? '';

  const [mode, setMode] = useState<'list' | 'form'>('list');
  const [demandes, setDemandes] = useState<DemandeImmat[]>([]);
  const [loading, setLoading] = useState(true);

  // Une seule demande ACTIVE par personne — une demande rejetée ne compte
  // pas : le citoyen peut corriger et resoumettre (même règle appliquée côté
  // base par le trigger enforce_one_immat_demande).
  const canSubmitNewDemande =
    demandes.length === 0 ||
    user?.email === TEST_EMAIL ||
    !demandes.some((d) => !String(d.statut || '').toLowerCase().startsWith('rejet'));

  const [typeEngin, setTypeEngin] = useState('moto');
  const [nom, setNom] = useState('');
  const [prenom, setPrenom] = useState('');
  const [telephone, setTelephone] = useState('');
  const [adresse, setAdresse] = useState('');
  const [typePieceIdentite, setTypePieceIdentite] = useState<TypePieceIdentite>('biometrique');
  const [numeroNina, setNumeroNina] = useState('');
  const [numeroCarte, setNumeroCarte] = useState('');
  const [numeroPasseport, setNumeroPasseport] = useState('');
  const [dateExpirationPasseport, setDateExpirationPasseport] = useState('');
  const [numeroPermis, setNumeroPermis] = useState('');
  const [categoriePermis, setCategoriePermis] = useState('');
  const [dateExpirationPermis, setDateExpirationPermis] = useState('');
  const [pieceIdentite, setPieceIdentite] = useState<PickedDoc | null>(null);
  const [pieceIdentiteVerso, setPieceIdentiteVerso] = useState<PickedDoc | null>(null);
  const [residence, setResidence] = useState<PickedDoc | null>(null);
  const [propriete, setPropriete] = useState<PickedDoc | null>(null);
  const [dmc, setDmc] = useState<PickedDoc | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [feedback, setFeedback] = useState<ReturnType<typeof getImmatSubmissionFeedback>>(null);
  const [guideVisible, setGuideVisible] = useState(false);

  const load = useCallback(async () => {
    try {
      setDemandes(await fetchDemandesImmatriculation(userId));
    } catch {
      setDemandes([]);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const resetForm = () => {
    setTypeEngin('moto'); setNom(''); setPrenom(''); setTelephone(''); setAdresse('');
    setTypePieceIdentite('biometrique');
    setNumeroNina(''); setNumeroCarte('');
    setNumeroPasseport(''); setDateExpirationPasseport('');
    setNumeroPermis(''); setCategoriePermis(''); setDateExpirationPermis('');
    setPieceIdentite(null); setPieceIdentiteVerso(null); setResidence(null); setPropriete(null); setDmc(null);
  };

  // Défense en profondeur : même si le bouton ne devrait être rendu que pour
  // une demande non rejetée (voir JSX plus bas), on revalide ici — le vrai
  // verrou reste de toute façon côté serveur (webhook paiement-immatriculation
  // refuse toute confirmation sur une demande 'rejetée' ou jamais analysée).
  const payer = (d: DemandeImmat) => {
    if (String(d.statut || '').toLowerCase().startsWith('rejet')) {
      notify('Paiement impossible', d.motif_rejet || 'Cette demande a été rejetée après vérification des documents. Le paiement ne peut pas être effectué.');
      return;
    }
    notify(
      'Paiement — Trésor Pay',
      `Le paiement de ${IMMAT_FEE_FCFA.toLocaleString('fr-FR')} FCFA via Trésor Pay sera bientôt disponible. Une fois payée, votre demande sera transmise au service pour traitement.`
    );
  };

  // Redimensionne la capture caméra (souvent >10 Mpx en pleine résolution) à une
  // taille raisonnable pour la lecture d'un document (1600 px sur le plus grand
  // côté suffit largement) : réduit la donnée mobile envoyée ET permet l'analyse
  // serveur (quasi-doublon photo, futur OCR) qui échoue/dépasse ses ressources
  // sur une image de capteur pleine résolution.
  const compressDoc = async (uri: string): Promise<string> => {
    try {
      const manipulate = (ImageManipulator as unknown as {
        manipulateAsync: (uri: string, actions: unknown[], options?: unknown) => Promise<{ uri: string }>;
      }).manipulateAsync;
      const result = await manipulate(uri, [{ resize: { width: 1600 } }], { compress: 0.7 });
      return result.uri;
    } catch {
      return uri;
    }
  };

  const pickDoc = async (setter: (d: PickedDoc) => void) => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (perm.status !== 'granted') {
      notify('Permission requise', 'L’accès à la caméra est nécessaire pour capturer les documents.');
      return;
    }

    const res = await ImagePicker.launchCameraAsync({
      quality: 0.85,
      // Ouvre l'écran de recadrage natif juste après la capture : permet
      // d'exclure le fond (table, pagne...) et de bien cadrer le document,
      // ce qui améliore directement la qualité de l'OCR côté serveur — plus
      // fiable que de corriger après coup un texte mal lu à cause d'un fond
      // chargé ou d'un cadrage imprécis (observé en test réel).
      allowsEditing: true,
      exif: false,
    });
    if (res.canceled || !res.assets?.[0]) return;
    const a = res.assets[0];
    const resizedUri = await compressDoc(a.uri);
    let size = a.fileSize;
    try {
      const { File } = require('expo-file-system') as typeof import('expo-file-system');
      size = new File(resizedUri).size ?? a.fileSize;
    } catch {
      // taille indisponible : on garde celle de la capture d'origine
    }
    const doc: PickedDoc = { uri: resizedUri, name: `capture-${Date.now()}.jpg`, size, mimeType: 'image/jpeg' };
    const err = validateDoc(doc);
    if (err) {
      notify('Fichier non valide', err);
      return;
    }
    const qualityErr = await validateDocQuality(doc);
    if (qualityErr) {
      notify('Qualité insuffisante', qualityErr);
      return;
    }
    setter(doc);
  };

  const submit = async () => {
    if (!nom.trim() || !prenom.trim()) return notify('Champs requis', 'Indiquez votre nom et votre prénom.');
    const phoneErr = validatePhone(telephone);
    if (phoneErr) return notify('Téléphone', phoneErr);
    if (!adresse.trim()) return notify('Champs requis', 'Indiquez votre adresse à Bamako.');

    if (typePieceIdentite === 'biometrique') {
      if (!numeroNina.trim()) return notify('Champs requis', 'Indiquez votre numéro NINA.');
      if (!numeroCarte.trim()) return notify('Champs requis', 'Indiquez le numéro de votre carte d’identité.');
      if (!pieceIdentite) return notify('Document requis', 'Ajoutez le recto de votre carte biométrique.');
      if (!pieceIdentiteVerso) return notify('Document requis', 'Ajoutez le verso de votre carte biométrique.');
    } else if (typePieceIdentite === 'passeport') {
      if (!numeroPasseport.trim()) return notify('Champs requis', 'Indiquez le numéro de votre passeport.');
      if (!dateExpirationPasseport.trim()) return notify('Champs requis', "Indiquez la date d'expiration de votre passeport.");
      if (!pieceIdentite) return notify('Document requis', 'Ajoutez la photo de la page d’identité de votre passeport.');
    } else {
      if (!numeroPermis.trim()) return notify('Champs requis', 'Indiquez le numéro de votre permis de conduire.');
      if (!categoriePermis.trim()) return notify('Champs requis', 'Indiquez la catégorie de votre permis de conduire.');
      if (!dateExpirationPermis.trim()) return notify('Champs requis', "Indiquez la date d'expiration de votre permis.");
      if (!pieceIdentite) return notify('Document requis', 'Ajoutez le recto de votre permis de conduire.');
      if (!pieceIdentiteVerso) return notify('Document requis', 'Ajoutez le verso de votre permis de conduire.');
    }

    if (!residence) return notify('Document requis', 'Ajoutez le certificat de résidence.');
    if (!propriete) return notify('Document requis', 'Ajoutez le justificatif de propriété.');
    if (!dmc) return notify('Document requis', 'Ajoutez le formulaire DMC rempli et signé.');

    setSubmitting(true);
    setAnalyzing(true);
    setFeedback(getImmatSubmissionFeedback({ isAnalyzing: true }));
    try {
      const { tracking, decision } = await submitDemandeImmatriculation({
        userId,
        typeEngin,
        nom: nom.trim(),
        prenom: prenom.trim(),
        telephone: telephone.trim(),
        adresse: adresse.trim(),
        typePieceIdentite,
        numeroNina: numeroNina.trim(),
        numeroCarte: numeroCarte.trim(),
        numeroPasseport: numeroPasseport.trim(),
        dateExpirationPasseport: dateExpirationPasseport.trim(),
        numeroPermis: numeroPermis.trim(),
        categoriePermis: categoriePermis.trim(),
        dateExpirationPermis: dateExpirationPermis.trim(),
        pieceIdentite,
        pieceIdentiteVerso,
        certificatResidence: residence,
        justificatifPropriete: propriete,
        dmc,
      });
      setFeedback(getImmatSubmissionFeedback({ decision }));
      resetForm();
      setMode('list');
      setLoading(true);

      if (decision.statut === 'rejetée') {
        router.replace({
          pathname: '/confirmation',
          params: { tracking, type: 'immat', queued: '0', rejected: '1', motif: decision.message },
        });
      } else {
        router.replace({
          pathname: '/confirmation',
          params: { tracking, type: 'immat', queued: '0' }
        });
      }
    } catch (e: any) {
      setFeedback(getImmatSubmissionFeedback({
        decision: {
          statut: 'rejetée',
          statut_paiement: 'echoue',
          requiresReview: true,
          message: e?.message || 'Une erreur est survenue pendant l’analyse de la demande.',
        },
      }));
      notify('Échec', e?.message || "Impossible d'envoyer la demande.");
    } finally {
      setSubmitting(false);
      setAnalyzing(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <OfficialHeader
        title={mode === 'form' ? 'Nouvelle demande' : 'Immatriculation'}
        onBack={mode === 'form' ? () => setMode('list') : () => router.back()}
      />

      {mode === 'list' ? (
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.cardSection}>
            <View style={styles.feeNote}>
              <Text style={styles.feeEmoji}>💳</Text>
              <Text style={styles.feeText}>
                Coût légal : <Text style={styles.feeAmount}>{IMMAT_FEE_FCFA.toLocaleString('fr-FR')} FCFA</Text>, à régler après l'envoi.
              </Text>
            </View>

            {canSubmitNewDemande ? (
            <TouchableOpacity style={styles.newBtn} onPress={() => setMode('form')} accessibilityRole="button" accessibilityLabel="Nouvelle demande">
              <Text style={styles.newBtnText}>＋  Nouvelle demande d'immatriculation</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.limitNote}>
              <Text style={styles.limitText}>Vous avez déjà une demande d'immatriculation en cours. Une seule demande active est autorisée par personne.</Text>
            </View>
          )}
          </View>

          {loading ? (
            <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xxl }} />
          ) : demandes.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyEmoji}>📋</Text>
              <Text style={styles.emptyText}>Aucune demande pour le moment.</Text>
            </View>
          ) : (
            demandes.map((d) => (
              <View key={d.id} style={styles.demCard}>
                <View style={styles.demTop}>
                  <Text style={styles.demTitle}>{d.type_engin === 'tricycle' ? '🛺 Tricycle' : '🏍️ Moto'}</Text>
                  <Text style={styles.demTrack}>N° {d.tracking || '—'}</Text>
                </View>
                <View style={styles.demRow}>
                  <Text style={styles.demLabel}>Traitement</Text>
                  <Text style={styles.demVal}>{STATUT_LABEL[d.statut] || d.statut}</Text>
                </View>
                <View style={styles.demRow}>
                  <Text style={styles.demLabel}>Paiement</Text>
                  <Text style={[styles.payBadge, d.statut_paiement === 'paye' ? styles.payOk : d.statut_paiement === 'echoue' ? styles.payKo : styles.payWait]}>
                    {PAY_LABEL[d.statut_paiement] || d.statut_paiement}
                  </Text>
                </View>
                {String(d.statut).toLowerCase().startsWith('rejet') ? (
                  <View style={styles.rejectionBox}>
                    <Text style={styles.rejectionTitle}>Demande rejetée</Text>
                    <Text style={styles.rejectionReason}>{d.motif_rejet || 'La demande a été refusée pour des raisons de vérification.'}</Text>
                  </View>
                ) : d.statut_paiement !== 'paye' ? (
                  <TouchableOpacity style={styles.payBtn} onPress={() => payer(d)} accessibilityRole="button">
                    <Text style={styles.payBtnText}>💳  Payer {IMMAT_FEE_FCFA.toLocaleString('fr-FR')} FCFA</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ))
          )}
        </ScrollView>
      ) : (
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* Note informative — coût légal */}
        <View style={styles.feeNote}>
          <Text style={styles.feeEmoji}>💳</Text>
          <Text style={styles.feeText}>
            Le coût légal de cette immatriculation est de{' '}
            <Text style={styles.feeAmount}>{IMMAT_FEE_FCFA.toLocaleString('fr-FR')} FCFA</Text>.
          </Text>
        </View>

        <Text style={styles.section}>Type d'engin</Text>
        <View style={styles.enginRow}>
          {ENGINS.map((e) => {
            const sel = typeEngin === e.id;
            return (
              <TouchableOpacity
                key={e.id}
                style={[styles.enginChip, sel && { backgroundColor: colors.primary, borderColor: colors.primary }]}
                onPress={() => setTypeEngin(e.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: sel }}
              >
                <Text style={[styles.enginText, sel && { color: colors.white }]}>{e.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={styles.section}>Informations du demandeur</Text>
        <Labeled label="Prénom *"><TextInput style={styles.input} value={prenom} onChangeText={setPrenom} placeholder="Ex. Amadou" placeholderTextColor={colors.textFaint} /></Labeled>
        <Labeled label="Nom *"><TextInput style={styles.input} value={nom} onChangeText={setNom} placeholder="Ex. Traoré" placeholderTextColor={colors.textFaint} /></Labeled>
        <Labeled label="Téléphone *"><TextInput style={styles.input} value={telephone} onChangeText={setTelephone} keyboardType="phone-pad" placeholder="Ex. +223 70 00 00 00" placeholderTextColor={colors.textFaint} /></Labeled>
        <Labeled label="Adresse à Bamako *"><TextInput style={[styles.input, styles.area]} value={adresse} onChangeText={setAdresse} placeholder="Quartier, rue, porte…" placeholderTextColor={colors.textFaint} multiline textAlignVertical="top" /></Labeled>

        <Text style={styles.section}>Quelle pièce d'identité utilisez-vous ?</Text>
        <View style={styles.pieceRow}>
          {PIECES_IDENTITE.map((p) => {
            const sel = typePieceIdentite === p.id;
            return (
              <TouchableOpacity
                key={p.id}
                style={[styles.pieceChip, sel && { backgroundColor: colors.primary, borderColor: colors.primary }]}
                onPress={() => setTypePieceIdentite(p.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: sel }}
              >
                <Text style={[styles.pieceText, sel && { color: colors.white }]}>{p.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={styles.section}>Documents à joindre</Text>
        <Text style={styles.docHint}>Formats acceptés : PNG ou JPG · taille max 5 Mo. La capture se fait directement depuis la caméra pour améliorer la qualité.</Text>
        <TouchableOpacity onPress={() => setGuideVisible(true)} accessibilityRole="button" accessibilityLabel="Voir le guide de capture">
          <Text style={styles.guideLink}>📖  Voir le guide de capture</Text>
        </TouchableOpacity>
        {feedback ? (
          <View style={[styles.feedbackBox, feedback.tone === 'warning' ? styles.feedbackWarning : styles.feedbackInfo]}>
            <Text style={styles.feedbackTitle}>{feedback.title}</Text>
            <Text style={styles.feedbackBody}>{feedback.body}</Text>
          </View>
        ) : null}
        {analyzing ? <View style={styles.analysisRow}><ActivityIndicator color={colors.primary} /><Text style={styles.analysisText}>Analyse IA en cours…</Text></View> : null}

        {typePieceIdentite === 'biometrique' ? (
          <>
            <GuidedCapture illustration={<IdCardExample variant="recto" />} label="Carte biométrique — recto *" doc={pieceIdentite} onPick={() => pickDoc(setPieceIdentite)} onClear={() => setPieceIdentite(null)}>
              <Labeled label="Numéro NINA *">
                <TextInput
                  style={styles.input}
                  value={numeroNina}
                  onChangeText={setNumeroNina}
                  placeholder="Ex. 29804517603248B"
                  placeholderTextColor={colors.textFaint}
                  autoCapitalize="characters"
                  autoCorrect={false}
                />
              </Labeled>
              <Labeled label="Numéro de carte *">
                <TextInput
                  style={styles.input}
                  value={numeroCarte}
                  onChangeText={setNumeroCarte}
                  placeholder="Ex. KM4517203"
                  placeholderTextColor={colors.textFaint}
                  autoCapitalize="characters"
                  autoCorrect={false}
                />
              </Labeled>
            </GuidedCapture>
            <GuidedCapture illustration={<IdCardExample variant="verso" />} label="Carte biométrique — verso *" doc={pieceIdentiteVerso} onPick={() => pickDoc(setPieceIdentiteVerso)} onClear={() => setPieceIdentiteVerso(null)} />
          </>
        ) : typePieceIdentite === 'passeport' ? (
          <GuidedCapture illustration={<PassportExample />} label="Passeport — page d'identité *" doc={pieceIdentite} onPick={() => pickDoc(setPieceIdentite)} onClear={() => setPieceIdentite(null)}>
            <Labeled label="Numéro de passeport *">
              <TextInput
                style={styles.input}
                value={numeroPasseport}
                onChangeText={setNumeroPasseport}
                placeholder="Ex. MA0123456"
                placeholderTextColor={colors.textFaint}
                autoCapitalize="characters"
                autoCorrect={false}
              />
            </Labeled>
            <Labeled label="Date d'expiration *">
              <TextInput
                style={styles.input}
                value={dateExpirationPasseport}
                onChangeText={setDateExpirationPasseport}
                placeholder="JJ/MM/AAAA"
                placeholderTextColor={colors.textFaint}
                keyboardType="numbers-and-punctuation"
              />
            </Labeled>
          </GuidedCapture>
        ) : (
          <>
            <GuidedCapture illustration={<PermisExample variant="recto" />} label="Permis de conduire — recto *" doc={pieceIdentite} onPick={() => pickDoc(setPieceIdentite)} onClear={() => setPieceIdentite(null)}>
              <Labeled label="Numéro de permis *">
                <TextInput
                  style={styles.input}
                  value={numeroPermis}
                  onChangeText={setNumeroPermis}
                  placeholder="Ex. 05123456"
                  placeholderTextColor={colors.textFaint}
                  autoCapitalize="characters"
                  autoCorrect={false}
                />
              </Labeled>
              <Labeled label="Catégorie *">
                <TextInput
                  style={styles.input}
                  value={categoriePermis}
                  onChangeText={setCategoriePermis}
                  placeholder="Ex. A, B"
                  placeholderTextColor={colors.textFaint}
                  autoCapitalize="characters"
                  autoCorrect={false}
                />
              </Labeled>
              <Labeled label="Date d'expiration *">
                <TextInput
                  style={styles.input}
                  value={dateExpirationPermis}
                  onChangeText={setDateExpirationPermis}
                  placeholder="JJ/MM/AAAA"
                  placeholderTextColor={colors.textFaint}
                  keyboardType="numbers-and-punctuation"
                />
              </Labeled>
            </GuidedCapture>
            <GuidedCapture illustration={<PermisExample variant="verso" />} label="Permis de conduire — verso *" doc={pieceIdentiteVerso} onPick={() => pickDoc(setPieceIdentiteVerso)} onClear={() => setPieceIdentiteVerso(null)} />
          </>
        )}
        <DocField label="Certificat de résidence *" doc={residence} onPick={() => pickDoc(setResidence)} onClear={() => setResidence(null)} />
        <GuidedCapture illustration={<VignetteExample />} label="Justificatif de propriété *" doc={propriete} onPick={() => pickDoc(setPropriete)} onClear={() => setPropriete(null)} />

        <Text style={styles.section}>Déclaration de Mise en Circulation (DMC)</Text>
        <TouchableOpacity style={styles.dmcDownload} onPress={() => Linking.openURL(DMC_TEMPLATE_URL).catch(() => {})}>
          <Text style={styles.dmcDownloadText}>⬇️  Télécharger le modèle DMC</Text>
        </TouchableOpacity>
        <DocField label="DMC remplie et signée *" hint="Téléversez le formulaire complété" doc={dmc} onPick={() => pickDoc(setDmc)} onClear={() => setDmc(null)} />

        <Button
          label="Envoyer la demande"
          onPress={submit}
          loading={submitting}
          loadingLabel="Analyse des documents…"
          style={{ marginTop: spacing.xl }}
        />
        <Text style={styles.disclaimer}>
          En envoyant, vous certifiez l'exactitude des informations et l'authenticité des documents fournis.
        </Text>
      </ScrollView>
      )}
      <CaptureGuideModal visible={guideVisible} onClose={() => setGuideVisible(false)} />
    </SafeAreaView>
  );
}

const Labeled = ({ label, children }: { label: string; children: React.ReactNode }) => {
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
};

const fmtSize = (bytes?: number | null) => {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
};

const DocField = ({
  label,
  hint,
  doc,
  onPick,
  onClear,
}: {
  label: string;
  hint?: string;
  doc: PickedDoc | null;
  onPick: () => void;
  onClear: () => void;
}) => {
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {hint ? <Text style={styles.docFieldHint}>{hint}</Text> : null}
      {doc ? (
        <View style={styles.docSelected}>
          <Text style={styles.docIcon}>{doc.name.toLowerCase().endsWith('.pdf') ? '📄' : '🖼️'}</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.docName} numberOfLines={1}>{doc.name}</Text>
            {doc.size ? <Text style={styles.docSize}>{fmtSize(doc.size)}</Text> : null}
          </View>
          <TouchableOpacity onPress={onClear} accessibilityRole="button" accessibilityLabel="Retirer le fichier">
            <Text style={styles.docRemove}>✕</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <TouchableOpacity style={styles.docPick} onPress={onPick} accessibilityRole="button" accessibilityLabel={`Téléverser : ${label}`}>
          <Text style={styles.docPickText}>＋  Téléverser un fichier</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

// Schéma illustré (pas une vraie carte de citoyen) montrant où se trouvent les
// informations importantes sur chaque face — pensé pour un public peu à l'aise
// avec l'écrit : peu de texte, des zones visuelles claires.
const IdCardExample = ({ variant }: { variant: 'recto' | 'verso' }) => {
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);
  return (
    <View style={styles.cardExample}>
      {variant === 'recto' ? (
        <>
          <View style={styles.cardExampleFrame}>
            <View style={styles.cardExampleBanner}>
              <Text style={styles.cardExampleBannerText} numberOfLines={1}>RÉPUBLIQUE DU MALI</Text>
            </View>
            <View style={styles.cardExampleBody}>
              <View style={styles.cardExamplePhoto}>
                <Text style={styles.cardExamplePhotoIcon}>👤</Text>
              </View>
              <View style={styles.cardExampleFields}>
                <CardFieldRow label="NOM" width="85%" />
                <CardFieldRow label="PRÉNOM" width="70%" />
                <CardFieldRow label="NINA" width="60%" />
              </View>
            </View>
          </View>
          <Text style={styles.cardExampleCaption}>👆 Le côté avec votre photo, votre nom et votre prénom bien lisibles</Text>
        </>
      ) : (
        <>
          <View style={styles.cardExampleFrame}>
            <View style={styles.cardExampleVersoTop}>
              <View style={styles.cardExampleQr} />
              <View style={styles.cardExampleBarcode}>
                {[14, 22, 10, 26, 16, 20, 12, 24, 18, 10, 22, 14].map((h, i) => (
                  <View key={i} style={[styles.cardExampleBarcodeLine, { height: h }]} />
                ))}
              </View>
            </View>
            <View style={styles.cardExampleMrz}>
              <Text style={styles.cardExampleMrzLine} numberOfLines={1}>I&lt;MLI●●●●●●●●●●●●●●●●●●●●●●</Text>
              <Text style={styles.cardExampleMrzLine} numberOfLines={1}>●●●●●●M●●●●●●MLI●●●●●●●●●●●●</Text>
              <Text style={styles.cardExampleMrzLine} numberOfLines={1}>NOM●●PRENOM●●●●●●●●●●●●●●●●</Text>
            </View>
          </View>
          <Text style={styles.cardExampleCaption}>👆 Le côté avec la bande de texte tout en bas, bien entière et nette</Text>
        </>
      )}
    </View>
  );
};

const CardFieldRow = ({ label, width }: { label: string; width: `${number}%` }) => {
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);
  return (
    <View style={styles.cardExampleFieldRow}>
      <Text style={styles.cardExampleFieldLabel}>{label}</Text>
      <View style={[styles.cardExampleFieldBar, { width }]} />
    </View>
  );
};

// Schéma illustré de la vignette municipale (Mairie du District de Bamako) —
// ou facture d'achat, acceptée en alternative pour ce même champ. Comme pour
// la carte d'identité : peu de texte, zones visuelles claires.
const VignetteExample = () => {
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);
  const currentYear = new Date().getFullYear();
  return (
    <View style={styles.cardExample}>
      <View style={[styles.cardExampleFrame, { aspectRatio: 1.7 }]}>
        <View style={styles.vignetteTop}>
          <View style={styles.vignetteYearBox}>
            <Text style={styles.vignetteYearText}>{currentYear}</Text>
          </View>
          <Text style={styles.vignetteTitle} numberOfLines={1}>VIGNETTE</Text>
        </View>
        <View style={styles.cardExampleFields}>
          <CardFieldRow label="N° ENGIN" width="80%" />
        </View>
      </View>
      <Text style={styles.cardExampleCaption}>👆 La vignette doit être celle de {currentYear} (année en cours) — les années précédentes ne sont pas acceptées</Text>
    </View>
  );
};

// Schéma illustré du passeport : une seule photo (contrairement à la carte
// biométrique) — la page d'identité contient à la fois la photo/le nom ET la
// bande MRZ, toutes deux au même endroit.
const PassportExample = () => {
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);
  return (
    <View style={styles.cardExample}>
      <View style={styles.cardExampleFrame}>
        <View style={styles.cardExampleBanner}>
          <Text style={styles.cardExampleBannerText} numberOfLines={1}>RÉPUBLIQUE DU MALI — PASSEPORT</Text>
        </View>
        <View style={styles.cardExampleBody}>
          <View style={styles.cardExamplePhoto}>
            <Text style={styles.cardExamplePhotoIcon}>👤</Text>
          </View>
          <View style={styles.cardExampleFields}>
            <CardFieldRow label="NOM" width="85%" />
            <CardFieldRow label="PRÉNOM" width="70%" />
            <CardFieldRow label="N° PASSEPORT" width="60%" />
          </View>
        </View>
        <View style={styles.cardExampleMrz}>
          <Text style={styles.cardExampleMrzLine} numberOfLines={1}>P&lt;MLI●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●</Text>
          <Text style={styles.cardExampleMrzLine} numberOfLines={1}>●●●●●●●●●●MLI●●●●●●M●●●●●●●●●●●●●●●●</Text>
        </View>
      </View>
      <Text style={styles.cardExampleCaption}>👆 La page avec votre photo, votre nom ET la bande de texte en bas, toutes bien lisibles</Text>
    </View>
  );
};

// Schéma illustré du permis de conduire — recto (photo + identité + catégorie
// demandée) et verso (tableau des catégories, sans zone MRZ : ce document n'a
// pas de format de lecture automatique standardisé).
const PermisExample = ({ variant }: { variant: 'recto' | 'verso' }) => {
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);
  return (
    <View style={styles.cardExample}>
      {variant === 'recto' ? (
        <>
          <View style={styles.cardExampleFrame}>
            <View style={styles.cardExampleBanner}>
              <Text style={styles.cardExampleBannerText} numberOfLines={1}>PERMIS DE CONDUIRE</Text>
            </View>
            <View style={styles.cardExampleBody}>
              <View style={styles.cardExamplePhoto}>
                <Text style={styles.cardExamplePhotoIcon}>👤</Text>
              </View>
              <View style={styles.cardExampleFields}>
                <CardFieldRow label="NOM" width="85%" />
                <CardFieldRow label="PRÉNOM" width="70%" />
                <CardFieldRow label="N° PERMIS" width="60%" />
              </View>
            </View>
          </View>
          <Text style={styles.cardExampleCaption}>👆 Le côté avec votre photo, votre nom et votre prénom bien lisibles</Text>
        </>
      ) : (
        <>
          <View style={styles.cardExampleFrame}>
            <View style={styles.permisCategRow}>
              {['A', 'B', 'C', 'D'].map((cat) => (
                <View key={cat} style={styles.permisCategBox}>
                  <Text style={styles.permisCategText}>{cat}</Text>
                </View>
              ))}
            </View>
            <View style={styles.cardExampleFields}>
              <CardFieldRow label="CATÉGORIES" width="75%" />
            </View>
          </View>
          <Text style={styles.cardExampleCaption}>👆 Le côté avec le tableau des catégories autorisées</Text>
        </>
      )}
    </View>
  );
};

// Bloc guidé regroupant DANS UN SEUL cadre : le schéma d'exemple (aperçu),
// le libellé, puis le bouton de téléversement (ou le fichier choisi). Pensé
// pour un public peu lettré : tout ce qui concerne une même photo est réuni
// visuellement, on ne se perd pas entre un exemple et un bouton séparés.
const GuidedCapture = ({
  illustration,
  label,
  doc,
  onPick,
  onClear,
  children,
}: {
  illustration: React.ReactNode;
  label: string;
  doc: PickedDoc | null;
  onPick: () => void;
  onClear: () => void;
  /** Champs additionnels (ex. numéro NINA/carte) affichés dans le même cadre, entre le libellé et la photo. */
  children?: React.ReactNode;
}) => {
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);
  return (
    <View style={styles.guidedBlock}>
      {illustration}
      <Text style={styles.guidedLabel}>{label}</Text>
      {children}
      {doc ? (
        <View style={styles.docSelected}>
          <Text style={styles.docIcon}>🖼️</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.docName} numberOfLines={1}>Photo ajoutée ✓</Text>
            {doc.size ? <Text style={styles.docSize}>{fmtSize(doc.size)}</Text> : null}
          </View>
          <TouchableOpacity onPress={onClear} accessibilityRole="button" accessibilityLabel="Retirer la photo">
            <Text style={styles.docRemove}>✕</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <TouchableOpacity style={styles.guidedPickBtn} onPress={onPick} accessibilityRole="button" accessibilityLabel={`Prendre la photo : ${label}`}>
          <Text style={styles.guidedPickBtnText}>📷  Prendre la photo</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

// Petite silhouette de document (photo + lignes de texte), réutilisée dans les
// exemples ✓/✗ du guide de capture.
const MiniCard = ({ style }: { style?: object }) => {
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);
  return (
    <View style={[styles.miniCard, style]}>
      <View style={styles.miniCardPhoto} />
      <View style={styles.miniCardLines}>
        <View style={styles.miniCardLine} />
        <View style={[styles.miniCardLine, { width: '65%' }]} />
        <View style={[styles.miniCardLine, { width: '45%' }]} />
      </View>
    </View>
  );
};

const GuideExample = ({ good, dark, children }: { good: boolean; dark?: boolean; children: React.ReactNode }) => {
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);
  return (
    <View style={styles.guideExampleBox}>
      <View style={[styles.guideExampleFrame, dark && styles.guideExampleFrameDark]}>{children}</View>
      <View style={[styles.guideBadge, good ? styles.guideBadgeGood : styles.guideBadgeBad]}>
        <Text style={styles.guideBadgeText}>{good ? '✓' : '✗'}</Text>
      </View>
    </View>
  );
};

const GuideTip = ({ text, children }: { text: string; children: React.ReactNode }) => {
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);
  return (
    <View style={styles.guideTipSection}>
      <Text style={styles.guideTipText}>{text}</Text>
      <View style={styles.guideExamplesRow}>{children}</View>
    </View>
  );
};

// Guide de capture complet, affiché en plein écran uniquement à la demande
// (lien « Voir le guide »), avec des exemples visuels ✓ / ✗ — pas de texte
// à lire pour comprendre, juste comparer deux images.
const CaptureGuideModal = ({ visible, onClose }: { visible: boolean; onClose: () => void }) => {
  const { colors, typography } = useTheme();
  const styles = useMemo(() => makeStyles(colors, typography), [colors, typography]);
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.guideModalContainer}>
        <View style={styles.guideModalHeader}>
          <Text style={styles.guideModalTitle}>Guide de capture</Text>
          <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Fermer le guide">
            <Text style={styles.guideModalClose}>✕</Text>
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={styles.guideModalContent}>
          <View style={styles.guideIntroBox}>
            <Text style={styles.guideIntroText}>
              Avant de commencer, assurez-vous que vos photos sont bien nettes, claires et lisibles.
            </Text>
          </View>

          <GuideTip text="Prenez la photo dans un endroit bien éclairé. Évitez les zones sombres ou les ombres.">
            <GuideExample good><MiniCard /></GuideExample>
            <GuideExample good={false} dark><MiniCard style={{ opacity: 0.35 }} /></GuideExample>
          </GuideTip>

          <GuideTip text="Posez le document bien à plat sur une surface stable avant de prendre la photo.">
            <GuideExample good><MiniCard /></GuideExample>
            <GuideExample good={false}><MiniCard style={{ transform: [{ rotate: '70deg' }] }} /></GuideExample>
          </GuideTip>

          <GuideTip text="Rapprochez-vous pour bien voir les détails, mais gardez tout le document visible dans le cadre.">
            <GuideExample good><MiniCard /></GuideExample>
            <GuideExample good={false}><MiniCard style={{ transform: [{ scale: 1.7 }] }} /></GuideExample>
          </GuideTip>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
};

const makeStyles = (colors: Palette, typography: Typography) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.xl,
      paddingVertical: spacing.md,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    back: { fontSize: 16, color: colors.primary, fontWeight: '600', width: 60 },
    title: { ...typography.h3, flex: 1, textAlign: 'center' },
    content: { padding: spacing.xl, paddingBottom: 40 },
    cardSection: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.xl,
      padding: spacing.lg,
      marginBottom: spacing.lg,
      ...shadows.sm,
    },
    feeNote: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      backgroundColor: colors.primaryLight,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.primary,
      padding: spacing.lg,
      marginBottom: spacing.lg,
    },
    feeEmoji: { fontSize: 22 },
    feeText: { flex: 1, fontSize: 14, color: colors.primaryDark, lineHeight: 20 },
    feeAmount: { fontWeight: '900' },
    section: { ...typography.label, textTransform: 'uppercase', fontWeight: '800', color: colors.text, marginTop: spacing.lg, marginBottom: spacing.sm },
    enginRow: { flexDirection: 'row', gap: spacing.md },
    enginChip: {
      flex: 1,
      paddingVertical: spacing.md,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      alignItems: 'center',
    },
    enginText: { fontSize: 14, fontWeight: '700', color: colors.textMuted },
    pieceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    pieceChip: {
      flexGrow: 1,
      minWidth: '30%',
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.sm,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      alignItems: 'center',
    },
    pieceText: { fontSize: 13, fontWeight: '700', color: colors.textMuted, textAlign: 'center' },
    field: { marginBottom: spacing.md },
    label: { fontSize: 14, fontWeight: '700', color: colors.text, marginBottom: 4 },
    input: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
      fontSize: 15,
      color: colors.text,
    },
    area: { minHeight: 70 },
    docHint: { ...typography.label, color: colors.textFaint, marginBottom: spacing.sm },
    guideLink: { fontSize: 14, fontWeight: '700', color: colors.primary, marginBottom: spacing.md, textDecorationLine: 'underline' },
    cardExample: { marginBottom: spacing.sm, alignItems: 'center' },
    cardExampleFrame: {
      width: '100%',
      aspectRatio: 1.586, // format carte ID standard (ISO/IEC 7810 ID-1)
      backgroundColor: colors.surface,
      borderWidth: 2,
      borderColor: colors.borderStrong,
      borderRadius: radius.lg,
      overflow: 'hidden',
    },
    cardExampleBanner: {
      backgroundColor: colors.primary,
      paddingVertical: 6,
      paddingHorizontal: spacing.sm,
    },
    cardExampleBannerText: { color: colors.white, fontSize: 11, fontWeight: '800', textAlign: 'center' },
    cardExampleBody: { flex: 1, flexDirection: 'row', padding: spacing.sm, gap: spacing.sm, alignItems: 'center' },
    cardExamplePhoto: {
      width: '30%',
      aspectRatio: 0.8,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cardExamplePhotoIcon: { fontSize: 28 },
    cardExampleFields: { flex: 1, gap: 8 },
    cardExampleFieldRow: { gap: 3 },
    cardExampleFieldLabel: { fontSize: 10, fontWeight: '800', color: colors.textFaint },
    cardExampleFieldBar: { height: 7, borderRadius: 4, backgroundColor: colors.borderStrong },
    cardExampleVersoTop: { flexDirection: 'row', alignItems: 'center', padding: spacing.sm, gap: spacing.md },
    cardExampleQr: { width: 34, height: 34, backgroundColor: colors.borderStrong, borderRadius: radius.sm },
    cardExampleBarcode: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 34 },
    cardExampleBarcodeLine: { width: 3, backgroundColor: colors.text, borderRadius: 1 },
    cardExampleMrz: {
      backgroundColor: colors.primaryLight,
      borderTopWidth: 2,
      borderTopColor: colors.primary,
      paddingVertical: 6,
      paddingHorizontal: spacing.sm,
      gap: 2,
      marginTop: 'auto',
    },
    cardExampleMrzLine: { fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', fontSize: 9, color: colors.primaryDark, letterSpacing: 0.5 },
    cardExampleCaption: { fontSize: 12, color: colors.textMuted, textAlign: 'center', marginTop: 6, paddingHorizontal: spacing.sm },
    vignetteTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm },
    vignetteYearBox: {
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.sm,
      paddingHorizontal: 8,
      paddingVertical: 4,
    },
    vignetteYearText: { fontSize: 14, fontWeight: '800', color: colors.text },
    vignetteTitle: { flex: 1, fontSize: 15, fontWeight: '800', color: colors.danger, textAlign: 'center' },
    permisCategRow: { flexDirection: 'row', gap: spacing.sm, padding: spacing.sm },
    permisCategBox: {
      width: 28,
      height: 28,
      borderRadius: radius.sm,
      borderWidth: 1.5,
      borderColor: colors.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
    },
    permisCategText: { fontSize: 13, fontWeight: '800', color: colors.text },
    guidedBlock: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.xl,
      padding: spacing.md,
      marginBottom: spacing.md,
      ...shadows.sm,
    },
    guidedLabel: { fontSize: 15, fontWeight: '800', color: colors.text, textAlign: 'center', marginTop: spacing.sm, marginBottom: spacing.sm },
    guidedPickBtn: {
      backgroundColor: colors.primary,
      borderRadius: radius.lg,
      paddingVertical: spacing.lg,
      alignItems: 'center',
    },
    guidedPickBtnText: { color: colors.white, fontSize: 16, fontWeight: '800' },
    miniCard: {
      width: 90,
      height: 58,
      backgroundColor: colors.white,
      borderRadius: radius.sm,
      padding: 6,
      flexDirection: 'row',
      gap: 5,
      alignItems: 'center',
    },
    miniCardPhoto: { width: 20, height: 26, backgroundColor: colors.borderStrong, borderRadius: 3 },
    miniCardLines: { flex: 1, gap: 4 },
    miniCardLine: { height: 4, borderRadius: 2, backgroundColor: colors.borderStrong, width: '85%' },
    guideExampleBox: { alignItems: 'center' },
    guideExampleFrame: {
      width: 110,
      height: 78,
      backgroundColor: colors.background,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    guideExampleFrameDark: { backgroundColor: colors.text },
    guideBadge: {
      width: 24,
      height: 24,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: -12,
      borderWidth: 2,
      borderColor: colors.white,
    },
    guideBadgeGood: { backgroundColor: colors.success },
    guideBadgeBad: { backgroundColor: colors.danger },
    guideBadgeText: { color: colors.white, fontSize: 13, fontWeight: '900' },
    guideTipSection: { marginBottom: spacing.xxl },
    guideTipText: { fontSize: 15, fontWeight: '700', color: colors.text, lineHeight: 21, marginBottom: spacing.md },
    guideExamplesRow: { flexDirection: 'row', justifyContent: 'center', gap: spacing.xl },
    guideModalContainer: { flex: 1, backgroundColor: colors.background },
    guideModalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.xl,
      paddingVertical: spacing.lg,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    guideModalTitle: { fontSize: 18, fontWeight: '800', color: colors.text },
    guideModalClose: { fontSize: 20, color: colors.textMuted, fontWeight: '700', padding: spacing.sm },
    guideModalContent: { padding: spacing.xl, paddingBottom: 60 },
    guideIntroBox: {
      borderWidth: 1.5,
      borderColor: colors.warningDark,
      backgroundColor: colors.warningLight,
      borderRadius: radius.lg,
      padding: spacing.lg,
      marginBottom: spacing.xxl,
    },
    guideIntroText: { fontSize: 15, lineHeight: 21, color: colors.warningDark, fontWeight: '600' },
    docFieldHint: { ...typography.label, color: colors.textFaint, marginBottom: 6 },
    docPick: {
      borderWidth: 1.5,
      borderColor: colors.borderStrong,
      borderStyle: 'dashed',
      borderRadius: radius.lg,
      paddingVertical: spacing.lg,
      alignItems: 'center',
    },
    docPickText: { fontSize: 14, fontWeight: '700', color: colors.primary },
    docSelected: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.lg,
      padding: spacing.md,
    },
    docIcon: { fontSize: 22 },
    docName: { fontSize: 14, fontWeight: '600', color: colors.text },
    docSize: { ...typography.label, color: colors.textFaint, marginTop: 2 },
    docRemove: { fontSize: 16, color: colors.danger, fontWeight: '800', paddingHorizontal: 6 },
    dmcDownload: {
      backgroundColor: colors.infoLight,
      borderRadius: radius.lg,
      paddingVertical: spacing.md,
      alignItems: 'center',
      marginBottom: spacing.md,
    },
    dmcDownloadText: { fontSize: 14, fontWeight: '700', color: colors.info },
    disclaimer: { ...typography.label, color: colors.textFaint, textAlign: 'center', marginTop: spacing.lg, lineHeight: 16 },
    feedbackBox: { borderRadius: radius.lg, padding: spacing.md, marginBottom: spacing.md, borderWidth: 1 },
    feedbackInfo: { backgroundColor: colors.infoLight, borderColor: colors.info },
    feedbackWarning: { backgroundColor: colors.warningLight, borderColor: colors.warningDark },
    feedbackTitle: { fontSize: 13, fontWeight: '800', color: colors.text, marginBottom: 4 },
    feedbackBody: { fontSize: 12, lineHeight: 18, color: colors.textMuted },
    analysisRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: spacing.md },
    analysisText: { fontSize: 13, color: colors.primary, fontWeight: '700' },
    newBtn: {
      borderWidth: 1.5,
      borderColor: colors.primary,
      borderStyle: 'dashed',
      borderRadius: radius.lg,
      paddingVertical: spacing.lg,
      alignItems: 'center',
      marginBottom: spacing.lg,
    },
    newBtnText: { color: colors.primary, fontSize: 15, fontWeight: '700' },
    limitNote: {
      backgroundColor: colors.warningLight,
      borderRadius: radius.lg,
      padding: spacing.lg,
      marginBottom: spacing.lg,
    },
    limitText: { fontSize: 13, color: colors.warningDark, lineHeight: 18 },
    emptyBox: { alignItems: 'center', paddingVertical: spacing.xxxl },
    emptyEmoji: { fontSize: 40, marginBottom: spacing.md },
    emptyText: { ...typography.caption },
    demCard: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.lg,
      padding: spacing.lg,
      marginBottom: spacing.md,
      ...shadows.sm,
    },
    demTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.sm },
    demTitle: { fontSize: 16, fontWeight: '800', color: colors.text },
    demTrack: { ...typography.label, color: colors.textFaint },
    demRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 },
    demLabel: { fontSize: 13, color: colors.textMuted },
    demVal: { fontSize: 13, fontWeight: '700', color: colors.text },
    payBadge: { fontSize: 12, fontWeight: '800', paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.pill, overflow: 'hidden' },
    payWait: { backgroundColor: colors.warningLight, color: colors.warningDark },
    payOk: { backgroundColor: colors.successLight, color: colors.success },
    payKo: { backgroundColor: colors.dangerLight, color: colors.dangerDark },
    payBtn: {
      marginTop: spacing.md,
      backgroundColor: colors.primary,
      borderRadius: radius.pill,
      paddingVertical: spacing.md,
      alignItems: 'center',
    },
    payBtnText: { color: colors.white, fontSize: 14, fontWeight: '800' },
    rejectionBox: {
      marginTop: spacing.md,
      borderRadius: radius.lg,
      backgroundColor: colors.dangerLight,
      borderWidth: 1,
      borderColor: colors.danger,
      padding: spacing.md,
    },
    rejectionTitle: { fontSize: 14, fontWeight: '800', color: colors.dangerDark, marginBottom: 4 },
    rejectionReason: { fontSize: 13, lineHeight: 18, color: colors.dangerDark },
  });
