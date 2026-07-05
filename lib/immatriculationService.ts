/**
 * Demande d'immatriculation (motos / tricycles) — Bamako.
 * Collecte les informations du demandeur + 5 documents (pièce d'identité
 * recto + verso, certificat de résidence, justificatif de propriété, DMC
 * remplie), valide strictement les fichiers, et enregistre la demande
 * (documents dans un bucket PRIVÉ). Aligné sur les conventions GOUNDO (mode démo + réel).
 */
import { Image } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase, isSupabaseConfigured } from './supabase';
import { checkDemoMode, createNotification } from './reportService';

/** Coût légal de l'immatriculation, en FCFA. */
export const IMMAT_FEE_FCFA = 12000;
export const MAX_DOC_BYTES = 5 * 1024 * 1024; // 5 Mo
const ACCEPTED_EXT = ['pdf', 'png', 'jpg', 'jpeg'];
const ACCEPTED_MIME = ['application/pdf', 'image/png', 'image/jpeg'];

export interface PickedDoc {
  uri: string;
  name: string;
  size?: number | null;
  mimeType?: string | null;
}

/** Valide un document : format (PDF/PNG/JPG) et taille (≤ 5 Mo). Renvoie une erreur ou null. */
export function validateDoc(doc: PickedDoc | null | undefined): string | null {
  if (!doc) return null;
  const ext = (doc.name.split('.').pop() || '').toLowerCase();
  const okExt = ACCEPTED_EXT.includes(ext);
  const okMime = !doc.mimeType || ACCEPTED_MIME.includes(doc.mimeType);
  if (!okExt || !okMime) return 'Format non accepté. Utilisez un fichier PDF, PNG ou JPG.';
  if (doc.size != null && doc.size > MAX_DOC_BYTES) return 'Fichier trop volumineux. Taille maximale : 5 Mo.';
  return null;
}

// Contrôle qualité des photos (anti-capture illisible). Seuils volontairement
// prudents : on bloque les images trop petites / trop compressées pour être lues.
// La netteté fine (flou) et l'authenticité sont vérifiées côté serveur (Phase 1b).
const MIN_IMG_BYTES = 25 * 1024; // 25 Ko
const MIN_IMG_DIM = 700; // px sur le plus petit côté

function isPdf(doc: PickedDoc): boolean {
  return !!doc.mimeType?.includes('pdf') || doc.name.toLowerCase().endsWith('.pdf');
}

function imageSize(uri: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    Image.getSize(uri, (width, height) => resolve({ width, height }), reject);
  });
}

/**
 * Contrôle qualité d'un document : pour une PHOTO, exige une résolution et une
 * taille suffisantes (lisibilité). Les PDF ne sont pas évalués. Renvoie une
 * erreur lisible ou null. Dégradation gracieuse si les dimensions sont illisibles.
 */
export async function validateDocQuality(doc: PickedDoc): Promise<string | null> {
  if (isPdf(doc)) return null;
  if (doc.size != null && doc.size < MIN_IMG_BYTES)
    return 'Image de trop basse qualité. Reprenez la photo, bien nette et lisible.';
  try {
    const { width, height } = await imageSize(doc.uri);
    if (Math.min(width, height) < MIN_IMG_DIM)
      return 'Photo trop petite pour être lisible. Reprenez-la de plus près, document bien à plat et net.';
  } catch {
    // dimensions indisponibles : on ne bloque pas
  }
  return null;
}

/** Type de pièce d'identité choisi par le citoyen — détermine quels champs/photos sont demandés. */
export type TypePieceIdentite = 'biometrique' | 'passeport' | 'permis';

export interface DemandeImmatInput {
  userId: string;
  typeEngin?: string; // moto / tricycle
  nom: string;
  prenom: string;
  telephone: string;
  adresse: string;
  typePieceIdentite?: TypePieceIdentite;
  numeroNina?: string;
  numeroCarte?: string;
  numeroPasseport?: string;
  dateExpirationPasseport?: string;
  numeroPermis?: string;
  categoriePermis?: string;
  dateExpirationPermis?: string;
  pieceIdentite?: PickedDoc | null;
  pieceIdentiteVerso?: PickedDoc | null;
  certificatResidence?: PickedDoc | null;
  justificatifPropriete?: PickedDoc | null;
  dmc?: PickedDoc | null;
}

