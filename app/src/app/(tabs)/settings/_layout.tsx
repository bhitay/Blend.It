// Settings: a menu of sections (index), each on its own page with a back arrow.
// It's a stack inside the settings tab, so the tab bar stays and "back" returns to the menu.

import { Stack } from 'expo-router';
import { PrivacyToggle } from '@/components/PrivateText';
import { colors, fonts } from '@/components/ui';

// Opening a section directly (e.g. after the app redraws in dark mode) still has the menu behind it.
export const unstable_settings = { initialRouteName: 'index' };

export default function SettingsLayout() {
  return (
    <Stack
      screenOptions={{
        headerTitleAlign: 'center',
        headerStyle: { backgroundColor: colors.bg },
        headerTitleStyle: { fontFamily: fonts.display, fontWeight: '700', fontSize: 20, color: colors.text },
        headerShadowVisible: false,
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: colors.bg },
        headerRight: () => <PrivacyToggle />,
      }}
    >
      <Stack.Screen name="index" options={{ title: 'הגדרות' }} />
      <Stack.Screen name="household" options={{ title: 'משק הבית' }} />
      <Stack.Screen name="notifications" options={{ title: 'התראות במייל' }} />
      <Stack.Screen name="frequencies" options={{ title: 'תדירות דוחות' }} />
      <Stack.Screen name="display" options={{ title: 'תצוגה' }} />
    </Stack>
  );
}
