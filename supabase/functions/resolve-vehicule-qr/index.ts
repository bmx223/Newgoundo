import { createClient } from 'jsr:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type, authorization',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function extractToken(payload?: string | null): string | null {
  if (!payload) return null;
  const prefix = 'goundo:vehicule:v1:';
  if (!payload.startsWith(prefix)) return null;
  return payload.slice(prefix.length);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  // Réservé aux agents de contrôle habilités : ce point d'accès renvoie des
  // données personnelles du propriétaire (téléphone, châssis, plaque). Sans
  // cette vérification, n'importe qui ayant photographié le QR d'un véhicule
  // pourrait appeler la fonction directement (curl/Postman) sans passer par
  // l'app agent — voir supabase/functions/delete-account pour le même schéma
  // d'authentification JWT.
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return json({ error: 'Authentification requise.' }, 401);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json({ error: 'Configuration Supabase manquante pour la fonction Edge' }, 500);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const {
    data: { user },
    error: userError,
  } = await userClient.auth.getUser();
  if (userError || !user) return json({ error: 'Session invalide.' }, 401);

  const admin = createClient(supabaseUrl, serviceRoleKey);

  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();
  if (profileError) return json({ error: profileError.message }, 500);

  const role = profile?.role;
  if (role !== 'agent' && role !== 'admin') {
    await admin.from('audit_logs').insert({
      user_id: user.id,
      action: 'resolve_vehicule_qr_denied',
      entity: 'vehicule',
      metadata: { role: role ?? null },
    });
    return json({ error: 'Accès réservé aux agents habilités.' }, 403);
  }

  const { payload, token } = (await req.json().catch(() => ({}))) as { payload?: string; token?: string };
  const resolvedToken = token ?? extractToken(payload);
  if (!resolvedToken) return json({ error: 'payload ou token requis' }, 400);

  const { data, error } = await admin
    .from('vehicules')
    .select('id, user_id, type_vehicule, marque, modele, numero_chassis, numero_immatriculation, numero_proprietaire, qr_token, qr_payload, vole, date_vol, vol_tracking, created_at')
    .eq('qr_token', resolvedToken)
    .maybeSingle();

  if (error) return json({ error: error.message }, 500);
  if (!data) return json({ error: 'véhicule introuvable' }, 404);

  // Traçabilité des contrôles : qui a résolu quel véhicule, et quand — et si le
  // véhicule était déclaré volé au moment du contrôle (utile pour un audit a
  // posteriori même si l'agent n'a pas donné suite sur le terrain).
  await admin.from('audit_logs').insert({
    user_id: user.id,
    action: 'resolve_vehicule_qr',
    entity: 'vehicule',
    entity_id: data.id,
    metadata: { vole: data.vole },
  });

  return json({ ok: true, vehicule: data });
});
