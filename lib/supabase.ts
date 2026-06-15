import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { Database } from './database.types';

// Valeurs de repli « placeholder » (et non chaînes vides) : createClient() lève
// une exception si l'URL est vide — ce qui plantait l'app au démarrage dans un
// build sans variables d'environnement (écran blanc). Avec un placeholder valide,
// createClient n'échoue pas et `isSupabaseConfigured` reste false → mode démo.
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key';

/**
 * Vrai si la configuration Supabase est absente ou de type placeholder.
 * Dans ce cas l'application bascule en « mode démo » (stockage local).
 */
export const isSupabaseConfigured =
  !!supabaseUrl &&
  !!supabaseAnonKey &&
  !supabaseUrl.includes('placeholder') &&
  supabaseUrl.startsWith('http');

export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
