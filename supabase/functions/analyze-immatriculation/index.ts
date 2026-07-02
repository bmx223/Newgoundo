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
const STATUT_REJETEE = 'rejetée';
const IDEMPOTENCY_WINDOW_MS = 15_000; // fenêtre anti double-déclenchement (trigger DB + appel client)

type Flag = { code: string; label: string; severity: string };
type InferenceResult = {
  ocr?: Record<string, { phash?: string | null; is_valid_nina?: boolean | null; is_expired?: boolean | null } | undefined>;
  checks?: Array<Flag & { score_delta?: number }>;
  global_trust_score?: number;
  recommendation?: 'APPROVE' | 'REVIEW' | 'REJECT';
  reject_reasons?: string[];
  consistency?: { is_consistent?: boolean; similarity_score?: number };
};

// Moteur de risque des demandes d'immatriculation — 3 barrières :
//  1) Anti-spam : documents identiques/réutilisés (SHA-256 exact + pHash quasi-doublon)
//  2) OCR NINA : authenticité/validité/expiration de la pièce (micro-service Phase 1b)
//  3) Cohérence des noms : nom déclaré vs nom lu sur la pièce
// Convention : risk_score 0-100 où HAUT = RISQUÉ. Le rejet automatique (statut
// 'rejetée') n'est prononcé que sur un motif AVÉRÉ (barrière 1, ou
// recommendation=REJECT de la barrière 2/3) — jamais sur un simple score agrégé
// moyen. Le statut_paiement n'est JAMAIS modifié ici (réservé au webhook de
// paiement, qui applique lui-même le verrou fail-safe côté argent).
Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const { demande_id } = (await req.json().catch(() => ({}))) as { demande_id?: string };
  if (!demande_id) return json({ error: 'demande_id requis' }, 400);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: d, error } = await admin.from('demandes_immatriculation').select('*').eq('id', demande_id).maybeSingle();
  if (error || !d) return json({ error: 'demande introuvable' }, 404);

  // Garde d'idempotence : le trigger DB (insert/update) ET le client appellent
  // tous deux cette fonction ; on évite une double analyse concurrente rapprochée.
  if (d.analyzed_at) {
    const age = Date.now() - new Date(d.analyzed_at as string).getTime();
    if (age >= 0 && age < IDEMPOTENCY_WINDOW_MS) {
      console.log(`[analyze ${demande_id}] analyse récente (${age}ms) — réutilisation du résultat existant`);
      return json({ ok: true, risk_score: d.risk_score, risk_level: d.risk_level, statut: d.statut, motif_rejet: d.motif_rejet, flags: d.risk_flags ?? [], reused: true });
    }
  }

  const hashes: Record<string, string | null> = { identite: null, residence: null, propriete: null, dmc: null };
  const flags: Flag[] = [];
  const rejectReasons: string[] = [];
  let score = 0;

  // --- Barrière 1a : téléchargement + empreintes SHA-256 + complétude ---
  for (const [kind, col] of DOCS) {
    const path = (d as Record<string, unknown>)[col] as string | null;
    if (!path) {
      flags.push({ code: 'document_manquant', label: `${DOC_LABEL[kind]} manquant`, severity: 'moyen' });
      score += 20;
      continue;
    }
    const { data: file, error: dlErr } = await admin.storage.from(BUCKET).download(path);
    if (dlErr || !file) {
      console.error(`[analyze ${demande_id}] téléchargement impossible: ${kind} (${path}):`, dlErr?.message);
      flags.push({ code: 'document_illisible', label: `${DOC_LABEL[kind]} : fichier illisible ou inaccessible`, severity: 'moyen' });
      score += 20;
      continue;
    }
    hashes[kind] = await sha256Hex(await file.arrayBuffer());
  }

  // --- Barrière 1b : doublons INTERNES exacts (même fichier pour 2 catégories) — stop immédiat ---
  const presentHashes = Object.values(hashes).filter((h): h is string => !!h);
  const myHashes = new Set(presentHashes);
  if (presentHashes.length > 1 && myHashes.size < presentHashes.length) {
    const motif = 'Fraude documentaire : le même fichier a été fourni pour plusieurs documents différents (SHA-256 identique)';
    flags.push({ code: 'documents_identiques', label: motif, severity: 'élevé' });
    console.error(`[analyze ${demande_id}] REJET AUTO (barrière 1 - doublon exact interne):`, { hashes });
    const { error: upErr } = await admin.from('demandes_immatriculation').update({
      statut: STATUT_REJETEE,
      motif_rejet: motif,
      risk_score: 100,
      risk_level: 'élevé',
      risk_flags: flags,
      ai_recommendation: 'REJECT',
      ai_flags: flags.map((f) => f.code),
      doc_hashes: hashes,
      analyzed_at: new Date().toISOString(),
    }).eq('id', demande_id);
    if (upErr) console.error(`[analyze ${demande_id}] ÉCHEC persistance rejet:`, upErr.message);
    return json({ ok: true, risk_score: 100, risk_level: 'élevé', statut: STATUT_REJETEE, motif_rejet: motif, flags });
  }

  // --- Barrière 1c : réutilisation EXTERNE (autre compte) + téléphone partagé ---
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
    rejectReasons.push('document déjà utilisé par un autre compte');
  }
  if (phoneShared) {
    flags.push({ code: 'telephone_partage', label: 'Numéro de téléphone partagé avec un autre compte', severity: 'moyen' });
    score += 25;
  }

  // --- Barrières 2 et 3 : OCR NINA + cohérence des noms (micro-service d'inférence) ---
  let extracted: unknown = null;
  let inferenceReachable = false;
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
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 25_000);
      const res = await fetch(`${inferenceUrl.replace(/\/$/, '')}/v1/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-inference-secret': Deno.env.get('INFERENCE_SECRET') ?? '' },
        body: JSON.stringify({
          demande_id,
          documents,
          applicant: { nom: d.nom, prenom: d.prenom, telephone: d.telephone, adresse: d.adresse },
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`inference HTTP ${res.status}`);

      const out = await res.json() as InferenceResult;
      inferenceReachable = true;
      extracted = out.ocr ?? null;

      for (const c of out.checks ?? []) {
        flags.push({ code: c.code, label: c.label, severity: c.severity });
        score += Number(c.score_delta) || 0;
      }
      if ((out.checks ?? []).some((c) => c.code === 'documents_visuellement_identiques')) {
        rejectReasons.push('documents visuellement identiques fournis pour des pièces différentes (quasi-doublon photo)');
      }

      if (out.recommendation === 'REJECT') {
        const reasons = out.reject_reasons?.length ? out.reject_reasons : ['analyse documentaire défavorable'];
        rejectReasons.push(...reasons);
      }

      // trust (haut = fiable) -> risque (haut = risqué), fusionné sans écraser la barrière 1.
      if (typeof out.global_trust_score === 'number') {
        score = Math.max(score, 100 - Math.max(0, Math.min(100, Math.round(out.global_trust_score))));
      }
      console.log(`[analyze ${demande_id}] inférence OK: reco=${out.recommendation} trust=${out.global_trust_score} consistent=${out.consistency?.is_consistent}`);
    } catch (e) {
      // FAIL-SAFE : vérification indisponible => on N'ACCEPTE PAS par défaut.
      // Le statut reste 'en attente' (pas de rejet permanent pour une panne
      // transitoire) MAIS le paiement est bloqué côté webhook tant que
      // 'verification_indisponible' est présent dans risk_flags.
      console.error(`[analyze ${demande_id}] SERVICE D'INFERENCE INJOIGNABLE (fail-safe activé):`, (e as Error)?.message);
      flags.push({
        code: 'verification_indisponible',
        label: "Vérification documentaire indisponible — paiement bloqué jusqu'à nouvelle analyse ou contrôle manuel",
        severity: 'élevé',
      });
      score = Math.max(score, 50);
    }
  } else {
    console.warn(`[analyze ${demande_id}] INFERENCE_URL non configurée — seule la barrière anti-spam (1) est active.`);
  }

  score = Math.max(0, Math.min(100, score));
  const level = score >= 60 ? 'élevé' : score >= 25 ? 'moyen' : 'faible';
  const statut = rejectReasons.length > 0 ? STATUT_REJETEE : 'en attente';
  const recommendation = rejectReasons.length > 0 ? 'REJECT' : (inferenceReachable ? 'REVIEW_OR_APPROVE' : 'PENDING_VERIFICATION');
  const motif = rejectReasons.length > 0 ? rejectReasons.join(' ; ') : null;

  if (statut === STATUT_REJETEE) {
    console.error(`[analyze ${demande_id}] REJET AUTO (barrière 2/3): ${motif}`);
  } else {
    console.log(`[analyze ${demande_id}] statut=${statut} risque=${score}/100 (${level}) flags=[${flags.map((f) => f.code).join(', ')}]`);
  }

  // NB : statut_paiement volontairement absent — l'analyse ne touche jamais au paiement.
  const { error: upErr } = await admin.from('demandes_immatriculation').update({
    statut,
    motif_rejet: motif,
    risk_score: score,
    risk_level: level,
    risk_flags: flags,
    ai_recommendation: recommendation,
    ai_flags: flags.map((f) => f.code),
    doc_hashes: hashes,
    extracted_data: extracted,
    analyzed_at: new Date().toISOString(),
  }).eq('id', demande_id);
  if (upErr) {
    console.error(`[analyze ${demande_id}] ÉCHEC persistance analyse:`, upErr.message);
    return json({ error: `persistance: ${upErr.message}` }, 500);
  }

  return json({ ok: true, risk_score: score, risk_level: level, statut, motif_rejet: motif, flags });
});
