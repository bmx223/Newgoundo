import { createClient } from 'jsr:@supabase/supabase-js@2';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

// Envoie une notification push Expo pour UNE ligne de la table `notifications`.
// Appelée par le trigger `trg_push_on_notification` (via pg_net) à chaque insert,
// ce qui unifie le push pour toutes les sources (message agent, changement de statut…).
Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const expectedSecret = Deno.env.get('WEBHOOK_SECRET');
  if (expectedSecret && req.headers.get('x-webhook-secret') !== expectedSecret) {
    return json({ error: 'Unauthorized' }, 401);
  }

  const payload = await req.json().catch(() => null);
  const record = payload?.record;
  if (!record?.user_id) return json({ skipped: 'no user' });

  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  );

  const { data: profile } = await admin
    .from('profiles')
    .select('push_token')
    .eq('id', record.user_id)
    .maybeSingle();

  if (!profile?.push_token) return json({ skipped: 'no token' });

  const res = await fetch('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      to: profile.push_token,
      title: record.titre,
      body: record.corps ?? '',
      sound: 'default',
      data: record.data ?? {},
    }),
  });

  return json({ ok: true, expo_status: res.status });
});
