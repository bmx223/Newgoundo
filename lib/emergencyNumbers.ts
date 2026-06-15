/**
 * Numéros d'urgence officiels du Mali.
 * Source unique — utilisée par le menu SOS (composant EmergencyModal).
 */
export interface EmergencyNumber {
  nom: string;
  numero: string;
  description: string;
  emoji: string;
}

export const EMERGENCY_NUMBERS: EmergencyNumber[] = [
  {
    nom: 'Police Nationale',
    numero: '101',
    description: 'Sécurité urbaine et urgences de police',
    emoji: '👮',
  },
  {
    nom: 'Gendarmerie Nationale',
    numero: '111',
    description: 'Sécurité routière, zones rurales et périurbaines',
    emoji: '🪖',
  },
  {
    nom: 'Protection Civile (Sapeurs-Pompiers)',
    numero: '122',
    description: 'Secours médical, accidents, incendies et catastrophes',
    emoji: '🚒',
  },
  {
    nom: 'Garde Nationale',
    numero: '145',
    description: 'Interventions de sécurité et renforts',
    emoji: '🛡️',
  },
];
