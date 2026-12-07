// Settings menu: one row per section. Each opens its own page (back arrow returns here).

import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { Pressable, View } from 'react-native';
import JoinRequests from '@/components/JoinRequests';
import { Button, Card, colors, Screen, SectionTitle, Text, styles } from '@/components/ui';
import { useHousehold, useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';
import { versionLine } from '@/lib/version';

type IconName = keyof typeof Ionicons.glyphMap;
type Row = { icon: IconName; title: string; subtitle: string; href: Href; tint?: string };

function Rows({ rows }: { rows: Row[] }) {
  return (
    <Card style={{ gap: 0, paddingVertical: 2 }}>
      {rows.map((r, i) => (
        <Pressable
          key={r.title}
          accessibilityRole="button"
          accessibilityLabel={`${r.title}, ${r.subtitle}`}
          onPress={() => router.push(r.href)}
          style={({ pressed }) => [
            styles.row,
            { paddingVertical: 13, gap: 12, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border },
            pressed ? { opacity: 0.6 } : null,
          ]}
        >
          <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={r.icon} size={19} color={r.tint ?? colors.primary} />
          </View>
          <View style={{ flex: 1, gap: 1 }}>
            <Text style={{ fontWeight: '600', fontSize: 16 }}>{r.title}</Text>
            <Text style={[styles.muted, { fontSize: 13 }]} numberOfLines={1}>
              {r.subtitle}
            </Text>
          </View>
          <Ionicons name="chevron-back" size={18} color={colors.muted} />
        </Pressable>
      ))}
    </Card>
  );
}

export default function Settings() {
  const { household, members, userId } = useHousehold();
  const { mfaEnabled } = useSession();
  const theme = useTheme();
  const me = members.find((m) => m.user_id === userId);
  const customFreqs = Object.keys(household.report_frequencies ?? {}).length;

  return (
    <Screen>
      <JoinRequests />
      <SectionTitle>כללי</SectionTitle>
      <Rows
        rows={[
          { icon: 'people-outline', title: 'משק הבית', subtitle: `${household.name} · ${members.length === 1 ? 'חבר אחד' : `${members.length} חברים`} · צבעים והוספת חבר`, href: '/settings/household' },
          { icon: 'mail-outline', title: 'התראות במייל', subtitle: me?.email_reminders ? 'פעיל: מייל כשיש דוח חדש להעלאה' : 'כבוי', href: '/settings/notifications' },
          {
            icon: 'calendar-outline',
            title: 'תדירות דוחות',
            subtitle: customFreqs ? `${customFreqs === 1 ? 'סוג אחד מותאם' : `${customFreqs} סוגים מותאמים`}` : 'ברירת מחדל לכל הסוגים',
            href: '/settings/frequencies',
          },
          { icon: theme.dark ? 'moon-outline' : 'sunny-outline', title: 'תצוגה', subtitle: theme.pref === 'dark' ? 'כהה' : theme.pref === 'system' ? 'לפי הטלפון' : 'בהיר', href: '/settings/display' },
        ]}
      />

      <SectionTitle>אבטחה</SectionTitle>
      <Rows
        rows={[
          {
            icon: mfaEnabled ? 'shield-checkmark-outline' : 'shield-outline',
            title: 'אימות דו-שלבי',
            subtitle: mfaEnabled ? 'פעיל' : 'כבוי. מומלץ להפעיל',
            href: '/mfa-setup',
            tint: mfaEnabled ? colors.positive : colors.warning,
          },
          { icon: 'scan-outline', title: 'Face ID', subtitle: 'כניסה ונעילת האפליקציה', href: '/face-id' },
        ]}
      />

      <Button title="התנתקות" variant="danger" onPress={() => supabase.auth.signOut()} />

      <View style={{ alignItems: 'center', gap: 2, marginTop: 4 }}>
        <Text style={[styles.muted, { fontSize: 12, fontWeight: '700' }]}>BlendIt</Text>
        <Text style={[styles.muted, { fontSize: 12 }]}>{versionLine()}</Text>
      </View>
    </Screen>
  );
}
