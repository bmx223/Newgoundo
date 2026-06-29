/**
 * Demande d'immatriculation (motos / tricycles) — Bamako.
 * Formulaire épuré et mobile : infos du demandeur + 4 documents (pièce d'identité,
 * certificat de résidence, justificatif de propriété, DMC remplie et signée),
 * avec validation stricte des fichiers (PDF/PNG/JPG, ≤ 5 Mo).
 */
import React, { useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, View, TextInput, TouchableOpacity, ScrollView, ActivityIndicator, Alert, Platform, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { Button } from '../../components/ui/Button';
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
} from '../../lib/immatriculationService';
import { spacing, radius, shadows, useTheme, Palette, Typography } from '../../theme';

// TODO: remplacer par l'URL réelle du modèle officiel de formulaire DMC.
const DMC_TEMPLATE_URL = 'https://securite.gouv.ml';

function notify(title: string, message: string) {
  if (Platform.OS === 'web') alert(`${title}\n${message}`);
  else Alert.alert(title, message);
}

const ENGINS = [
  { id: 'moto', label: '🏍️ Moto' },
  { id: 'tricycle', label: '🛺 Tricycle' },
];

// Compte de test autorisé à créer plusieurs demandes (le reste : 1 seule par personne).
const TEST_EMAIL = 'diosaoretra2@gmail.com';

