import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import NetInfo from '@react-native-community/netinfo';
import { syncPendingReports } from '../lib/reportService';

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
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="denonciation/[id]" />
        <Stack.Screen name="confirmation" />
      </Stack>
    </SafeAreaProvider>
  );
}