export interface DemandeImmat {
  id: string;
  user_id: string | null;
  type_engin: string;
  nom: string;
  prenom: string;
  telephone: string;
  adresse: string;
  type_piece_identite: TypePieceIdentite;
  numero_nina: string | null;
  numero_carte: string | null;
  numero_passeport: string | null;
  date_expiration_passeport: string | null;
  numero_permis: string | null;
  categorie_permis: string | null;
  date_expiration_permis: string | null;
  piece_identite_url: string | null;
  piece_identite_verso_url: string | null;
  certificat_residence_url: string | null;
  justificatif_propriete_url: string | null;
  dmc_url: string | null;
  montant: number;
  statut: string;
  statut_paiement: string;
  tracking: string | null;
  motif_rejet?: string | null;
  risk_score: number | null;
  risk_level: string | null;
  risk_flags: unknown;
  doc_hashes: unknown;
  extracted_data: unknown;
  analyzed_at: string | null;
  created_at: string;
}

export interface ImmatAnalysisResult {
  riskScore: number;
  riskLevel: string;
  flags: Array<{ code: string; label: string; severity: string }>;
}

export interface ImmatDecision {
  statut: 'en attente' | 'rejetée';
  statut_paiement: 'en_attente' | 'echoue';
  requiresReview: boolean;
  message: string;
}

export interface ImmatSubmissionFeedback {
  title: string;
  body: string;
  tone: 'info' | 'warning';
}

export function getImmatSubmissionFeedback(options?: {
  decision?: ImmatDecision | null;
  isAnalyzing?: boolean;
}): ImmatSubmissionFeedback | null {
  if (options?.isAnalyzing) {
    return {
      title: 'Analyse IA en cours',
      body: 'Nous vérifions la qualité du document et l’authenticité de la pièce jointe. Cela prend quelques secondes.',
      tone: 'info',
    };
  }

  if (options?.decision?.requiresReview) {
    return {
      title: 'Vérification complémentaire',
      body: options.decision.message || 'Votre demande a été marquée pour vérification complémentaire.',
      tone: 'warning',
    };
  }

  return null;
}

const DEMO_KEY = '@demandes_immatriculation';
const BUCKET = 'immatriculation';
const REVIEW_THRESHOLD = 60;

async function readFileBytes(uri: string): Promise<Uint8Array> {
  const { File } = require('expo-file-system') as typeof import('expo-file-system');
  return new File(uri).bytes();
}

function contentTypeFor(name: string): string {
  const ext = (name.split('.').pop() || '').toLowerCase();
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'png') return 'image/png';
  return 'image/jpeg';
}

async function uploadDoc(doc: PickedDoc, userId: string, demandeId: string, kind: string): Promise<string | null> {
  try {
    const ext = (doc.name.split('.').pop() || 'jpg').toLowerCase();
    const path = `${userId}/${demandeId}-${kind}-${Date.now()}.${ext}`;
    const bytes = await readFileBytes(doc.uri);
    const { error } = await supabase.storage
      .from(BUCKET)
      .upload(path, bytes, { contentType: contentTypeFor(doc.name), cacheControl: '3600', upsert: false });
    if (error) throw error;
    return path;
  } catch {
    return null;
  }
}

export function deriveImmatDecision(result: ImmatAnalysisResult): ImmatDecision {
  if (result.riskScore >= REVIEW_THRESHOLD || result.flags.some((flag) => flag.severity === 'élevé')) {
    return {
      statut: 'rejetée',
      statut_paiement: 'echoue',
      requiresReview: true,
      message: 'Votre demande a été marquée pour vérification complémentaire. Veuillez patienter.',
    };
  }

  return {
    statut: 'en attente',
    statut_paiement: 'en_attente',
    requiresReview: false,
    message: 'Votre demande est en attente de paiement pour poursuivre le traitement.',
  };
}

async function triggerImmatAnalysis(demandeId: string): Promise<ImmatAnalysisResult | null> {
  try {
    const { data, error } = await supabase.functions.invoke('analyze-immatriculation', {
      method: 'POST',
      body: { demande_id: demandeId },
    });
    if (error || !data) return null;
    return {
      riskScore: Number(data?.risk_score ?? 0),
      riskLevel: String(data?.risk_level ?? 'faible'),
      flags: Array.isArray(data?.flags) ? data.flags : [],
    };
  } catch {
    return null;
  }
}

