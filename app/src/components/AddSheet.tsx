// The "+" in the middle of the bottom bar: a sheet from the bottom with everything you can add.
//   1. Whose it is: the person adding, by default; one tap to switch (or joint).
//   2. What: "זהה לבד" (the AI reads the file and says what it found), or a type by hand, grouped
//      as הון / תזרים / ביטוח. Tapping marks the choice (green, like "של מי"); nothing opens yet.
//   3. The button at the bottom: "העלאת קובץ" opens the file chooser (browsers allow it only
//      straight from a tap), and the file goes to the upload screen in memory, which asks to
//      confirm before anything is saved. For a choice without a file (a recurring income,
//      an apartment, a policy by hand) the button is "המשך" and opens its screen.

import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import AppModal from '@/components/AppModal';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AccountKind } from '@/lib/accountKinds';
import { pickFile, setPendingUpload } from '@/lib/pendingImport';
import { useHousehold } from '@/lib/session';
import { Button, Chips, colors, display, ErrorText, isDark, styles, Text } from './ui';

type IconName = keyof typeof Ionicons.glyphMap;
/** A file of this kind (opens the file chooser), or a screen to go to. */
type Option = { label: string; icon: IconName } & ({ kind: AccountKind } | { href: (owner: string) => Href });

/** "Identify it for me": a file, any kind. */
const AUTO = '__auto__';

export const JOINT = '__joint__';

const GROUPS: { title: string; options: Option[] }[] = [
  {
    title: 'הון',
    options: [
      { label: 'קרן פנסיה', icon: 'leaf-outline', kind: 'pension' },
      { label: 'קרן השתלמות', icon: 'school-outline', kind: 'study_fund' },
      { label: 'קופת גמל', icon: 'cube-outline', kind: 'provident' },
      { label: 'תיק השקעות', icon: 'trending-up-outline', kind: 'investment' },
      { label: 'משכנתא', icon: 'business-outline', kind: 'mortgage' },
      { label: 'דירה', icon: 'home-outline', href: () => '/property' },
    ],
  },
  {
    title: 'תזרים',
    options: [
      { label: 'כרטיס אשראי', icon: 'card-outline', kind: 'credit_card' },
      { label: 'עו"ש', icon: 'wallet-outline', kind: 'bank' },
      { label: 'הכנסה קבועה', icon: 'repeat-outline', href: (owner) => ({ pathname: '/income', params: { owner } }) },
      { label: 'תלוש שכר', icon: 'receipt-outline', href: (owner) => ({ pathname: '/income', params: { owner, payslip: '1' } }) },
    ],
  },
  {
    title: 'ביטוח',
    options: [
      { label: 'קובץ מהר הביטוח', icon: 'shield-checkmark-outline', href: () => '/insurance/import' },
      { label: 'ביטוח ידני', icon: 'create-outline', href: () => '/insurance/policy' },
    ],
  },
];

