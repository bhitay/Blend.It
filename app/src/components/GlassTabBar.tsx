// Floating tab bar: a rounded "glass" capsule above the content (blurred, see-through), with the
// active tab in a pill and its icon and label in the brand color. In the middle, a raised green
// "+" (a little bigger than the tabs, near the thumb) opens the add sheet (components/AddSheet.tsx).

import Ionicons from '@expo/vector-icons/Ionicons';
import type { BottomTabBarProps } from 'expo-router/build/layouts/Tabs';
import { useEffect, useRef, useState } from 'react';
import { Animated, I18nManager, Platform, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AddSheet from './AddSheet';
import ChatButton from './ChatButton';
import { colors, fonts, isDark } from './ui';

type IconName = keyof typeof Ionicons.glyphMap;

/** Space to leave under scrolling content so the last item isn't hidden behind the bar. */
export const TAB_BAR_SPACE = 104;

export const TAB_ICONS: Record<string, IconName> = {
  index: 'home',
  accounts: 'pie-chart',
  cashflow: 'swap-vertical',
  insurance: 'shield-checkmark',
};

/** The "+" sits after this many tabs (the middle of five slots). */
const PLUS_AFTER = 2;
const PLUS_SIZE = 58;

export default function GlassTabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const dark = isDark();
  // The active-tab pill slides between tabs. Tabs share the width equally, so its place is index × width.
  // The app is RTL (on web, RN-web lays the row out right-to-left but doesn't flip left/right),
  // so the pill is anchored on the right and moves left.
  const rtl = Platform.OS === 'web' || I18nManager.isRTL;
  const PAD = 6;
  const [barH, setBarH] = useState(64);
  const [tabW, setTabW] = useState(0);
  const [adding, setAdding] = useState(false);
  const slots = state.routes.length + 1;
  // The tab's place in the row: the ones after the "+" are one slot further.
  const slotOf = (index: number) => (index < PLUS_AFTER ? index : index + 1);
  const x = useRef(new Animated.Value(0)).current;
  const placed = useRef(false);
  useEffect(() => {
    if (!tabW) return;
    const to = (rtl ? -1 : 1) * slotOf(state.index) * tabW;
    if (!placed.current) {
      x.setValue(to);
      placed.current = true;
      return;
    }
    Animated.spring(x, { toValue: to, useNativeDriver: Platform.OS !== 'web', speed: 18, bounciness: 6 }).start();
  }, [state.index, tabW, rtl, x]); // slotOf is a fixed rule

  const glass = Platform.OS === 'web' ? ({ backdropFilter: 'blur(20px) saturate(180%)', WebkitBackdropFilter: 'blur(20px) saturate(180%)' } as object) : {};

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: Math.max(insets.bottom - 6, 10), alignItems: 'center' }}>
      <View
        accessibilityRole="tablist"
        onLayout={(e) => {
          setTabW((e.nativeEvent.layout.width - PAD * 2) / slots);
          setBarH(e.nativeEvent.layout.height);
        }}
        style={{
          flexDirection: 'row',
          width: '100%',
          maxWidth: 460,
          paddingHorizontal: PAD,
          paddingVertical: PAD,
          marginHorizontal: 14,
          borderRadius: 32,
          backgroundColor: dark ? 'rgba(30,37,35,0.84)' : 'rgba(255,255,255,0.88)',
          borderWidth: 0.5,
          borderColor: dark ? 'rgba(255,255,255,0.10)' : 'rgba(11,31,26,0.08)',
          shadowColor: '#000',
          shadowOpacity: dark ? 0.5 : 0.10,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: 4 },
          ...glass,
        }}
      >
        {tabW ? (
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: PAD,
              bottom: PAD,
              width: tabW,
              ...(rtl ? { right: PAD } : { left: PAD }),
              borderRadius: 26,
              backgroundColor: dark ? 'rgba(95,196,172,0.16)' : 'rgba(18,86,74,0.10)',
              transform: [{ translateX: x }],
            }}
          />
        ) : null}
        {state.routes.flatMap((route, index) => {
          const { options } = descriptors[route.key];
          const focused = state.index === index;
          const label = typeof options.tabBarLabel === 'string' ? options.tabBarLabel : (options.title ?? route.name);
          const name = TAB_ICONS[route.name] ?? 'ellipse';
          const tint = focused ? colors.primary : colors.text;
          const badge = options.tabBarBadge;

          const onPress = () => {
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigateToTab(route.key);
          };

          const tab = (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={options.tabBarAccessibilityLabel ?? options.title ?? label}
              onPress={onPress}
              onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
              style={{
                flex: 1,
                alignItems: 'center',
                justifyContent: 'center',
                gap: 2,
                paddingVertical: 7,
                borderRadius: 26,
              }}
            >
              <View>
                <Ionicons name={focused ? name : (`${name}-outline` as IconName)} size={23} color={tint} />
                {badge != null ? (
                  <View
                    style={{
                      position: 'absolute',
                      top: -5,
                      right: -10,
                      minWidth: 18,
                      height: 18,
                      borderRadius: 9,
                      paddingHorizontal: 4,
                      backgroundColor: colors.negative,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text style={{ color: colors.onPrimary, fontSize: 11, fontFamily: fonts.body, fontWeight: '700' }}>{String(badge)}</Text>
                  </View>
                ) : null}
              </View>
              <Text numberOfLines={1} style={{ color: tint, fontSize: 12, fontFamily: fonts.body, fontWeight: focused ? '700' : '500' }}>
                {label}
              </Text>
            </Pressable>
          );
          return index === PLUS_AFTER - 1 ? [tab, <PlusButton key="plus" onPress={() => setAdding(true)} />] : [tab];
        })}
      </View>
      <ChatButton bottom={barH + 12} />
      <AddSheet open={adding} onClose={() => setAdding(false)} />
    </View>
  );
}

function PlusButton({ onPress }: { onPress: () => void }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="הוספה"
        onPress={onPress}
        style={({ pressed }) => ({
          width: PLUS_SIZE,
          height: PLUS_SIZE,
          borderRadius: PLUS_SIZE / 2,
          marginTop: -22, // raised a little above the bar
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.primary,
          borderWidth: 4,
          borderColor: colors.bg,
          transform: [{ scale: pressed ? 0.94 : 1 }],
          shadowColor: colors.primary,
          shadowOpacity: 0.35,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: 4 },
        })}
      >
        <Ionicons name="add" size={32} color={colors.onPrimary} />
      </Pressable>
    </View>
  );
}
