import { Tabs } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SosButton } from '../../components/SosButton';
import { BottomTabBar } from '../../components/BottomTabBar';
import { useTranslation } from '../../lib/i18n';

export default function TabLayout() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.root}>
      <Tabs
        screenOptions={{ headerShown: false }}
        tabBar={(props) => <BottomTabBar {...props} />}
      >
        <Tabs.Screen name="index" options={{ title: t('tabs.home') }} />
        <Tabs.Screen name="actualites" options={{ title: t('tabs.news') }} />
        <Tabs.Screen name="signaler" options={{ title: t('tabs.report') }} />
        <Tabs.Screen name="profil" options={{ title: t('tabs.profile') }} />
        {/* Suivi reste accessible depuis le Profil et l'accueil, mais hors de la barre d'onglets. */}
        <Tabs.Screen name="suivi" options={{ href: null }} />
      </Tabs>
      <SosButton bottom={insets.bottom + 78} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
