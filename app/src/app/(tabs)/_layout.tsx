import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import { Text, View, type ColorValue } from 'react-native';
import { PrivacyToggle } from '@/components/PrivateText';
import { colors } from '@/components/ui';
import { useDueReports } from '@/lib/dueReports';

type IconName = keyof typeof Ionicons.glyphMap;

/** The active tab: a soft pill behind a filled icon, and a bold label. Inactive: outline icon only. */
function icon(name: IconName) {
  const outline = `${name}-outline` as IconName;
  return ({ color, focused }: { color: ColorValue; size: number; focused: boolean }) => (
    <View
      style={{
        width: 56,
        height: 30,
        borderRadius: 15,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: focused ? colors.primarySoft : 'transparent',
      }}
    >
      <Ionicons name={focused ? name : outline} color={color as string} size={22} />
    </View>
  );
}

function label(text: string) {
  return ({ color, focused }: { color: ColorValue; focused: boolean }) => (
    <Text style={{ color: color as string, fontSize: 11, marginTop: 2, fontWeight: focused ? '800' : '500' }}>{text}</Text>
  );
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
      <Tabs.Screen name="index" options={{ title: 'דף הבית', tabBarLabel: label('דף הבית'), tabBarIcon: icon('home') }} />
      <Tabs.Screen name="import" options={{ title: 'ייבוא ותובנות', tabBarLabel: label('ייבוא ותובנות'), tabBarIcon: icon('sparkles') }} />
      <Tabs.Screen
        name="accounts"
        options={{
          title: 'חשבונות',
          tabBarLabel: label('חשבונות'),
          tabBarIcon: icon('wallet'),
          tabBarBadge: dueCount > 0 ? dueCount : undefined,
          tabBarBadgeStyle: { backgroundColor: '#D92D20', color: '#fff', fontSize: 11 }, // same red in both themes, white stays readable
          tabBarAccessibilityLabel: dueCount === 0 ? 'חשבונות' : dueCount === 1 ? 'חשבונות, דוח אחד לעדכון' : `חשבונות, ${dueCount} דוחות לעדכון`,
        }}
      />
      <Tabs.Screen name="settings" options={{ title: 'הגדרות', tabBarLabel: label('הגדרות'), tabBarIcon: icon('settings') }} />
    </Tabs>
  );
}
