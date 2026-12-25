// Settings: a menu of sections (index), each on its own page with a back arrow. Opened from the
// three-line menu; its own stack, so "back" from a section returns to the menu.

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
        headerTitleStyle: { fontFamily: fonts.display, fontWeight: '600', fontSize: 18, color: colors.text },
        headerShadowVisible: false,
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: colors.bg },
        headerRight: () => <PrivacyToggle />,
      }}
    >
      <Stack.Screen name="index" options={{ title: 'הגדרות' }} />
      <Stack.Screen name="household" options={{ title: 'משק הבית' }} />
      <Stack.Screen name="merge" options={{ title: 'מיזוג משקי בית' }} />
      <Stack.Screen name="reminders" options={{ title: 'תזכורות' }} />
      <Stack.Screen name="notifications" options={{ title: 'תזכורות' }} />
      <Stack.Screen name="frequencies" options={{ title: 'תזכורות' }} />
      <Stack.Screen name="display" options={{ title: 'תצוגה' }} />
    </Stack>
  );
}
