import { useEffect, useState, useCallback } from 'react';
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

/**
 * Source de vérité de l'état d'authentification.
 * Combine la session Supabase et le drapeau « mode démo » local.
 */
export function useAuth(): AuthState & { signOut: () => Promise<void> } {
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
    const { data: sub } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });
    return () => sub.subscription.unsubscribe();
  }, [refresh]);

  const signOut = useCallback(async () => {
    await AsyncStorage.removeItem(DEMO_FLAG_KEY);
    if (isSupabaseConfigured) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setIsDemo(false);
  }, []);

  return {
    loading,
    isAuthenticated: isDemo || !!session,
    isDemo,
    session,
    user: session?.user ?? null,
    signOut,
  };
}
