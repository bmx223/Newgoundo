import { Tabs } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SosButton } from '../../components/SosButton';
import { useTranslation } from '../../lib/i18n';
import { colors } from '../../theme';

function TabIcon({ emoji, color }: { emoji: string; color: string }) {
  return <Text style={{ fontSize: 20, color }}>{emoji}</Text>;
}

export default function TabLayout() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.root}>
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textFaint,
        tabBarStyle: [
          styles.tabBar,
          { height: 64 + insets.bottom, paddingBottom: insets.bottom + 8 },
        ],
        tabBarLabelStyle: styles.tabBarLabel,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: t('tabs.home'), tabBarIcon: ({ color }) => <TabIcon emoji="🏠" color={color} /> }}
      />
      <Tabs.Screen
        name="signaler"
        options={{ title: t('tabs.report'), tabBarIcon: ({ color }) => <TabIcon emoji="🚨" color={color} /> }}
      />
      <Tabs.Screen
        name="suivi"
        options={{ title: t('tabs.tracking'), tabBarIcon: ({ color }) => <TabIcon emoji="📍" color={color} /> }}
      />
      <Tabs.Screen
        name="actualites"
        options={{ title: t('tabs.news'), tabBarIcon: ({ color }) => <TabIcon emoji="💬" color={color} /> }}
      />
      <Tabs.Screen
        name="profil"
        options={{ title: t('tabs.profile'), tabBarIcon: ({ color }) => <TabIcon emoji="👤" color={color} /> }}
      />
    </Tabs>
      <SosButton bottom={insets.bottom + 78} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  tabBar: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    // hauteur et padding bas calculés dynamiquement (safe-area Android/iOS)
    paddingTop: 8,
  },
  tabBarLabel: { fontSize: 11, fontWeight: '600' },
});
