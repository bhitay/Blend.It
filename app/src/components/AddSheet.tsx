// The "+" in the middle of the bottom bar: a sheet from the bottom with everything you can add.
//   1. Whose it is: the person adding, by default; one tap to switch (or joint).
//   2. What: "זהה לבד" first (the AI reads the file and says what it found), or a type by hand,
//      grouped as הון / תזרים / ביטוח.
//   3. After the file is read, the upload screen asks to confirm before anything is saved.
// Picking a type that comes with a file opens the file chooser right away (browsers allow it only
// straight from a tap); the file then goes to the upload screen in memory.

import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AccountKind } from '@/lib/accountKinds';
import { pickFile, setPendingUpload } from '@/lib/pendingImport';
import { useHousehold } from '@/lib/session';
import { Chips, colors, display, ErrorText, isDark, styles, Text } from './ui';

type IconName = keyof typeof Ionicons.glyphMap;
/** A file of this kind (opens the file chooser), or a screen to go to. */
type Option = { label: string; icon: IconName } & ({ kind: AccountKind } | { href: (owner: string) => Href });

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
  const [error, setError] = useState<string | null>(null);
  // Every time it opens: the person adding.
  useEffect(() => {
    if (open) {
      setOwner(userId);
      setError(null);
    }
  }, [open, userId]);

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

  function choose(o: Option) {
    if ('kind' in o) return withFile({ kind: o.kind });
    onClose();
    router.push(o.href(owner));
  }

  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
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
          <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 18 + insets.bottom, gap: 14 }}>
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

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="זהה לבד: מעלים קובץ, והאפליקציה מזהה מה הוא"
              onPress={() => withFile({})}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 14,
                padding: 16,
                borderRadius: 18,
                backgroundColor: pressed ? colors.primarySoft : colors.hero,
              })}
            >
              <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="scan-outline" size={24} color={colors.onHero} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontSize: 18, color: colors.onHero, ...display }}>זהה לבד</Text>
                <Text style={{ fontSize: 13, color: colors.onHeroMuted }}>מעלים קובץ, ואנחנו מזהים מה הוא ושואלים לפני ששומרים</Text>
              </View>
            </Pressable>

            {GROUPS.map((g) => (
              <View key={g.title} style={{ gap: 8 }}>
                <Text style={{ fontSize: 16, ...display }}>{g.title}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {g.options.map((o) => (
                    <Pressable
                      key={o.label}
                      accessibilityRole="button"
                      onPress={() => choose(o)}
                      style={({ pressed }) => ({
                        width: '31.5%',
                        minHeight: 76,
                        borderRadius: 14,
                        padding: 10,
                        gap: 6,
                        justifyContent: 'center',
                        alignItems: 'center',
                        backgroundColor: pressed ? colors.primarySoft : colors.card,
                        borderWidth: isDark() ? 1 : 0,
                        borderColor: colors.border,
                      })}
                    >
                      <Ionicons name={o.icon} size={22} color={colors.primary} />
                      <Text style={{ fontSize: 13, fontWeight: '600', textAlign: 'center' }} numberOfLines={2}>
                        {o.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ))}
            <ErrorText>{error}</ErrorText>
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
