import { createClient } from 'jsr:@supabase/supabase-js@2';
import jpeg from 'npm:jpeg-js@0.4.4';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Hash perceptuel (average-hash 8x8 = 64 bits) calculé EN LOCAL (Deno, sans
// service externe). Suppose que l'app a redimensionné la capture côté client
// (voir app/immatriculation/index.tsx, compressDoc — 1600px) : un décodeur JPEG
// pur JS ne peut pas traiter une photo caméra pleine résolution (~12 Mpx) dans
// les limites de calcul de la fonction (vérifié empiriquement : WORKER_RESOURCE_LIMIT).
// Détecte « la même photo prise plusieurs fois » même si chaque capture produit
// un fichier différent octet-à-octet (invisible au hash SHA-256 exact).
function perceptualHashHex(bytes: Uint8Array): string | null {
  try {
    const img = jpeg.decode(bytes, { useTArray: true, maxResolutionInMP: 6 });
    const { width, height, data } = img; // RGBA
    const gray = new Float64Array(64);
    const cellW = width / 8, cellH = height / 8;
    for (let gy = 0; gy < 8; gy++) {
      for (let gx = 0; gx < 8; gx++) {
        let sum = 0, count = 0;
        const x0 = Math.floor(gx * cellW), x1 = Math.max(x0 + 1, Math.floor((gx + 1) * cellW));
        const y0 = Math.floor(gy * cellH), y1 = Math.max(y0 + 1, Math.floor((gy + 1) * cellH));
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const idx = (y * width + x) * 4;
            sum += 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
            count++;
          }
        }
        gray[gy * 8 + gx] = count > 0 ? sum / count : 0;
      }
    }
    const avg = gray.reduce((a, b) => a + b, 0) / 64;
    let bits = 0n;
    for (let i = 0; i < 64; i++) { bits = (bits << 1n) | (gray[i] >= avg ? 1n : 0n); }
    return bits.toString(16).padStart(16, '0');
  } catch (e) {
    console.warn('perceptualHashHex: décodage impossible (format non-JPEG, corrompu, ou trop volumineux):', (e as Error)?.message);
    return null;
  }
}

function hammingHex(a: string, b: string): number | null {
  try {
    let x = BigInt('0x' + a) ^ BigInt('0x' + b);
    let count = 0;
    while (x > 0n) { count += Number(x & 1n); x >>= 1n; }
    return count;
  } catch { return null; }
}
const HAMMING_NEAR_DUP = 8; // sur 64 bits ; marge un peu plus large que le service Python (captures caméra réelles)

const BUCKET = 'immatriculation';
const DOCS: Array<['identite' | 'identite_verso' | 'residence' | 'propriete' | 'dmc', string]> = [
  ['identite', 'piece_identite_url'],
  ['identite_verso', 'piece_identite_verso_url'],
  ['residence', 'certificat_residence_url'],
  ['propriete', 'justificatif_propriete_url'],
  ['dmc', 'dmc_url'],
];
const DOC_LABEL: Record<string, string> = {
  identite: "Pièce d'identité (recto)", identite_verso: "Pièce d'identité (verso)",
  residence: 'Certificat de résidence',
  propriete: 'Justificatif de propriété', dmc: 'Formulaire DMC',
};
const STATUT_REJETEE = 'rejetée';
const IDEMPOTENCY_WINDOW_MS = 15_000;
// Le service gratuit (Render free) peut être lent (démarrage à froid + OCR sur
// 5 images) : Supabase tolère des exécutions > 50s sans les tuer (observé
// empiriquement à 52.4s), donc on laisse une marge large avant d'abandonner.
const INFERENCE_TIMEOUT_MS = 90_000;

