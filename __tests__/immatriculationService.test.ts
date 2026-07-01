jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

jest.mock('../lib/supabase', () => ({
  isSupabaseConfigured: false,
  supabase: {},
}));

import { deriveImmatDecision, getImmatSubmissionFeedback } from '../lib/immatriculationService';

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
