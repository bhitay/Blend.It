import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { colors, Text, styles } from '@/components/ui';
import type { MergeMoves } from '@/lib/merge';
import { historyLine, itemGroups } from '@/lib/mergeItems';

/** An email on its own line, left-to-right, so it never breaks a Hebrew sentence. */
export function EmailLine({ email, size = 16 }: { email: string | null | undefined; size?: number }) {
  if (!email) return null;
  return (
    <Text selectable style={{ fontSize: size, fontWeight: '800', color: colors.text, writingDirection: 'ltr', textAlign: 'center' }}>
      {email}
    </Text>
  );
}

type Tone = 'warn' | 'info' | 'danger' | 'good';
const TONES: Record<Tone, () => { bg: string; border: string; fg: string }> = {
  warn: () => ({ bg: colors.warnBg, border: colors.warnBorder, fg: colors.warning }),
  info: () => ({ bg: colors.infoBg, border: colors.infoBg, fg: colors.info }),
  danger: () => ({ bg: colors.dangerBg, border: colors.dangerBg, fg: colors.negative }),
  good: () => ({ bg: colors.goodBg, border: colors.goodBorder, fg: colors.positive }),
};

/** A tinted box with an icon: the one thing on the screen not to miss. */
export function Callout({ tone, icon, title, children }: { tone: Tone; icon: string; title: string; children?: ReactNode }) {
  const t = TONES[tone]();
  return (
    <View style={{ backgroundColor: t.bg, borderColor: t.border, borderWidth: 1, borderRadius: 14, padding: 14, gap: 6 }}>
      <View style={[styles.row, { gap: 8, alignItems: 'flex-start' }]}>
        <Ionicons name={icon as never} size={20} color={t.fg} style={{ marginTop: 1 }} />
        <Text style={{ fontWeight: '700', color: t.fg, flex: 1 }}>{title}</Text>
      </View>
      {children ? <View style={{ gap: 4, paddingStart: 28 }}>{children}</View> : null}
    </View>
  );
}

/** Each account, policy, income and plan that moves, grouped by type, with what needs a look. */
export function MergeItemsList({ moves }: { moves: MergeMoves }) {
  const groups = itemGroups(moves);
  const history = historyLine(moves);
  if (!groups.length && !history) return <Text style={styles.muted}>אין עדיין נתונים שיעברו.</Text>;
  return (
    <View style={{ gap: 14 }}>
      {groups.map((g) => (
        <View key={g.key} style={{ gap: 6 }}>
          <View style={[styles.row, { gap: 6 }]}>
            <Ionicons name={g.icon as never} size={16} color={colors.primary} />
            <Text style={{ fontWeight: '700', fontSize: 14, color: colors.primary, flex: 1 }}>
              {g.title} ({g.items.length})
            </Text>
          </View>
          <View style={{ backgroundColor: colors.subtle, borderRadius: 12, overflow: 'hidden' }}>
            {g.items.map((i, n) => (
              <View
                key={i.key}
                style={[
                  styles.row,
                  { paddingHorizontal: 12, paddingVertical: 9, gap: 8 },
                  n > 0 && { borderTopWidth: 1, borderTopColor: colors.divider },
                ]}
              >
                <View style={{ flex: 1, gap: 1 }}>
                  <Text style={{ fontWeight: '600' }}>{i.label}</Text>
                  {i.detail ? <Text style={[styles.muted, { fontSize: 13 }]}>{i.detail}</Text> : null}
                </View>
                {i.flag ? (
                  <View style={{ backgroundColor: colors.warnBg, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>
                    <Text style={{ fontSize: 12, color: colors.warning, fontWeight: '700' }}>{i.flag}</Text>
                  </View>
                ) : null}
              </View>
            ))}
          </View>
        </View>
      ))}
      {history ? <Text style={[styles.muted, { fontSize: 13 }]}>{history}</Text> : null}
    </View>
  );
}
