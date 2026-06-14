import React, { createContext, useCallback, useContext, useEffect, useState, ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

const DEMO_FLAG_KEY = 'is_demo_mode';

export interface AuthState {
  loading: boolean;
  isAuthenticated: boolean;
  isDemo: boolean;
  session: Session | null;
  user: User | null;
}

type AuthContextValue = AuthState & {
  signOut: () => Promise<void>;
  /** Relit l'état (session Supabase + drapeau démo). À appeler après login / passage en démo. */
  refresh: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

/**
 * Source de vérité unique de l'authentification (session Supabase + mode démo).
 * Monté une seule fois à la racine : un seul écouteur `onAuthStateChange`, partagé
 * par tous les écrans et par le garde de navigation.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [isDemo, setIsDemo] = useState(false);

  const refresh = useCallback(async () => {
    const demo = (await AsyncStorage.getItem(DEMO_FLAG_KEY)) === 'true';
    setIsDemo(demo);
    if (isSupabaseConfigured && !demo) {
      const { data } = await supabase.auth.getSession();
      setSession(data.session);
    } else {
      setSession(null);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
    if (!isSupabaseConfigured) return;
    // Réagit aux connexions, déconnexions et expirations de token.
    const { data: sub } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });
    return () => sub.subscription.unsubscribe();
  }, [refresh]);

  const signOut = useCallback(async () => {
    await AsyncStorage.removeItem(DEMO_FLAG_KEY);
    if (isSupabaseConfigured) await supabase.auth.signOut();
    setSession(null);
    setIsDemo(false);
  }, []);

  const value: AuthContextValue = {
    loading,
    isAuthenticated: isDemo || !!session,
    isDemo,
    session,
    user: session?.user ?? null,
    signOut,
    refresh,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth doit être utilisé à l’intérieur d’un AuthProvider.');
  return ctx;
}
