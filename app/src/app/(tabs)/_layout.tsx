import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import { Text, View } from 'react-native';
import { PrivacyToggle } from '@/components/PrivateText';
import { colors } from '@/components/ui';
import { useDueReports } from '@/lib/dueReports';
import { colorOf } from '@/lib/memberColors';
import { useHousehold } from '@/lib/session';

type IconName = keyof typeof Ionicons.glyphMap;

// Icons only (like Instagram): the active tab has a filled icon, the others an outline, all in
// the text color. The screen's name is in the header. The last tab is the member's "avatar".

function icon(name: IconName) {
  const outline = `${name}-outline` as IconName;
  return ({ focused }: { focused: boolean }) => <Ionicons name={focused ? name : outline} color={colors.text} size={27} />;
}

/** Settings as a round avatar: the member's initial in their color, with a ring when active. */
function Avatar({ focused, initial, color }: { focused: boolean; initial: string; color: string }) {
  return (
    <View style={{ width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: focused ? colors.text : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 25, height: 25, borderRadius: 13, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '800' }}>{initial}</Text>
      </View>
    </View>
  );
}

export default function TabsLayout() {
  const { dueCount } = useDueReports();
  const { members, userId } = useHousehold();
  const me = members.find((m) => m.user_id === userId);
  const initial = (me?.display_name ?? '').trim().charAt(0) || '•';
  const myColor = colorOf(members, userId);
  return (
    <Tabs
      screenOptions={{
        tabBarShowLabel: false,
        tabBarStyle: { backgroundColor: colors.bg, borderTopColor: colors.border, borderTopWidth: 0.5 },
        headerTitleAlign: 'center',
        headerStyle: { backgroundColor: colors.bg },
        headerShadowVisible: false,
        sceneStyle: { backgroundColor: colors.bg },
        headerRight: () => <PrivacyToggle />,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'דף הבית', tabBarAccessibilityLabel: 'דף הבית', tabBarIcon: icon('home') }} />
      <Tabs.Screen name="import" options={{ title: 'ייבוא ותובנות', tabBarAccessibilityLabel: 'ייבוא ותובנות', tabBarIcon: icon('sparkles') }} />
      <Tabs.Screen
        name="accounts"
        options={{
          title: 'חשבונות',
          tabBarIcon: icon('wallet'),
          tabBarBadge: dueCount > 0 ? dueCount : undefined,
          tabBarBadgeStyle: { backgroundColor: '#D92D20', color: '#fff', fontSize: 11 }, // same red in both themes, white stays readable
          tabBarAccessibilityLabel: dueCount === 0 ? 'חשבונות' : dueCount === 1 ? 'חשבונות, דוח אחד לעדכון' : `חשבונות, ${dueCount} דוחות לעדכון`,
        }}
      />
      <Tabs.Screen name="settings" options={{ title: 'הגדרות', tabBarAccessibilityLabel: 'הגדרות', tabBarIcon: ({ focused }) => <Avatar focused={focused} initial={initial} color={myColor} /> }} />
    </Tabs>
  );
}
