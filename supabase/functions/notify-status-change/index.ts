// GOUNDO — Edge Function : notifie le citoyen quand le statut de son
// signalement change.
//
// Déclenchée par un **Database Webhook** Supabase sur UPDATE de
// `public.denonciations` (voir docs/DEPLOYMENT.md). Envoie une notification
// push (Expo Push API) et enregistre une notification in-app.
//
// Déploiement :
//   supabase functions deploy notify-status-change
// (SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont injectés automatiquement.
//  Optionnel : définir WEBHOOK_SECRET et le renvoyer dans l'en-tête
//  `x-webhook-secret` du webhook pour authentifier l'appel.)

import { createClient } from 'jsr:@supabase/supabase-js@2';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const STATUS_LABELS: Record<string, string> = {
  'en cours': 'En cours de traitement',
  'traité avec succès': 'Traité avec succès',
  'rejeté': 'Rejeté',
};

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  // Authentification optionnelle du webhook.
  const expectedSecret = Deno.env.get('WEBHOOK_SECRET');
  if (expectedSecret && req.headers.get('x-webhook-secret') !== expectedSecret) {
    return json({ error: 'Unauthorized' }, 401);
  }

  const payload = await req.json().catch(() => null);
  const record = payload?.record;
  const oldRecord = payload?.old_record;
  if (!record) return json({ skipped: 'no record' });
  if (oldRecord && oldRecord.status === record.status) return json({ skipped: 'status unchanged' });
  if (!record.user_id) return json({ skipped: 'no user' });

  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  );

  const statusLabel = STATUS_LABELS[record.status] ?? record.status;
  const title = 'Mise à jour de votre signalement';
  const body = `${record.tracking_number} : ${statusLabel}`;
  const data = { denonciation_id: record.id, status: record.status };

  // Notification in-app (persistée).
  await admin.from('notifications').insert({
    user_id: record.user_id,
    titre: title,
    corps: body,
    data,
  });

  // Notification push (si l'utilisateur a un token).
  const { data: profile } = await admin
    .from('profiles')
    .select('push_token')
    .eq('id', record.user_id)
    .maybeSingle();

  if (profile?.push_token) {
    await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        to: profile.push_token,
        title,
        body,
        sound: 'default',
        data,
      }),
    });
  }

  return json({ ok: true });
});
