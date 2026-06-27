import { colors } from '../theme';
import { GraviteLevel } from './database.types';

/**
 * Source unique des catégories d'incident et des niveaux de gravité.
 * À garder aligné avec le référentiel `categories` de supabase/schema.sql.
 */
export interface CategoryDef {
  id: string;
  label: string;
  emoji: string;
  color: string;
}

export const CATEGORIES: CategoryDef[] = [
  { id: 'fire', label: 'Incendie', emoji: '🔥', color: '#E53935' },
  { id: 'flood', label: 'Inondation', emoji: '🌊', color: '#3B82F6' },
  { id: 'accident', label: 'Accident', emoji: '🚗', color: '#F59E0B' },
  { id: 'power', label: 'Panne', emoji: '⚡', color: '#0F9D58' },
  { id: 'security', label: 'Sécurité', emoji: '🛡️', color: '#8B5CF6' },
  { id: 'other', label: 'Autre', emoji: '📂', color: '#64748B' },
];

// Catégories non proposées à la sélection manuelle (générées par d'autres flux,
// ex. le signalement de vol depuis « Mes Véhicules »), mais à afficher correctement.
const EXTRA_CATEGORIES: CategoryDef[] = [
  { id: 'vol_vehicule', label: 'Vol de véhicule', emoji: '🚨', color: '#E53935' },
];

const CATEGORY_BY_ID: Record<string, CategoryDef> = [...CATEGORIES, ...EXTRA_CATEGORIES].reduce(
  (acc, c) => ({ ...acc, [c.id]: c }),
  {} as Record<string, CategoryDef>
);

/** Catégorie par identifiant, avec repli sur « Autre ». */
export function getCategory(id?: string | null): CategoryDef {
  return (id && CATEGORY_BY_ID[id]) || CATEGORY_BY_ID.other;
}

export interface GraviteDef {
  id: GraviteLevel;
  label: string;
  color: string;
}

export const GRAVITES: GraviteDef[] = [
  { id: 'faible', label: 'Faible', color: colors.success },
  { id: 'moyenne', label: 'Moyenne', color: colors.warning },
  { id: 'haute', label: 'Haute', color: '#F97316' },
  { id: 'critique', label: 'Critique', color: colors.danger },
];

const GRAVITE_BY_ID: Record<string, GraviteDef> = GRAVITES.reduce(
  (acc, g) => ({ ...acc, [g.id]: g }),
  {} as Record<string, GraviteDef>
);

/** Niveau de gravité par identifiant, avec repli sur « Moyenne ». */
export function getGravite(id?: string | null): GraviteDef {
  return (id && GRAVITE_BY_ID[id]) || GRAVITE_BY_ID.moyenne;
}
