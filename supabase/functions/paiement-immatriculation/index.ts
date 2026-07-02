import { createClient } from 'jsr:@supabase/supabase-js@2';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

// Confirmation de paiement (Trésor Pay ML, ou tout fournisseur).
// Le fournisseur appelle ce point d'entrée en notification (webhook) après paiement.
// Marque la demande comme payée -> elle devient visible/traitable par l'agent.
//
// VERROU FAIL-SAFE (obligatoire) : ce point d'entrée est le SEUL endroit qui
// touche à de l'argent. Même si l'interface mobile empêche déjà le clic sur
// « Payer » pour une demande rejetée, on ne fait JAMAIS confiance au client :
// on revalide côté serveur, juste avant d'enregistrer le paiement, que la
// demande n'est ni rejetée, ni en attente de vérification document ne s'étant
// jamais terminée avec succès (panne du service d'inférence). Dans ces deux
// cas, le paiement est REFUSÉ (409), quoi que dise l'appelant.
Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const expected = Deno.env.get('PAYMENT_SECRET');
  if (expected && req.headers.get('x-payment-secret') !== expected) {
    return json({ error: 'Unauthorized' }, 401);
  }

  const body = (await req.json().catch(() => ({}))) as {
    tracking?: string; demande_id?: string; statut?: string; reference?: string;
  };
  const statut = (body.statut || 'paye').toLowerCase();
  const paid = statut === 'paye' || statut === 'success' || statut === 'ok';

  if (!body.tracking && !body.demande_id) return json({ error: 'tracking ou demande_id requis' }, 400);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  let q = admin.from('demandes_immatriculation').select('id, statut, risk_flags, analyzed_at, statut_paiement').limit(1);
  q = body.demande_id ? q.eq('id', body.demande_id) : q.eq('tracking', body.tracking!);
  const { data: found } = await q.maybeSingle();
  if (!found) return json({ error: 'demande introuvable' }, 404);

  if (paid) {
    // 1) Jamais payer une demande déjà REJETÉE (fraude avérée ou motif bloquant).
    const statutNorm = String(found.statut || '').toLowerCase();
    if (statutNorm.startsWith('rejet')) {
      console.error(`[paiement] REFUSÉ (demande=${found.id}): statut='${found.statut}' — paiement d'une demande rejetée impossible.`);
      return json({ error: 'Cette demande a été rejetée ; le paiement ne peut pas être enregistré.', code: 'DEMANDE_REJETEE' }, 409);
    }

    // 2) Jamais payer une demande dont la vérification documentaire n'a JAMAIS
    //    abouti (analyse jamais lancée, ou service d'inférence injoignable lors
    //    du dernier passage) — principe fail-safe : pas d'acceptation par défaut.
    if (!found.analyzed_at) {
      console.error(`[paiement] REFUSÉ (demande=${found.id}): aucune analyse complétée (analyzed_at null).`);
      return json({ error: "La vérification documentaire n'a pas encore été effectuée ; réessayez plus tard.", code: 'ANALYSE_MANQUANTE' }, 409);
    }
    const flags = Array.isArray(found.risk_flags) ? found.risk_flags as Array<{ code?: string }> : [];
    if (flags.some((f) => f?.code === 'verification_indisponible')) {
      console.error(`[paiement] REFUSÉ (demande=${found.id}): dernière analyse marquée 'verification_indisponible'.`);
      return json({ error: "La vérification documentaire a échoué (service indisponible) ; une nouvelle analyse est requise avant paiement.", code: 'VERIFICATION_INDISPONIBLE' }, 409);
    }
  }

  const { error } = await admin.from('demandes_immatriculation').update({
    statut_paiement: paid ? 'paye' : 'echoue',
    paiement_ref: body.reference ?? null,
    paid_at: paid ? new Date().toISOString() : null,
  }).eq('id', found.id);
  if (error) return json({ error: error.message }, 500);

  console.log(`[paiement] demande=${found.id} statut_paiement=${paid ? 'paye' : 'echoue'} reference=${body.reference ?? '-'}`);
  return json({ ok: true, demande_id: found.id, statut_paiement: paid ? 'paye' : 'echoue' });
});
