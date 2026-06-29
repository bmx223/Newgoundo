import { useEffect } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import NetInfo from '@react-native-community/netinfo';
import * as Notifications from 'expo-notifications';
import { syncPendingReports } from '../lib/reportService';
import { AuthProvider, useAuth } from '../hooks/useAuth';
import { LocaleProvider } from '../lib/i18n';
import { ThemeProvider, useTheme } from '../theme';
import { EmergencyProvider } from '../components/EmergencyProvider';
import { AppErrorBoundary } from '../components/AppErrorBoundary';

/** Capté par expo-router : affiche un écran de repli en cas d'erreur de rendu. */
export { AppErrorBoundary as ErrorBoundary };

/**
 * Garde de navigation : maintient l'utilisateur du bon côté de l'authentification.
 * Réagit à l'expiration / perte de session (via le contexte) pour renvoyer
 * proprement vers l'écran d'accueil de connexion.
 */
function RootNavigator() {
  const router = useRouter();
  const segments = useSegments();
  const { loading, isAuthenticated } = useAuth();
  const { scheme, colors } = useTheme();

  useEffect(() => {
    if (loading) return;
    const inAuthGroup = segments[0] === '(auth)';
    const onSplash = (segments as string[]).length === 0; // route racine `index`

    if (!isAuthenticated && !inAuthGroup) {
      router.replace('/(auth)/welcome');
    } else if (isAuthenticated && (inAuthGroup || onSplash)) {
      router.replace('/(tabs)');
    }
  }, [loading, isAuthenticated, segments, router]);

  // Ouvre le détail du signalement quand l'utilisateur tape une notification push.
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const id = response.notification.request.content.data?.denonciation_id as string | undefined;
      if (id) router.push(`/denonciation/${id}`);
    });
    return () => sub.remove();
  }, [router]);

  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="denonciation/[id]" />
        <Stack.Screen name="actualite/[id]" />
        <Stack.Screen name="confirmation" />
        <Stack.Screen name="legal" />
        <Stack.Screen name="notifications" />
        <Stack.Screen name="vehicules/index" />
        <Stack.Screen name="vehicules/[id]" />
        <Stack.Screen name="vehicules/signaler-vol" />
        <Stack.Screen name="immatriculation/index" />
        <Stack.Screen name="article-officiel" />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  // Synchronisation automatique des signalements hors-ligne au retour du réseau.
  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      if (state.isConnected) {
        syncPendingReports().catch(() => {});
      }
    });
    return () => unsubscribe();
  }, []);

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <EmergencyProvider>
          <LocaleProvider>
            <AuthProvider>
              <RootNavigator />
            </AuthProvider>
          </LocaleProvider>
        </EmergencyProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
