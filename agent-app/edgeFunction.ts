export function buildResolveVehiculeQrUrl(baseUrl?: string | null): string {
  const normalized = (baseUrl ?? '').trim().replace(/\/+$/, '');
  if (normalized) {
    return `${normalized}/functions/v1/resolve-vehicule-qr`;
  }

  return 'https://YOUR_SUPABASE_EDGE_FUNCTION_URL/functions/v1/resolve-vehicule-qr';
}