/**
 * Décision affichée à l'utilisateur, dérivée de l'ÉTAT PERSISTÉ EN BASE
 * (jamais recalculée côté client). La base est l'unique source de vérité :
 * l'Edge Function `analyze-immatriculation` (exécutée avec le rôle service,
 * hors de portée du citoyen) est seule habilitée à écrire `statut`/`motif_rejet`
 * — un trigger PostgreSQL (`protect_immat_fields`) l'impose au niveau base.
 */
export function decisionFromRow(row: DemandeImmat): ImmatDecision {
  const rejected = String(row.statut || '').toLowerCase().startsWith('rejet');
  if (rejected) {
    return {
      statut: 'rejetée',
      statut_paiement: 'echoue',
      requiresReview: true,
      message: row.motif_rejet || 'Votre demande a été rejetée après vérification des documents.',
    };
  }
  return {
    statut: 'en attente',
    statut_paiement: 'en_attente',
    requiresReview: false,
    message: 'Votre demande est en attente de paiement pour poursuivre le traitement.',
  };
}

export async function submitDemandeImmatriculation(
  input: DemandeImmatInput
): Promise<{ tracking: string; demande: DemandeImmat; decision: ImmatDecision }> {
  const isDemo = await checkDemoMode();
  const tracking = `IMM-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;

  if (isDemo || !isSupabaseConfigured) {
    const demande: DemandeImmat = {
      id: `imm-${Date.now()}`,
      user_id: input.userId,
      type_engin: input.typeEngin ?? 'moto',
      nom: input.nom,
      prenom: input.prenom,
      telephone: input.telephone,
      adresse: input.adresse,
      type_piece_identite: input.typePieceIdentite ?? 'biometrique',
      numero_nina: input.numeroNina ?? null,
      numero_carte: input.numeroCarte ?? null,
      numero_passeport: input.numeroPasseport ?? null,
      date_expiration_passeport: input.dateExpirationPasseport ?? null,
      numero_permis: input.numeroPermis ?? null,
      categorie_permis: input.categoriePermis ?? null,
      date_expiration_permis: input.dateExpirationPermis ?? null,
      piece_identite_url: input.pieceIdentite?.uri ?? null,
      piece_identite_verso_url: input.pieceIdentiteVerso?.uri ?? null,
      certificat_residence_url: input.certificatResidence?.uri ?? null,
      justificatif_propriete_url: input.justificatifPropriete?.uri ?? null,
      dmc_url: input.dmc?.uri ?? null,
      montant: IMMAT_FEE_FCFA,
      statut: 'en attente',
      statut_paiement: 'en_attente',
      tracking,
      motif_rejet: null,
      risk_score: null,
      risk_level: null,
      risk_flags: [],
      doc_hashes: null,
      extracted_data: null,
      analyzed_at: null,
      created_at: new Date().toISOString(),
    };
    const raw = await AsyncStorage.getItem(DEMO_KEY);
    const list: DemandeImmat[] = raw ? JSON.parse(raw) : [];
    await AsyncStorage.setItem(DEMO_KEY, JSON.stringify([demande, ...list]));
    await createNotification({
      userId: input.userId,
      title: 'En attente de paiement',
      body: 'Votre demande d’immatriculation a bien été reçue. Poursuivez le paiement pour continuer le traitement.',
      data: { type: 'immatriculation', tracking, demande_id: demande.id },
    }).catch(() => undefined);
    return { tracking, demande, decision: deriveImmatDecision({ riskScore: 0, riskLevel: 'faible', flags: [] }) };
  }

  // Réel : insertion → upload des documents → mise à jour des chemins.
  const { data, error } = await supabase
    .from('demandes_immatriculation')
    .insert({
      user_id: input.userId,
      type_engin: input.typeEngin ?? 'moto',
      nom: input.nom,
      prenom: input.prenom,
      telephone: input.telephone,
      adresse: input.adresse,
      type_piece_identite: input.typePieceIdentite ?? 'biometrique',
      numero_nina: input.numeroNina ?? null,
      numero_carte: input.numeroCarte ?? null,
      numero_passeport: input.numeroPasseport ?? null,
      date_expiration_passeport: input.dateExpirationPasseport ?? null,
      numero_permis: input.numeroPermis ?? null,
      categorie_permis: input.categoriePermis ?? null,
      date_expiration_permis: input.dateExpirationPermis ?? null,
      montant: IMMAT_FEE_FCFA,
      statut: 'en attente',
      statut_paiement: 'en_attente',
      tracking,
    })
    .select('*')
    .single();
  if (error) throw error;

  let row = data as DemandeImmat;
  const patch: {
    piece_identite_url?: string;
    piece_identite_verso_url?: string;
    certificat_residence_url?: string;
    justificatif_propriete_url?: string;
    dmc_url?: string;
  } = {};
  if (input.pieceIdentite) {
    const p = await uploadDoc(input.pieceIdentite, input.userId, row.id, 'identite');
    if (p) patch.piece_identite_url = p;
  }
  if (input.pieceIdentiteVerso) {
    const p = await uploadDoc(input.pieceIdentiteVerso, input.userId, row.id, 'identite_verso');
    if (p) patch.piece_identite_verso_url = p;
  }
  if (input.certificatResidence) {
    const p = await uploadDoc(input.certificatResidence, input.userId, row.id, 'residence');
    if (p) patch.certificat_residence_url = p;
  }
  if (input.justificatifPropriete) {
    const p = await uploadDoc(input.justificatifPropriete, input.userId, row.id, 'propriete');
    if (p) patch.justificatif_propriete_url = p;
  }
  if (input.dmc) {
    const p = await uploadDoc(input.dmc, input.userId, row.id, 'dmc');
    if (p) patch.dmc_url = p;
  }
  if (Object.keys(patch).length) {
    const { data: upd } = await supabase
      .from('demandes_immatriculation')
      .update(patch)
      .eq('id', row.id)
      .select('*')
      .single();
    if (upd) row = upd as DemandeImmat;
  }

  // L'analyse (barrières anti-fraude) s'exécute et PERSISTE elle-même son verdict
  // côté serveur (rôle service, hors de portée du client). Le client ne fait
  // qu'attendre la fin de l'appel puis RELIT l'état persisté — il n'écrit jamais
  // `statut`/`risk_*` lui-même (un trigger DB l'interdit explicitement pour tout
  // citoyen : voir `protect_immat_fields`). Ne jamais réintroduire d'écriture
  // client de ces champs : ce fut la faille exploitée lors de l'audit du
  // 2026-06-30 (le client pouvait imposer sa propre décision, potentiellement
  // plus permissive, en écrasant le verdict serveur).
  await triggerImmatAnalysis(row.id);

  const { data: finalRow, error: finalError } = await supabase
    .from('demandes_immatriculation')
    .select('*')
    .eq('id', row.id)
    .single();
  if (!finalError && finalRow) row = finalRow as DemandeImmat;

  const decision = decisionFromRow(row);

  const notificationTitle = decision.requiresReview ? 'Vérification requise' : 'En attente de paiement';
  const notificationBody = decision.requiresReview
    ? 'Votre demande d’immatriculation nécessite une vérification complémentaire.'
    : 'Votre demande d’immatriculation a bien été reçue. Poursuivez le paiement pour continuer le traitement.';

  await createNotification({
    userId: input.userId,
    title: notificationTitle,
    body: notificationBody,
    data: { type: 'immatriculation', tracking, demande_id: row.id },
  }).catch(() => undefined);

  return { tracking, demande: row, decision };
}

export async function fetchDemandesImmatriculation(userId?: string | null): Promise<DemandeImmat[]> {
  const isDemo = await checkDemoMode();
  if (isDemo || !isSupabaseConfigured) {
    const raw = await AsyncStorage.getItem(DEMO_KEY);
    const list: DemandeImmat[] = raw ? JSON.parse(raw) : [];
    return userId ? list.filter((d) => d.user_id === userId) : list;
  }
  let query = supabase.from('demandes_immatriculation').select('*').order('created_at', { ascending: false });
  if (userId) query = query.eq('user_id', userId);
  const { data, error } = await query;
  if (error) throw error;
  return (data as DemandeImmat[]) ?? [];
}
