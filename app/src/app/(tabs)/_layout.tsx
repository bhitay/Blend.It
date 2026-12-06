import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';
import { PrivacyToggle } from '@/components/PrivateText';
import { colors } from '@/components/ui';
import { useDueReports } from '@/lib/dueReports';

type IconName = keyof typeof Ionicons.glyphMap;

function icon(name: IconName) {
  return ({ color, size }: { color: ColorValue; size: number }) => <Ionicons name={name} color={color as string} size={size} />;
}

export default function TabsLayout() {
  const { dueCount } = useDueReports();
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        headerTitleAlign: 'center',
        headerStyle: { backgroundColor: colors.bg },
        headerShadowVisible: false,
        sceneStyle: { backgroundColor: colors.bg },
        headerRight: () => <PrivacyToggle />,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'דף הבית', tabBarIcon: icon('home-outline') }} />
      <Tabs.Screen name="import" options={{ title: 'ייבוא ותובנות', tabBarLabel: 'ייבוא ותובנות', tabBarIcon: icon('sparkles-outline') }} />
      <Tabs.Screen
        name="accounts"
        options={{
          title: 'חשבונות',
          tabBarIcon: icon('wallet-outline'),
          tabBarBadge: dueCount > 0 ? dueCount : undefined,
          tabBarBadgeStyle: { backgroundColor: '#D92D20', color: '#fff', fontSize: 11 }, // same red in both themes, white stays readable
          tabBarAccessibilityLabel: dueCount === 0 ? 'חשבונות' : dueCount === 1 ? 'חשבונות, דוח אחד לעדכון' : `חשבונות, ${dueCount} דוחות לעדכון`,
        }}
      />
      <Tabs.Screen name="settings" options={{ title: 'הגדרות', tabBarIcon: icon('settings-outline') }} />
    </Tabs>
  );
}
