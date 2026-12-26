// The three-line menu at the top right of the tab screens: the places you visit now and then
// (settings, family members, future plans, reminders), so they don't take room in the bottom bar.

import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import AppModal from '@/components/AppModal';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { amIAdmin } from '@/lib/api';
import { colors, fonts, isDark, Text } from './ui';

type IconName = keyof typeof Ionicons.glyphMap;

export const MENU_ITEMS: { icon: IconName; label: string; href: Href }[] = [
  { icon: 'flag-outline', label: 'תכניות לעתיד', href: '/plans' },
  { icon: 'people-outline', label: 'בני משפחה', href: '/settings/household' },
  { icon: 'notifications-outline', label: 'תזכורות', href: '/settings/reminders' },
  { icon: 'settings-outline', label: 'הגדרות', href: '/settings' },
];

/** Only for the admin: the server says who that is (api/admin.ts); for everyone else the row isn't there. */
const ADMIN_ITEM: (typeof MENU_ITEMS)[number] = { icon: 'shield-outline', label: 'ניהול', href: '/admin' };

export default function HeaderMenu() {
  const [open, setOpen] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  // Asked once per sign-in (cached in amIAdmin), not on every render.
  useEffect(() => {
    let alive = true;
    amIAdmin().then((a) => alive && setIsAdmin(a));
    return () => {
      alive = false;
    };
  }, []);
  const items = isAdmin ? [...MENU_ITEMS, ADMIN_ITEM] : MENU_ITEMS;
  const insets = useSafeAreaInsets();
  const go = (href: Href) => {
    setOpen(false);
    router.push(href);
  };
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="תפריט"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(true)}
        hitSlop={12}
        style={({ pressed }) => ({ paddingHorizontal: 16, opacity: pressed ? 0.5 : 1 })}
      >
        <Ionicons name="menu" size={26} color={colors.text} />
      </Pressable>
      <AppModal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable accessibilityLabel="סגירת התפריט" onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.25)' }}>
          {/* Top right in Hebrew, under the menu button. Tapping inside doesn't close it. */}
          <Pressable
            onPress={() => {}}
            accessibilityRole="menu"
            style={{
              position: 'absolute',
              top: insets.top + 52,
              // Physical right: RN-web doesn't swap left/right in RTL, native does.
              ...(Platform.OS === 'web' ? { right: 12 } : { left: 12 }),
              minWidth: 220,
              backgroundColor: colors.card,
              borderRadius: 16,
              paddingVertical: 6,
              borderWidth: isDark() ? 1 : 0,
              borderColor: colors.border,
              shadowColor: '#000',
              shadowOpacity: 0.16,
              shadowRadius: 20,
              shadowOffset: { width: 0, height: 8 },
            }}
          >
            {items.map((item, i) => (
              <Pressable
                key={item.label}
                accessibilityRole="menuitem"
                onPress={() => go(item.href)}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  paddingHorizontal: 16,
                  paddingVertical: 13,
                  borderTopWidth: i ? 1 : 0,
                  borderTopColor: colors.border,
                  backgroundColor: pressed ? colors.subtle : 'transparent',
                })}
              >
                <Ionicons name={item.icon} size={20} color={colors.primary} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 16, fontFamily: fonts.body, fontWeight: '600' }}>{item.label}</Text>
                </View>
              </Pressable>
            ))}
          </Pressable>
        </Pressable>
      </AppModal>
    </>
  );
}
