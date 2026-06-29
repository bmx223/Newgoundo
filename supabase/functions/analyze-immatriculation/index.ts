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

// Moteur Phase 1 : contrôles sans ML (réutilisation de doc, demandeur dupliqué,
// complétude). OCR/ELA/face arriveront en Phase 1b et écriront les mêmes champs.
Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const { demande_id } = (await req.json().catch(() => ({}))) as { demande_id?: string };
  if (!demande_id) return json({ error: 'demande_id requis' }, 400);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const { data: d, error } = await admin.from('demandes_immatriculation').select('*').eq('id', demande_id).maybeSingle();
  if (error || !d) return json({ error: 'demande introuvable' }, 404);

  // 1) Empreintes SHA-256 des documents présents.
  const hashes: Record<string, string | null> = { identite: null, residence: null, propriete: null, dmc: null };
  const flags: Array<{ code: string; label: string; severity: string }> = [];
  let score = 0;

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

  const myHashes = new Set(Object.values(hashes).filter((h): h is string => !!h));

  // 2) Comparaison aux autres demandes (réutilisation de document + téléphone partagé).
  const { data: others } = await admin
    .from('demandes_immatriculation')
    .select('id,user_id,telephone,doc_hashes')
    .neq('id', demande_id);

  let reused = false;
  let phoneShared = false;
  for (const o of others ?? []) {
    const oh = (o.doc_hashes ?? {}) as Record<string, string | null>;
    const otherSet = new Set(Object.values(oh).filter((h): h is string => !!h));
    if (o.user_id !== d.user_id && [...myHashes].some((h) => otherSet.has(h))) reused = true;
    if (o.user_id !== d.user_id && o.telephone && o.telephone === d.telephone) phoneShared = true;
  }
  if (reused) {
    flags.push({ code: 'document_reutilise', label: 'Document déjà utilisé par un autre compte', severity: 'élevé' });
    score += 60;
  }
  if (phoneShared) {
    flags.push({ code: 'telephone_partage', label: 'Numéro de téléphone partagé avec un autre compte', severity: 'moyen' });
    score += 25;
  }

  score = Math.min(100, score);
  const level = score >= 60 ? 'élevé' : score >= 25 ? 'moyen' : 'faible';

  await admin.from('demandes_immatriculation').update({
    risk_score: score,
    risk_level: level,
    risk_flags: flags,
    doc_hashes: hashes,
    analyzed_at: new Date().toISOString(),
  }).eq('id', demande_id);

  return json({ ok: true, risk_score: score, risk_level: level, flags });
});