export default function AddSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { members, userId } = useHousehold();
  const insets = useSafeAreaInsets();
  const [owner, setOwner] = useState(userId);
  // What's marked: AUTO, or an option's label. "זהה לבד" until something else is tapped.
  const [what, setWhat] = useState<string>(AUTO);
  const [error, setError] = useState<string | null>(null);
  // Every time it opens: the person adding, and "זהה לבד".
  useEffect(() => {
    if (open) {
      setOwner(userId);
      setWhat(AUTO);
      setError(null);
    }
  }, [open, userId]);
  const chosen = GROUPS.flatMap((g) => g.options).find((o) => o.label === what) ?? null;
  const needsFile = !chosen || 'kind' in chosen;

  async function withFile(params: Record<string, string>) {
    setError(null);
    try {
      const file = await pickFile();
      if (!file) return; // cancelled: the sheet stays open
      setPendingUpload(file);
      onClose();
      router.push({ pathname: '/upload', params: { owner, ...params } });
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function go() {
    if (!chosen) return withFile({});
    if ('kind' in chosen) return withFile({ kind: chosen.kind });
    onClose();
    router.push(chosen.href(owner));
  }

  return (
    <AppModal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable accessibilityLabel="סגירה" onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' }}>
        <Pressable
          onPress={() => {}}
          style={{
            backgroundColor: colors.bg,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            maxHeight: '88%',
            width: '100%',
            maxWidth: 560,
            alignSelf: 'center',
            borderWidth: isDark() ? 1 : 0,
            borderColor: colors.border,
          }}
        >
          <View style={{ alignItems: 'center', paddingTop: 8 }}>
            <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: colors.border }} />
          </View>
          <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 8, gap: 14 }}>
            <View style={[styles.row, { alignItems: 'center' }]}>
              <Text style={{ fontSize: 22, ...display }}>מה מוסיפים?</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="סגירה" onPress={onClose} hitSlop={10}>
                <Ionicons name="close" size={24} color={colors.muted} />
              </Pressable>
            </View>

            <View style={{ gap: 6 }}>
              <Text style={[styles.label, { color: colors.muted }]}>של מי</Text>
              <Chips
                options={[...members.map((m) => ({ id: m.user_id, label: m.display_name })), { id: JOINT, label: 'משותף' }]}
                value={owner}
                onChange={setOwner}
              />
            </View>

            <Text style={[styles.label, { color: colors.muted }]}>מה</Text>
            <Pressable
              accessibilityRole="radio"
              aria-checked={what === AUTO}
              accessibilityLabel="זהה לבד: מעלים קובץ, והאפליקציה מזהה מה הוא"
              onPress={() => setWhat(AUTO)}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 14,
                padding: 16,
                borderRadius: 18,
                borderWidth: what === AUTO ? 0 : 1,
                borderColor: colors.border,
                backgroundColor: what === AUTO ? colors.hero : pressed ? colors.primarySoft : colors.card,
              })}
            >
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 22,
                  backgroundColor: what === AUTO ? 'rgba(255,255,255,0.16)' : colors.primarySoft,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name="scan-outline" size={24} color={what === AUTO ? colors.onHero : colors.primary} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontSize: 18, color: what === AUTO ? colors.onHero : colors.text, ...display }}>זהה לבד</Text>
                <Text style={{ fontSize: 13, color: what === AUTO ? colors.onHeroMuted : colors.muted }}>מעלים קובץ, ואנחנו מזהים מה הוא ושואלים לפני ששומרים</Text>
              </View>
              {what === AUTO ? <Ionicons name="checkmark-circle" size={22} color={colors.onHero} /> : null}
            </Pressable>

            {GROUPS.map((g) => (
              <View key={g.title} style={{ gap: 8 }}>
                <Text style={{ fontSize: 16, ...display }}>{g.title}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {g.options.map((o) => {
                    const on = what === o.label;
                    return (
                    <Pressable
                      key={o.label}
                      accessibilityRole="radio"
                      aria-checked={on}
                      onPress={() => setWhat(o.label)}
                      style={({ pressed }) => ({
                        width: '31.5%',
                        minHeight: 76,
                        borderRadius: 14,
                        padding: 10,
                        gap: 6,
                        justifyContent: 'center',
                        alignItems: 'center',
                        backgroundColor: on ? colors.primary : pressed ? colors.primarySoft : colors.card,
                        borderWidth: isDark() && !on ? 1 : 0,
                        borderColor: colors.border,
                      })}
                    >
                      <Ionicons name={o.icon} size={22} color={on ? colors.onPrimary : colors.primary} />
                      <Text style={{ fontSize: 13, fontWeight: '600', textAlign: 'center', color: on ? colors.onPrimary : colors.text }} numberOfLines={2}>
                        {o.label}
                      </Text>
                    </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}
          </ScrollView>
          {/* Always in view, under the choices. */}
          <View style={{ paddingHorizontal: 18, paddingTop: 10, paddingBottom: 14 + insets.bottom, gap: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
            <ErrorText>{error}</ErrorText>
            <Button
              title={needsFile ? 'העלאת קובץ' : 'המשך'}
              onPress={go}
            />
          </View>
        </Pressable>
      </Pressable>
    </AppModal>
  );
}
