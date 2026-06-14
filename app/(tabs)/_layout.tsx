import { Tabs } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { SosButton } from '../../components/SosButton';
import { colors } from '../../theme';

function TabIcon({ emoji, color }: { emoji: string; color: string }) {
  return <Text style={{ fontSize: 20, color }}>{emoji}</Text>;
}

export default function TabLayout() {
  return (
    <View style={styles.root}>
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textFaint,
        tabBarStyle: styles.tabBar,
        tabBarLabelStyle: styles.tabBarLabel,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: 'Accueil', tabBarIcon: ({ color }) => <TabIcon emoji="🏠" color={color} /> }}
      />
      <Tabs.Screen
        name="signaler"
        options={{ title: 'Signaler', tabBarIcon: ({ color }) => <TabIcon emoji="🚨" color={color} /> }}
      />
      <Tabs.Screen
        name="suivi"
        options={{ title: 'Suivi', tabBarIcon: ({ color }) => <TabIcon emoji="📍" color={color} /> }}
      />
      <Tabs.Screen
        name="actualites"
        options={{ title: 'Actualités', tabBarIcon: ({ color }) => <TabIcon emoji="💬" color={color} /> }}
      />
      <Tabs.Screen
        name="profil"
        options={{ title: 'Profil', tabBarIcon: ({ color }) => <TabIcon emoji="👤" color={color} /> }}
      />
    </Tabs>
      <SosButton />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  tabBar: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    height: 64,
    paddingBottom: 10,
    paddingTop: 8,
  },
  tabBarLabel: { fontSize: 11, fontWeight: '600' },
});
