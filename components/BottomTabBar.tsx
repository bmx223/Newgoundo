/**
 * Barre de navigation inférieure personnalisée — langage visuel Material 3
 * (façon WhatsApp Android) : indicateur « pilule » arrondi derrière l'onglet
 * actif, transition fluide, icônes Material modernes (filled à l'actif, outline
 * au repos), libellé mis en évidence sur l'onglet sélectionné.
 *
 * IMPORTANT : aucune couleur « WhatsApp ». On reprend uniquement la PALETTE de
 * l'app (pilule = primaryLight, actif = primary, repos = textFaint), donc le
 * composant suit automatiquement le thème clair/sombre.
 *
 * Toute la logique de navigation reste celle d'expo-router : on consomme l'état
 * fourni par le `tabBar` et on émet les évènements standard (`tabPress`).
 */
import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useTheme, Palette } from '../theme';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

/** Icône Material par onglet : `on` = sélectionné (plein), `off` = repos (contour). */
const ICONS: Record<string, { on: IconName; off: IconName }> = {
  index: { on: 'home', off: 'home-outline' },
  actualites: { on: 'newspaper-variant', off: 'newspaper-variant-outline' },
  signaler: { on: 'alert-circle', off: 'alert-circle-outline' },
  profil: { on: 'account-circle', off: 'account-circle-outline' },
};
/** Onglets visibles, dans l'ordre (exclut « suivi » qui est `href: null`). */
const VISIBLE = Object.keys(ICONS);

function TabItem({
  routeName,
  label,
  focused,
  onPress,
  onLongPress,
  colors,
}: {
  routeName: string;
  label: string;
  focused: boolean;
  onPress: () => void;
  onLongPress: () => void;
  colors: Palette;
}) {
  // 0 = repos, 1 = actif. Pilote l'opacité/échelle de la pilule (animation fluide).
  const anim = useRef(new Animated.Value(focused ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(anim, {
      toValue: focused ? 1 : 0,
      duration: 220,
      useNativeDriver: true,
    }).start();
  }, [focused, anim]);

  const pillScaleX = anim.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] });
  const pillScaleY = anim.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1] });
  const icons = ICONS[routeName] ?? { on: 'circle', off: 'circle-outline' };

  return (
    <Pressable
      style={styles.item}
      onPress={onPress}
      onLongPress={onLongPress}
      android_ripple={{ color: colors.primaryLight, borderless: true, radius: 40 }}
      accessibilityRole="button"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={label}
    >
      <View style={styles.iconWrap}>
        <Animated.View
          style={[
            styles.pill,
            {
              backgroundColor: colors.primaryLight,
              opacity: anim,
              transform: [{ scaleX: pillScaleX }, { scaleY: pillScaleY }],
            },
          ]}
        />
        <MaterialCommunityIcons
          name={focused ? icons.on : icons.off}
          size={24}
          color={focused ? colors.primary : colors.textFaint}
        />
      </View>
      <Text
        numberOfLines={1}
        style={[
          styles.label,
          { color: focused ? colors.primary : colors.textFaint, fontWeight: focused ? '700' : '500' },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function BottomTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const activeName = state.routes[state.index]?.name;
  const isWide = width >= 768;

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          paddingBottom: insets.bottom + 8,
          paddingHorizontal: isWide ? 24 : 0,
          maxWidth: isWide ? 980 : undefined,
          alignSelf: isWide ? 'center' : 'stretch',
          width: '100%',
        },
      ]}
    >
      {state.routes
        .filter((route) => VISIBLE.includes(route.name))
        .map((route) => {
          const { options } = descriptors[route.key];
          const label =
            typeof options.tabBarLabel === 'string'
              ? options.tabBarLabel
              : options.title ?? route.name;
          const focused = activeName === route.name;

          const onPress = () => {
            const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) {
              navigation.navigate(route.name);
            }
          };
          const onLongPress = () => {
            navigation.emit({ type: 'tabLongPress', target: route.key });
          };

          return (
            <TabItem
              key={route.key}
              routeName={route.name}
              label={label as string}
              focused={focused}
              onPress={onPress}
              onLongPress={onLongPress}
              colors={colors}
            />
          );
        })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderTopWidth: 1,
    paddingTop: 8,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    maxWidth: 180,
  },
  // Conteneur de l'icône : accueille la pilule en fond + l'icône au-dessus.
  iconWrap: {
    width: 64,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 16,
  },
  label: {
    fontSize: 11,
    letterSpacing: 0.2,
  },
});
