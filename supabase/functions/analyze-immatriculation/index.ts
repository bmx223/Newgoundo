import { createClient } from 'jsr:@supabase/supabase-js@2';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

const BUCKET = 'immatriculation';
const DOCS: Array<['identite' | 'residence' | 'propriete' | 'dmc', string]> = [
  ['identite', 'piece_identite_url'],
  ['residence', 'certificat_residence_url'],
  ['propriete', 'justificatif_propriete_url'],
  ['dmc', 'dmc_url'],
];
const DOC_LABEL: Record<string, string> = {
  identite: "Pièce d'identité", residence: 'Certificat de résidence',
  propriete: 'Justificatif de propriété', dmc: 'Formulaire DMC',
};

type Flag = { code: string; label: string; severity: string };
type InferenceResult = {
  ocr?: Record<string, unknown>;
  checks?: Array<Flag & { score_delta?: number }>;
  global_trust_score?: number;
  recommendation?: string;
  consistency?: { is_consistent?: boolean; similarity_score?: number };
};

// Moteur de risque. Phase 1 (ici, sans ML) : empreintes/réutilisation, téléphone
// partagé, complétude. Phase 1b : si INFERENCE_URL est configuré, on appelle le
// micro-service (OCR/forensics/face) et on fusionne ses contrôles dans le même score.
Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const { demande_id } = (await req.json().catch(() => ({}))) as { demande_id?: string };
  if (!demande_id) return json({ error: 'demande_id requis' }, 400);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: d, error } = await admin.from('demandes_immatriculation').select('*').eq('id', demande_id).maybeSingle();
  if (error || !d) return json({ error: 'demande introuvable' }, 404);

  const hashes: Record<string, string | null> = { identite: null, residence: null, propriete: null, dmc: null };
  const flags: Flag[] = [];
  let score = 0;
  let aiRecommendation: string | null = null;
  let extractedData: unknown = null;
  let aiFlags: string[] = [];
  let duplicateHashFound = false;

  // --- Phase 1 : empreintes + complétude ---
  for (const [kind, col] of DOCS) {
    const path = (d as Record<string, unknown>)[col] as string | null;
    if (!path) {
      flags.push({ code: 'document_manquant', label: `${DOC_LABEL[kind]} manquant`, severity: 'moyen' });
      score += 20;
      continue;
    }
    const { data: file } = await admin.storage.from(BUCKET).download(path);
    if (file) hashes[kind] = await sha256Hex(await file.arrayBuffer());
  }
  const presentHashes = Object.values(hashes).filter((h): h is string => !!h);
  const myHashes = new Set(presentHashes);

  if (presentHashes.length > 1 && myHashes.size < presentHashes.length) {
    flags.push({ code: 'documents_identiques', label: 'Documents identiques détectés', severity: 'élevé' });
    const finalStatus = 'rejetée';
    await admin.from('demandes_immatriculation').update({
      statut: finalStatus,
      statut_paiement: 'echoue',
      motif_rejet: 'Tentative de fraude : documents identiques détectés pour plusieurs catégories',
      risk_score: 100,
      risk_level: 'élevé',
      risk_flags: flags,
      ai_recommendation: 'REJECT',
      ai_flags: flags.map((f) => f.code),
      doc_hashes: hashes,
      extracted_data: null,
      analyzed_at: new Date().toISOString(),
    }).eq('id', demande_id);

    return json({ ok: true, risk_score: 100, risk_level: 'élevé', flags });
  }

  const { data: others } = await admin
    .from('demandes_immatriculation').select('id,user_id,telephone,doc_hashes').neq('id', demande_id);
  let reused = false, phoneShared = false;
  for (const o of others ?? []) {
    const oh = (o.doc_hashes ?? {}) as Record<string, string | null>;
    const otherSet = new Set(Object.values(oh).filter((h): h is string => !!h));
    if (o.user_id !== d.user_id && [...myHashes].some((h) => otherSet.has(h))) reused = true;
    if (o.user_id !== d.user_id && o.telephone && o.telephone === d.telephone) phoneShared = true;
  }
  if (reused) {
    flags.push({ code: 'document_reutilise', label: 'Document déjà utilisé par un autre compte', severity: 'élevé' });
    score += 60;
    duplicateHashFound = true;
  }
  if (phoneShared) { flags.push({ code: 'telephone_partage', label: 'Numéro de téléphone partagé avec un autre compte', severity: 'moyen' }); score += 25; }

  // --- Phase 1b : micro-service d'inférence (optionnel) ---
  let extracted: unknown = null;
  const inferenceUrl = Deno.env.get('INFERENCE_URL');
  if (inferenceUrl) {
    try {
      const documents: Array<{ kind: string; signed_url: string }> = [];
      for (const [kind, col] of DOCS) {
        const path = (d as Record<string, unknown>)[col] as string | null;
        if (!path) continue;
        const { data: signed } = await admin.storage.from(BUCKET).createSignedUrl(path, 600);
        if (signed?.signedUrl) documents.push({ kind, signed_url: signed.signedUrl });
      }
      const res = await fetch(`${inferenceUrl.replace(/\/$/, '')}/v1/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-inference-secret': Deno.env.get('INFERENCE_SECRET') ?? '' },
        body: JSON.stringify({
          demande_id,
          documents,
          applicant: { nom: d.nom, prenom: d.prenom, telephone: d.telephone, adresse: d.adresse },
        }),
      });
      if (res.ok) {
        const out = await res.json() as InferenceResult;
        extracted = out.ocr ?? null;
        aiRecommendation = out.recommendation ?? null;
        aiFlags = (out.ocr ? Object.keys(out.ocr).filter((key) => key !== 'texte') : []);
        for (const c of out.checks ?? []) {
          flags.push({ code: c.code, label: c.label, severity: c.severity });
          score += Number(c.score_delta) || 0;
        }
        if (typeof out.global_trust_score === 'number') {
          score = Math.max(0, Math.min(100, Math.round(out.global_trust_score)));
        }
      }
    } catch (_e) { /* dégradation : on conserve les contrôles Phase 1 */ }
  }

  score = Math.max(0, Math.min(100, score));
  const level = score >= 60 ? 'élevé' : score >= 25 ? 'moyen' : 'faible';
  const rejectReasons: string[] = [];
  if (score < 50) rejectReasons.push('Score de confiance insuffisant');
  if ((extracted as any)?.['identite']?.is_valid_nina === false) rejectReasons.push('NINA invalide');
  const consistencyFlag = flags.find((f) => f.code === 'nom_absent_piece');
  if (consistencyFlag) rejectReasons.push('Noms non concordants');

  const finalRecommendation = aiRecommendation ?? (score >= 60 ? 'REVIEW' : 'APPROVE');
  let finalStatus = 'en attente';
  if (duplicateHashFound || rejectReasons.length > 0 || finalRecommendation === 'REJECT') {
    finalStatus = 'REJETÉ';
  }

  const { data: existingHashes } = await admin.from('document_hashes').select('id,user_id,image_hash').eq('image_hash', Object.values(hashes).find((h): h is string => !!h) ?? '');
  if (Object.values(hashes).some((h): h is string => !!h)) {
    const hash = Object.values(hashes).find((h): h is string => !!h)!;
    const existing = existingHashes?.find((row: { user_id?: string }) => row.user_id !== d.user_id);
    if (existing) {
      duplicateHashFound = true;
    } else {
      await admin.from('document_hashes').insert({ user_id: d.user_id, image_hash: hash, document_type: 'identite' });
    }
  }

  await admin.from('demandes_immatriculation').update({
    statut: finalStatus,
    statut_paiement: finalStatus === 'REJETÉ' ? 'echoue' : 'en_attente',
    motif_rejet: rejectReasons.length > 0 ? rejectReasons.join(' ; ') : null,
    risk_score: score,
    risk_level: level,
    risk_flags: flags,
    ai_recommendation: finalRecommendation,
    ai_flags: flags.map((f) => f.code),
    doc_hashes: hashes,
    extracted_data: extracted,
    analyzed_at: new Date().toISOString(),
  }).eq('id', demande_id);

  return json({ ok: true, risk_score: score, risk_level: level, flags });
});
