jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

jest.mock('../lib/supabase', () => ({
  isSupabaseConfigured: false,
  supabase: {},
}));

import { deriveImmatDecision, decisionFromRow, getImmatSubmissionFeedback, DemandeImmat } from '../lib/immatriculationService';

const baseRow: DemandeImmat = {
  id: 'imm-1',
  user_id: 'user-1',
  type_engin: 'moto',
  nom: 'Traoré',
  prenom: 'Amadou',
  telephone: '+22370000000',
  adresse: 'Bamako',
  type_piece_identite: 'biometrique',
  numero_nina: '29804517603248B',
  numero_carte: 'KM4517203',
  numero_passeport: null,
  date_expiration_passeport: null,
  numero_permis: null,
  categorie_permis: null,
  date_expiration_permis: null,
  piece_identite_url: 'user-1/imm-1-identite.jpg',
  piece_identite_verso_url: 'user-1/imm-1-identite-verso.jpg',
  certificat_residence_url: 'user-1/imm-1-residence.jpg',
  justificatif_propriete_url: 'user-1/imm-1-propriete.jpg',
  dmc_url: 'user-1/imm-1-dmc.jpg',
  montant: 12000,
  statut: 'en attente',
  statut_paiement: 'en_attente',
  tracking: 'IMM-1',
  motif_rejet: null,
  risk_score: 0,
  risk_level: 'faible',
  risk_flags: [],
  doc_hashes: null,
  extracted_data: null,
  analyzed_at: new Date().toISOString(),
  created_at: new Date().toISOString(),
};

describe('deriveImmatDecision', () => {
  it('autorise la poursuite vers le paiement quand le risque est faible', () => {
    const decision = deriveImmatDecision({ riskScore: 12, riskLevel: 'faible', flags: [] });

    expect(decision.statut).toBe('en attente');
    expect(decision.statut_paiement).toBe('en_attente');
    expect(decision.requiresReview).toBe(false);
  });

  it('demande une vérification complémentaire quand le risque est élevé', () => {
    const decision = deriveImmatDecision({ riskScore: 70, riskLevel: 'élevé', flags: [{ code: 'document_reutilise', label: 'Document déjà utilisé', severity: 'élevé' }] });

    expect(decision.statut).toBe('rejetée');
    expect(decision.statut_paiement).toBe('echoue');
    expect(decision.requiresReview).toBe(true);
  });
});

describe('decisionFromRow (source de vérité = état persisté en base)', () => {
  it('autorise le paiement quand la demande est en attente', () => {
    const decision = decisionFromRow({ ...baseRow, statut: 'en attente' });

    expect(decision.statut).toBe('en attente');
    expect(decision.statut_paiement).toBe('en_attente');
    expect(decision.requiresReview).toBe(false);
  });

  it('bloque le paiement quand la demande est rejetée et reprend le motif', () => {
    const decision = decisionFromRow({
      ...baseRow,
      statut: 'rejetée',
      motif_rejet: 'nom déclaré non concordant avec la pièce d’identité',
    });

    expect(decision.statut).toBe('rejetée');
    expect(decision.statut_paiement).toBe('echoue');
    expect(decision.requiresReview).toBe(true);
    expect(decision.message).toContain('non concordant');
  });

  it('reconnaît les variantes historiques du statut rejeté (casse/accord)', () => {
    for (const statut of ['rejetée', 'rejeté', 'REJETÉ', 'Rejetee']) {
      const decision = decisionFromRow({ ...baseRow, statut });
      expect(decision.statut_paiement).toBe('echoue');
      expect(decision.requiresReview).toBe(true);
    }
  });
});

describe('getImmatSubmissionFeedback', () => {
  it('fournit un message d’avertissement quand l’analyse demande une vérification', () => {
    const feedback = getImmatSubmissionFeedback({
      decision: {
        statut: 'rejetée',
        statut_paiement: 'echoue',
        requiresReview: true,
        message: 'Votre demande a été marquée pour vérification complémentaire.',
      },
    });

    expect(feedback?.tone).toBe('warning');
    expect(feedback?.title).toBe('Vérification complémentaire');
  });

  it('fournit un message d’information pendant l’analyse IA', () => {
    const feedback = getImmatSubmissionFeedback({ isAnalyzing: true });

    expect(feedback?.tone).toBe('info');
    expect(feedback?.title).toBe('Analyse IA en cours');
  });
});