const PAY_LABEL: Record<string, string> = {
  en_attente: 'En attente de paiement', paye: 'Payé ✓', echoue: 'Paiement échoué',
};
const STATUT_LABEL: Record<string, string> = {
  'en attente': 'Reçue', 'en cours': 'En cours', 'validée': 'Validée', 'rejetée': 'Rejetée',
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

  const [typeEngin, setTypeEngin] = useState('moto');
  const [nom, setNom] = useState('');
  const [prenom, setPrenom] = useState('');
  const [telephone, setTelephone] = useState('');
  const [adresse, setAdresse] = useState('');
  const [pieceIdentite, setPieceIdentite] = useState<PickedDoc | null>(null);
  const [residence, setResidence] = useState<PickedDoc | null>(null);
  const [propriete, setPropriete] = useState<PickedDoc | null>(null);
  const [dmc, setDmc] = useState<PickedDoc | null>(null);
  const [submitting, setSubmitting] = useState(false);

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
    setPieceIdentite(null); setResidence(null); setPropriete(null); setDmc(null);
  };

  const payer = () =>
    notify(
      'Paiement — Trésor Pay',
      `Le paiement de ${IMMAT_FEE_FCFA.toLocaleString('fr-FR')} FCFA via Trésor Pay sera bientôt disponible. Une fois payée, votre demande sera transmise au service pour traitement.`
    );

  const pickDoc = async (setter: (d: PickedDoc) => void) => {
    const res = await DocumentPicker.getDocumentAsync({
      type: ['application/pdf', 'image/png', 'image/jpeg'],
      copyToCacheDirectory: true,
    });
    if (res.canceled || !res.assets?.[0]) return;
    const a = res.assets[0];
    const doc: PickedDoc = { uri: a.uri, name: a.name, size: a.size, mimeType: a.mimeType };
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
    if (!pieceIdentite) return notify('Document requis', 'Ajoutez votre pièce d’identité.');
    if (!residence) return notify('Document requis', 'Ajoutez le certificat de résidence.');
    if (!propriete) return notify('Document requis', 'Ajoutez le justificatif de propriété.');
    if (!dmc) return notify('Document requis', 'Ajoutez le formulaire DMC rempli et signé.');

    setSubmitting(true);
    try {
      const { tracking } = await submitDemandeImmatriculation({
        userId,
        typeEngin,
        nom: nom.trim(),
        prenom: prenom.trim(),
        telephone: telephone.trim(),
        adresse: adresse.trim(),
        pieceIdentite,
        certificatResidence: residence,
        justificatifPropriete: propriete,
        dmc,
      });
      notify(
        'Demande enregistrée',
        `N° de suivi : ${tracking}\n\nProchaine étape : payer ${IMMAT_FEE_FCFA.toLocaleString('fr-FR')} FCFA pour transmettre votre demande au service.`
      );
      resetForm();
      setMode('list');
      setLoading(true);
      load();
    } catch (e: any) {
      notify('Échec', e?.message || "Impossible d'envoyer la demande.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => (mode === 'form' ? setMode('list') : router.back())} accessibilityRole="button" accessibilityLabel="Retour">
          <Text style={styles.back}>‹ Retour</Text>
        </TouchableOpacity>
        <Text style={styles.title} numberOfLines={1}>{mode === 'form' ? 'Nouvelle demande' : "Mes demandes"}</Text>
        <View style={{ width: 60 }} />
      </View>

      {mode === 'list' ? (
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.feeNote}>
            <Text style={styles.feeEmoji}>💳</Text>
            <Text style={styles.feeText}>
              Coût légal : <Text style={styles.feeAmount}>{IMMAT_FEE_FCFA.toLocaleString('fr-FR')} FCFA</Text>, à régler après l'envoi.
            </Text>
          </View>

          {demandes.length === 0 || user?.email === TEST_EMAIL ? (
            <TouchableOpacity style={styles.newBtn} onPress={() => setMode('form')} accessibilityRole="button" accessibilityLabel="Nouvelle demande">
              <Text style={styles.newBtnText}>＋  Nouvelle demande d'immatriculation</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.limitNote}>
              <Text style={styles.limitText}>Vous avez déjà une demande d'immatriculation. Une seule demande est autorisée par personne.</Text>
            </View>
          )}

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
                {d.statut_paiement !== 'paye' ? (
                  <TouchableOpacity style={styles.payBtn} onPress={payer} accessibilityRole="button">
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
        <Labeled label="Nom *"><TextInput style={styles.input} value={nom} onChangeText={setNom} placeholder="Ex. Traoré" placeholderTextColor={colors.textFaint} /></Labeled>
        <Labeled label="Prénom *"><TextInput style={styles.input} value={prenom} onChangeText={setPrenom} placeholder="Ex. Amadou" placeholderTextColor={colors.textFaint} /></Labeled>
        <Labeled label="Téléphone *"><TextInput style={styles.input} value={telephone} onChangeText={setTelephone} keyboardType="phone-pad" placeholder="Ex. +223 70 00 00 00" placeholderTextColor={colors.textFaint} /></Labeled>
        <Labeled label="Adresse à Bamako *"><TextInput style={[styles.input, styles.area]} value={adresse} onChangeText={setAdresse} placeholder="Quartier, rue, porte…" placeholderTextColor={colors.textFaint} multiline textAlignVertical="top" /></Labeled>

        <Text style={styles.section}>Documents à joindre</Text>
        <Text style={styles.docHint}>Formats acceptés : PDF, PNG ou JPG · taille max 5 Mo.</Text>

        <DocField label="Pièce d'identité *" hint="Carte biométrique, passeport ou permis de conduire" doc={pieceIdentite} onPick={() => pickDoc(setPieceIdentite)} onClear={() => setPieceIdentite(null)} />
        <DocField label="Certificat de résidence *" doc={residence} onPick={() => pickDoc(setResidence)} onClear={() => setResidence(null)} />
        <DocField label="Justificatif de propriété *" hint="Facture d'achat ou vignette de l'année en cours" doc={propriete} onPick={() => pickDoc(setPropriete)} onClear={() => setPropriete(null)} />

        <Text style={styles.section}>Déclaration de Mise en Circulation (DMC)</Text>
        <TouchableOpacity style={styles.dmcDownload} onPress={() => Linking.openURL(DMC_TEMPLATE_URL).catch(() => {})}>
          <Text style={styles.dmcDownloadText}>⬇️  Télécharger le modèle DMC</Text>
        </TouchableOpacity>
        <DocField label="DMC remplie et signée *" hint="Téléversez le formulaire complété" doc={dmc} onPick={() => pickDoc(setDmc)} onClear={() => setDmc(null)} />

        <Button label="Envoyer la demande" onPress={submit} loading={submitting} style={{ marginTop: spacing.xl }} />
        <Text style={styles.disclaimer}>
          En envoyant, vous certifiez l'exactitude des informations et l'authenticité des documents fournis.
        </Text>
      </ScrollView>
      )}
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
  });
