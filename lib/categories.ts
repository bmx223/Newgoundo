import type { ComponentProps } from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colors } from '../theme';
import { GraviteLevel } from './database.types';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

/**
 * Source unique des catégories d'incident et des niveaux de gravité.
 * À garder aligné avec le référentiel `categories` de supabase/schema.sql.
 *
 * `icon`/`iconOutline` : certains pictogrammes MDI n'ont pas de variante
 * contour dédiée (fire, waves, car-emergency, car-off) — dans ce cas les deux
 * champs pointent vers la même icône, la sélection se distinguant par la
 * couleur/le fond du chip plutôt que par un changement de tracé.
 */
export interface CategoryDef {
  id: string;
  label: string;
  /** Conservé pour les contextes texte seul (ex. réponses de l'assistant). */
  emoji: string;
  icon: IconName;
  iconOutline: IconName;
  color: string;
}

export const CATEGORIES: CategoryDef[] = [
  { id: 'fire', label: 'Incendie', emoji: '🔥', icon: 'fire', iconOutline: 'fire', color: '#E53935' },
  { id: 'flood', label: 'Inondation', emoji: '🌊', icon: 'waves', iconOutline: 'waves', color: '#3B82F6' },
  { id: 'accident', label: 'Accident', emoji: '🚗', icon: 'car-emergency', iconOutline: 'car-emergency', color: '#F59E0B' },
  { id: 'power', label: 'Panne', emoji: '⚡', icon: 'flash', iconOutline: 'flash-outline', color: '#0F9D58' },
  { id: 'security', label: 'Sécurité', emoji: '🛡️', icon: 'shield-alert', iconOutline: 'shield-alert-outline', color: '#8B5CF6' },
  { id: 'other', label: 'Autre', emoji: '📂', icon: 'dots-horizontal-circle', iconOutline: 'dots-horizontal-circle-outline', color: '#64748B' },
];

// Catégories non proposées à la sélection manuelle (générées par d'autres flux,
// ex. le signalement de vol depuis « Mes Véhicules »), mais à afficher correctement.
const EXTRA_CATEGORIES: CategoryDef[] = [
  { id: 'vol_vehicule', label: 'Vol de véhicule', emoji: '🚨', icon: 'car-off', iconOutline: 'car-off', color: '#E53935' },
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
  /** Jauge à remplissage croissant (faible → critique) : renforce la lecture de l'échelle. */
  icon: IconName;
  iconOutline: IconName;
  color: string;
}

export const GRAVITES: GraviteDef[] = [
  { id: 'faible', label: 'Faible', icon: 'gauge-empty', iconOutline: 'gauge-empty', color: colors.success },
  { id: 'moyenne', label: 'Moyenne', icon: 'gauge-low', iconOutline: 'gauge-low', color: colors.warning },
  { id: 'haute', label: 'Haute', icon: 'gauge', iconOutline: 'gauge', color: '#F97316' },
  { id: 'critique', label: 'Critique', icon: 'gauge-full', iconOutline: 'gauge-full', color: colors.danger },
];

const GRAVITE_BY_ID: Record<string, GraviteDef> = GRAVITES.reduce(
  (acc, g) => ({ ...acc, [g.id]: g }),
  {} as Record<string, GraviteDef>
);

/** Niveau de gravité par identifiant, avec repli sur « Moyenne ». */
export function getGravite(id?: string | null): GraviteDef {
  return (id && GRAVITE_BY_ID[id]) || GRAVITE_BY_ID.moyenne;
}
