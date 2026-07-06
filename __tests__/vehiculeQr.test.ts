import { buildVehiculeQrPayload, createVehiculeQrToken, extractVehiculeQrToken } from '../lib/vehiculeQr';

describe('vehicule QR helpers', () => {
  it('builds an opaque payload and extracts the token', () => {
    const token = 'veh_abc123';
    const payload = buildVehiculeQrPayload(token);

    expect(payload.startsWith('goundo:vehicule:v1:')).toBe(true);
    expect(extractVehiculeQrToken(payload)).toBe(token);
  });

  it('creates a token with the expected prefix', () => {
    const token = createVehiculeQrToken();

    expect(token.startsWith('veh_')).toBe(true);
    expect(token.length).toBeGreaterThan(10);
  });

  it('creates cryptographically random, non-repeating tokens', () => {
    const tokenA = createVehiculeQrToken();
    const tokenB = createVehiculeQrToken();

    expect(tokenA).not.toBe(tokenB);
    // veh_<timestamp>_<32 caractères hex = 16 octets d'aléa>
    expect(tokenA).toMatch(/^veh_\d+_[0-9a-f]{32}$/);
  });
});