type Flag = { code: string; label: string; severity: string };
type InferenceResult = {
  ocr?: Record<string, { phash?: string | null; is_valid_nina?: boolean | null; is_expired?: boolean | null } | undefined>;
  checks?: Array<Flag & { score_delta?: number }>;
  global_trust_score?: number;
  recommendation?: 'APPROVE' | 'REVIEW' | 'REJECT';
  reject_reasons?: string[];
  consistency?: { is_consistent?: boolean; similarity_score?: number };
};

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const { demande_id } = (await req.json().catch(() => ({}))) as { demande_id?: string };
  if (!demande_id) return json({ error: 'demande_id requis' }, 400);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  let d: Record<string, unknown>;
  {
    const { data, error } = await admin.from('demandes_immatriculation').select('*').eq('id', demande_id).maybeSingle();
    if (error || !data) return json({ error: 'demande introuvable' }, 404);
    d = data;
  }

  if (d.analyzed_at) {
    const age = Date.now() - new Date(d.analyzed_at as string).getTime();
    if (age >= 0 && age < IDEMPOTENCY_WINDOW_MS) {
      console.log(`[analyze ${demande_id}] analyse récente (${age}ms) — réutilisation du résultat existant`);
      return json({ ok: true, risk_score: d.risk_score, risk_level: d.risk_level, statut: d.statut, motif_rejet: d.motif_rejet, flags: d.risk_flags ?? [], reused: true });
    }
  }

  // --- Réservation atomique : le trigger DB (au dépôt du dernier document) et
  // l'appel explicite du client arrivent quasi simultanément — sans garde, les
  // DEUX lancent CHACUN une analyse lourde (OCR EasyOCR) en parallèle sur le
  // même VPS, se disputant le CPU jusqu'à ce que les deux dépassent le délai
  // (observé en test réel : deux invocations à 51ms d'écart, ~93s chacune).
  // Seul le premier appel qui pose `analyzed_at = CLAIM_SENTINEL` (via un
  // UPDATE ... WHERE analyzed_at IS NULL, atomique au niveau ligne côté
  // Postgres) démarre réellement l'analyse ; le perdant ATTEND le résultat du
  // gagnant au lieu d'abandonner immédiatement (pour ne jamais renvoyer une
  // réponse obsolète au client qui relit la ligne juste après).
  const CLAIM_SENTINEL = '9999-12-31T23:59:59.000Z';
  if (!d.analyzed_at) {
    const { data: claimed } = await admin
      .from('demandes_immatriculation')
      .update({ analyzed_at: CLAIM_SENTINEL })
      .eq('id', demande_id)
      .is('analyzed_at', null)
      .select('id')
      .maybeSingle();

    if (!claimed) {
      console.log(`[analyze ${demande_id}] déjà réservée par un appel concurrent — attente du résultat`);
      const deadline = Date.now() + 100_000;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 2000));
        const { data: fresh } = await admin.from('demandes_immatriculation').select('*').eq('id', demande_id).maybeSingle();
        if (fresh?.analyzed_at && fresh.analyzed_at !== CLAIM_SENTINEL) {
          return json({ ok: true, risk_score: fresh.risk_score, risk_level: fresh.risk_level, statut: fresh.statut, motif_rejet: fresh.motif_rejet, flags: fresh.risk_flags ?? [], reused: true });
        }
      }
      console.error(`[analyze ${demande_id}] attente du résultat concurrent expirée (100s)`);
      return json({ error: 'analyse concurrente : délai dépassé' }, 504);
    }
  }

  const hashes: Record<string, string | null> = { identite: null, identite_verso: null, residence: null, propriete: null, dmc: null };
  const phashes: Record<string, string | null> = { identite: null, identite_verso: null, residence: null, propriete: null, dmc: null };
  const flags: Flag[] = [];
  const rejectReasons: string[] = [];
  let score = 0;

  // --- Barrière 1a : téléchargement (SHA-256 exact + pHash local) + complétude ---
  // NB : le fichier téléchargé est celui envoyé par l'app, déjà redimensionné à
  // 1600px côté client (voir compressDoc dans app/immatriculation/index.tsx) —
  // sans quoi le décodage JPEG pur JS dépasse les ressources de la fonction.
  const documentType = String(d.type_piece_identite || 'biometrique');
  // Le passeport tient sur UNE seule page (photo + nom + MRZ tous au même
  // endroit) — contrairement à la carte biométrique et au permis, il n'a pas
  // de verso à fournir. Ne pas signaler son absence comme un manque.
  const versoOptional = documentType === 'passeport';

  for (const [kind, col] of DOCS) {
    const path = (d as Record<string, unknown>)[col] as string | null;
    if (!path) {
      if (kind === 'identite_verso' && versoOptional) continue;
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
    const bytes = new Uint8Array(await file.arrayBuffer());
    hashes[kind] = await sha256Hex(bytes.buffer);
    phashes[kind] = perceptualHashHex(bytes);
  }

  // --- Barrière 1b : doublons INTERNES (fichier EXACT, ou photo quasi-identique
  // reprise pour 2 catégories différentes) — stop immédiat, TOUJOURS actif. ---
  const presentHashes = Object.values(hashes).filter((h): h is string => !!h);
  const myHashes = new Set(presentHashes);
  const exactDup = presentHashes.length > 1 && myHashes.size < presentHashes.length;

  // Le recto et le verso d'UNE MÊME carte se ressemblent forcément (même carte,
  // même fond, même cadrage) : à la résolution grossière du hash perceptuel
  // (8x8), ils tombent sous le seuil de quasi-doublon alors que ce sont deux
  // photos légitimes. On EXCLUT donc explicitement cette paire de la détection
  // visuelle (le doublon EXACT byte-à-byte reste vérifié pour toutes les paires).
  const isRectoVersoPair = (a: string, b: string) => {
    const s = new Set([a, b]);
    return s.has('identite') && s.has('identite_verso');
  };

  let nearDupPair: [string, string] | null = null;
  const kinds = Object.keys(phashes);
  for (let i = 0; i < kinds.length && !nearDupPair; i++) {
    for (let j = i + 1; j < kinds.length; j++) {
      if (isRectoVersoPair(kinds[i], kinds[j])) continue;
      const ha = phashes[kinds[i]], hb = phashes[kinds[j]];
      if (!ha || !hb) continue;
      const dist = hammingHex(ha, hb);
      if (dist !== null && dist <= HAMMING_NEAR_DUP) { nearDupPair = [kinds[i], kinds[j]]; break; }
    }
  }

  if (exactDup || nearDupPair) {
    const motif = exactDup
      ? 'Fraude documentaire : le même fichier a été fourni pour plusieurs documents différents (SHA-256 identique)'
      : `Fraude documentaire : ${DOC_LABEL[nearDupPair![0]]} et ${DOC_LABEL[nearDupPair![1]]} semblent être la même photo (quasi-doublon visuel)`;
    flags.push({ code: exactDup ? 'documents_identiques' : 'documents_visuellement_identiques', label: motif, severity: 'élevé' });
    console.error(`[analyze ${demande_id}] REJET AUTO (barrière 1 - doublon ${exactDup ? 'exact' : 'visuel'}):`, { hashes, phashes });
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

  // --- Barrières 2 et 3 : OCR NINA + MRZ verso + cohérence des noms (micro-service d'inférence) ---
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
      const timer = setTimeout(() => controller.abort(), INFERENCE_TIMEOUT_MS);
      const res = await fetch(`${inferenceUrl.replace(/\/$/, '')}/v1/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-inference-secret': Deno.env.get('INFERENCE_SECRET') ?? '' },
        body: JSON.stringify({
          demande_id,
          document_type: documentType,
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
      if (out.recommendation === 'REJECT') {
        const reasons = out.reject_reasons?.length ? out.reject_reasons : ['analyse documentaire défavorable'];
        rejectReasons.push(...reasons);
      }
      if (typeof out.global_trust_score === 'number') {
        score = Math.max(score, 100 - Math.max(0, Math.min(100, Math.round(out.global_trust_score))));
      }
      console.log(`[analyze ${demande_id}] inférence OK: reco=${out.recommendation} trust=${out.global_trust_score} consistent=${out.consistency?.is_consistent}`);
    } catch (e) {
      console.error(`[analyze ${demande_id}] SERVICE D'INFERENCE INJOIGNABLE (fail-safe activé):`, (e as Error)?.message);
      flags.push({
        code: 'verification_indisponible',
        label: "Vérification documentaire indisponible — paiement bloqué jusqu'à nouvelle analyse ou contrôle manuel",
        severity: 'élevé',
      });
      score = Math.max(score, 50);
    }
  } else {
    console.warn(`[analyze ${demande_id}] INFERENCE_URL non configurée — barrières 2/3 (OCR NINA, MRZ, cohérence des noms) INACTIVES. Seule la barrière 1 (anti-spam/doublon) protège cette demande.`);
    flags.push({
      code: 'ocr_non_verifie',
      label: "L'authenticité de la pièce et la cohérence du nom n'ont PAS été vérifiées (service d'analyse documentaire non connecté) — contrôle manuel requis",
      severity: 'élevé',
    });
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
