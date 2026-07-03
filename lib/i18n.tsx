import React, { createContext, useCallback, useContext, useEffect, useState, ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocales } from 'expo-localization';

/**
 * Fondation d'internationalisation légère (sans dépendance lourde).
 * Le français est complet ; le bambara est un squelette à repli automatique
 * sur le français — à compléter par un locuteur natif (ne pas inventer de
 * traductions dans une application de sécurité citoyenne).
 */
export type AppLocale = 'fr' | 'bm';

export const SUPPORTED_LOCALES: { code: AppLocale; label: string }[] = [
  { code: 'fr', label: 'Français' },
  { code: 'bm', label: 'Bambara' },
];

const STORAGE_KEY = 'app_locale';

type Dict = Record<string, string>;

const fr: Dict = {
  'tabs.home': 'Accueil',
  'tabs.report': 'Signaler',
  'tabs.tracking': 'Suivi',
  'tabs.news': 'Actualités',
  'tabs.profile': 'Profil',

  'welcome.tagline': 'Sécurité & Signalement en temps réel',
  'welcome.subtitle': 'Votre sécurité, notre priorité.',
  'welcome.official': 'République du Mali · Ministère de la Sécurité et de la Protection Civile',
  'welcome.hero.badge': "Assistance d'urgence 24h/24",
  'welcome.hero.text': 'En cas de danger, alertez instantanément les services compétents et partagez votre position en temps réel.',
  'welcome.feature.report.title': 'Signaler une Urgence',
  'welcome.feature.report.desc': 'Envoyez des alertes instantanées avec votre position exacte.',
  'welcome.feature.track.title': 'Suivi en Temps Réel',
  'welcome.feature.track.desc': "Suivez l'état de vos demandes et la position des secours.",
  'welcome.feature.news.title': 'Actualités & Conseils',
  'welcome.feature.news.desc': 'Restez informé des consignes de sécurité autour de vous.',
  'welcome.why.title': 'Pourquoi choisir GOUNDO ?',
  'welcome.why.geo': 'Géolocalisation précise',
  'welcome.why.alerts': 'Alertes instantanées',
  'welcome.why.fast': 'Intervention rapide',
  'welcome.why.secure': 'Données sécurisées',
  'welcome.cta': 'Commencer',

  'profile.settings': 'Paramètres',
  'profile.language': 'Langue',
  'profile.chooseLanguage': 'Choisir la langue',

  'common.cancel': 'Annuler',
};

// Bambara : clés absentes => repli automatique sur le français.
// TODO(i18n): traductions à fournir par un locuteur natif.
const bm: Dict = {};

const DICTS: Record<AppLocale, Dict> = { fr, bm };

interface I18nContextValue {
  locale: AppLocale;
  setLocale: (locale: AppLocale) => Promise<void>;
  t: (key: string, params?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue | undefined>(undefined);

function resolveDeviceLocale(): AppLocale {
  const code = getLocales()[0]?.languageCode;
  return code === 'bm' ? 'bm' : 'fr';
}

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<AppLocale>('fr');

  useEffect(() => {
    (async () => {
      const saved = await AsyncStorage.getItem(STORAGE_KEY);
      if (saved === 'fr' || saved === 'bm') setLocaleState(saved);
      else setLocaleState(resolveDeviceLocale());
    })();
  }, []);

  const setLocale = useCallback(async (next: AppLocale) => {
    setLocaleState(next);
    await AsyncStorage.setItem(STORAGE_KEY, next);
  }, []);

  const t = useCallback(
    (key: string, params?: Record<string, string | number>) => {
      const raw = DICTS[locale][key] ?? DICTS.fr[key] ?? key;
      if (!params) return raw;
      return raw.replace(/\{(\w+)\}/g, (_, k) => String(params[k] ?? `{${k}}`));
    },
    [locale]
  );

  return <I18nContext.Provider value={{ locale, setLocale, t }}>{children}</I18nContext.Provider>;
}

export function useTranslation(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useTranslation doit être utilisé à l’intérieur d’un LocaleProvider.');
  return ctx;
}
