import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Platform, Pressable, View } from 'react-native';
import InviteCard from '@/components/InviteCard';
import JoinRequests from '@/components/JoinRequests';
import ReminderSettings from '@/components/ReminderSettings';
import { Button, Card, Chips, colors, ErrorText, Screen, SectionTitle, Text, styles } from '@/components/ui';
import { removeMember, setMemberColor } from '@/lib/api';
import { colorOf, PALETTE, takenBy, tint } from '@/lib/memberColors';
import { useHousehold, useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { useTheme, type ThemePref } from '@/lib/theme';
import { versionLine } from '@/lib/version';

export default function Settings() {
  const { household, members, userId, refreshHousehold } = useHousehold();
  const isOwner = members.find((m) => m.user_id === userId)?.role === 'owner';
  const [removing, setRemoving] = useState(false);
  const [picking, setPicking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function pickColor(memberId: string, hex: string) {
    setError(null);
    try {
      await setMemberColor(household.id, memberId, hex);
      await refreshHousehold();
      setPicking(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function remove(memberId: string, name: string) {
    const msg = `${name} יאבד/תאבד מיד את הגישה לכל הנתונים של משק הבית. החשבונות וההיסטוריה שלו/ה נשארים אצלכם. אפשר להזמין שוב בהמשך.`;
    const ok =
      Platform.OS === 'web'
        ? Boolean(globalThis.confirm?.(`להסיר את ${name}?\n\n${msg}`))
        : await new Promise<boolean>((resolve) =>
            Alert.alert(`להסיר את ${name}?`, msg, [
              { text: 'ביטול', style: 'cancel', onPress: () => resolve(false) },
              { text: 'הסרה', style: 'destructive', onPress: () => resolve(true) },
            ]),
          );
    if (!ok) return;
    setRemoving(true);
    setError(null);
    try {
      await removeMember(household.id, memberId);
      await refreshHousehold();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRemoving(false);
    }
  }
  const { mfaEnabled } = useSession();
  const theme = useTheme();

  return (
    <Screen>
      <JoinRequests />
      <SectionTitle>משק הבית</SectionTitle>
      <Card>
        <Text style={{ fontSize: 18, fontWeight: '700' }}>{household.name}</Text>
        {members.map((m) => {
          const removable = isOwner && m.user_id !== userId && m.role !== 'owner';
          const canColor = isOwner || m.user_id === userId;
          const color = colorOf(members, m.user_id);
          return (
            <View key={m.user_id} style={{ gap: 8 }}>
              <View style={[styles.row, { minHeight: 36 }]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`צבע של ${m.display_name}`}
                  disabled={!canColor}
                  onPress={() => setPicking(picking === m.user_id ? null : m.user_id)}
                  hitSlop={8}
                  style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: color, borderWidth: 3, borderColor: tint(color, 0.25) }}
                />
                <Text style={{ flex: 1 }}>{m.display_name}</Text>
                <Text style={[styles.muted, { minWidth: 56, textAlign: 'center' }]}>
                  {m.user_id === userId ? 'את/ה' : m.role === 'owner' ? 'מנהל/ת' : 'חבר/ה'}
                </Text>
                {/* Same width in every row (trash or empty), so the labels line up. */}
                {isOwner ? (
                  <View style={{ width: 32, alignItems: 'center' }}>
                    {removable ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`הסרת ${m.display_name}`}
                        onPress={() => remove(m.user_id, m.display_name)}
                        hitSlop={10}
                        disabled={removing}
                        style={({ pressed }) => ({ opacity: pressed || removing ? 0.5 : 1 })}
                      >
                        <Ionicons name="trash-outline" size={20} color={colors.negative} />
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
              </View>
              {picking === m.user_id ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 6 }}>
                  {PALETTE.map((p) => {
                    const selected = p.hex === color;
                    const other = takenBy(members, m.user_id).get(p.hex);
                    return (
                      <Pressable
                        key={p.hex}
                        accessibilityRole="radio"
                        accessibilityState={{ selected, disabled: Boolean(other) }}
                        accessibilityLabel={other ? `${p.name}, תפוס על ידי ${other.display_name}` : p.name}
                        disabled={Boolean(other)}
                        onPress={() => pickColor(m.user_id, p.hex)}
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 16,
                          backgroundColor: p.hex,
                          alignItems: 'center',
                          justifyContent: 'center',
                          borderWidth: selected ? 3 : 0,
                          borderColor: colors.card,
                          shadowColor: p.hex,
                          shadowOpacity: selected ? 0.6 : 0,
                          shadowRadius: 4,
                          opacity: other ? 0.35 : 1,
                        }}
                      >
                        {selected ? (
                          <Ionicons name="checkmark" size={18} color="#fff" />
                        ) : other ? (
                          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 14 }}>{other.display_name.trim().charAt(0)}</Text>
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </View>
          );
        })}
        <Text style={[styles.muted, { fontSize: 12 }]}>לחיצה על העיגול משנה צבע. החשבונות של כל אחד מסומנים בצבע שלו, ומשותפים בשילוב של כולם. צבע שכבר של מישהו אחר מסומן באות של השם שלו.</Text>
        <ErrorText>{error}</ErrorText>
      </Card>

      <SectionTitle>הוספת חבר</SectionTitle>
      <InviteCard />

      <ReminderSettings />

      <SectionTitle>תצוגה</SectionTitle>
      <Card style={{ gap: 10 }}>
        <View style={[styles.row, { justifyContent: 'flex-start', gap: 10 }]}>
          <Ionicons name={theme.dark ? 'moon' : 'sunny-outline'} size={22} color={colors.primary} />
          <Text style={{ fontWeight: '600', flex: 1 }}>מצב לילה</Text>
        </View>
        <Chips
          options={[
            { id: 'light', label: 'בהיר' },
            { id: 'dark', label: 'כהה' },
            { id: 'system', label: 'לפי הטלפון' },
          ]}
          value={theme.pref}
          onChange={(v) => theme.setPref(v as ThemePref)}
        />
        <Text style={[styles.muted, { fontSize: 12 }]}>נשמר במכשיר הזה בלבד. "לפי הטלפון" עובר לכהה כשהטלפון במצב כהה.</Text>
      </Card>

      <SectionTitle>אבטחה</SectionTitle>
      <Pressable accessibilityRole="button" onPress={() => router.push('/mfa-setup')}>
        <Card style={[styles.row, { paddingVertical: 14 }] as never}>
          <Ionicons name={mfaEnabled ? 'shield-checkmark' : 'shield-outline'} size={22} color={mfaEnabled ? colors.positive : colors.warning} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontWeight: '600' }}>אימות דו-שלבי</Text>
            <Text style={[styles.muted, { fontSize: 13 }]}>{mfaEnabled ? 'פעיל' : 'כבוי. מומלץ להפעיל'}</Text>
          </View>
          <Ionicons name="chevron-back" size={18} color={colors.muted} />
        </Card>
      </Pressable>

      <Pressable accessibilityRole="button" onPress={() => router.push('/face-id')}>
        <Card style={[styles.row, { paddingVertical: 14 }] as never}>
          <Ionicons name="scan-outline" size={22} color={colors.primary} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontWeight: '600' }}>Face ID</Text>
            <Text style={[styles.muted, { fontSize: 13 }]}>כניסה ונעילת האפליקציה</Text>
          </View>
          <Ionicons name="chevron-back" size={18} color={colors.muted} />
        </Card>
      </Pressable>

      <Button title="התנתקות" variant="danger" onPress={() => supabase.auth.signOut()} />

      <View style={{ alignItems: 'center', gap: 2, marginTop: 4 }}>
        <Text style={[styles.muted, { fontSize: 12, fontWeight: '700' }]}>BlendIt</Text>
        <Text style={[styles.muted, { fontSize: 12 }]}>{versionLine()}</Text>
      </View>
    </Screen>
  );
}
