import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { colors } from '../theme';

/**
 * Splash d'amorçage. La redirection selon l'état d'authentification est
 * pilotée par le garde de navigation racine (RootNavigator dans _layout).
 */
export default function Index() {
  return (
    <View style={styles.container}>
      <ActivityIndicator size="large" color={colors.primary} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
});
