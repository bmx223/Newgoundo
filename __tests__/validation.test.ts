import {
  normalizePhone,
  validatePhone,
  validateEmail,
  validateOtp,
  validateDescription,
  sanitizeText,
  DESCRIPTION_MIN,
} from '../lib/validation';

describe('normalizePhone', () => {
  it('ajoute l\'indicatif malien par défaut', () => {
    expect(normalizePhone('80123456')).toBe('+22380123456');
  });
  it('conserve un numéro déjà au format E.164', () => {
    expect(normalizePhone('+22380123456')).toBe('+22380123456');
  });
  it('retire les espaces et séparateurs', () => {
    expect(normalizePhone('80 12 34 56')).toBe('+22380123456');
  });
});

describe('validatePhone', () => {
  it('rejette un numéro trop court', () => {
    expect(validatePhone('123')).not.toBeNull();
  });
  it('accepte un numéro valide', () => {
    expect(validatePhone('80123456')).toBeNull();
  });
});

describe('validateEmail', () => {
  it('rejette une adresse invalide', () => {
    expect(validateEmail('pas-un-email')).not.toBeNull();
    expect(validateEmail('a@b')).not.toBeNull();
  });
  it('accepte une adresse valide', () => {
    expect(validateEmail('citoyen@exemple.com')).toBeNull();
  });
});

describe('validateOtp', () => {
  it('rejette un code non numérique', () => {
    expect(validateOtp('12ab')).not.toBeNull();
  });
  it('accepte un code à 6 chiffres', () => {
    expect(validateOtp('123456')).toBeNull();
  });
});

describe('validateDescription', () => {
  it('rejette une description trop courte', () => {
    expect(validateDescription('court')).not.toBeNull();
  });
  it('accepte une description valide', () => {
    expect(validateDescription('a'.repeat(DESCRIPTION_MIN))).toBeNull();
  });
});

describe('sanitizeText', () => {
  it('tronque à la longueur maximale', () => {
    expect(sanitizeText('abcdef', 3)).toBe('abc');
  });
  it('supprime les espaces superflus', () => {
    expect(sanitizeText('  texte  ')).toBe('texte');
  });
});
