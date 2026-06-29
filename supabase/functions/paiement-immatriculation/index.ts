import { createClient } from 'jsr:@supabase/supabase-js@2';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

// Confirmation de paiement (Trésor Pay ML, ou tout fournisseur).
// Le fournisseur appelle ce point d'entrée en notification (webhook) après paiement.
// Marque la demande comme payée -> elle devient visible/traitable par l'agent.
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
  let q = admin.from('demandes_immatriculation').select('id').limit(1);
  q = body.demande_id ? q.eq('id', body.demande_id) : q.eq('tracking', body.tracking!);
  const { data: found } = await q.maybeSingle();
  if (!found) return json({ error: 'demande introuvable' }, 404);

  const { error } = await admin.from('demandes_immatriculation').update({
    statut_paiement: paid ? 'paye' : 'echoue',
    paiement_ref: body.reference ?? null,
    paid_at: paid ? new Date().toISOString() : null,
  }).eq('id', found.id);
  if (error) return json({ error: error.message }, 500);

  return json({ ok: true, demande_id: found.id, statut_paiement: paid ? 'paye' : 'echoue' });
});
