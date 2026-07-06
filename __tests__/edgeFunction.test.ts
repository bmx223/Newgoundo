import { buildResolveVehiculeQrUrl } from '../agent-app/edgeFunction';

describe('edge function URL helper', () => {
  it('builds the function URL from a Supabase project url', () => {
    expect(buildResolveVehiculeQrUrl('https://example.supabase.co')).toBe('https://example.supabase.co/functions/v1/resolve-vehicule-qr');
  });

  it('falls back to the placeholder endpoint when no base url is provided', () => {
    expect(buildResolveVehiculeQrUrl('')).toBe('https://YOUR_SUPABASE_EDGE_FUNCTION_URL/functions/v1/resolve-vehicule-qr');
  });
});
