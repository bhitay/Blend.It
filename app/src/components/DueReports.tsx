// "Time to update": accounts whose new report is out (red) or is about to be (amber),
// each with a button that uploads straight to that account.

import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { Account } from '@/lib/api';
import { useDueReports } from '@/lib/dueReports';
import { formatDate, todayISO } from '@/lib/format';
import { POLICIES, type DueItem, type DueStatus } from '@/lib/reportDue';
import { colors, Text, styles } from './ui';

// Getters: read the palette when used, so they follow light / dark mode.
export const DUE_COLORS: Record<Exclude<DueStatus, 'ok'>, { dot: string; bg: string; border: string }> = {
  get due() {
    return { dot: colors.negative, bg: colors.dangerBg, border: colors.dangerBorder };
  },
  get soon() {
    return { dot: colors.warnDot, bg: colors.warnBg, border: colors.warnBorder };
  },
};

/** "דוח רבעון 4/2026 זמין מאז 14/02/2027" / "…יהיה זמין בעוד 5 ימים". No "מ-" before a date: it flips in RTL. */
export function dueLine(item: DueItem, today = todayISO()): string {
  if (item.status === 'due') return `${item.label} זמין מאז ${formatDate(item.availableFrom)}`;
  const days = Math.round((Date.parse(item.availableFrom) - Date.parse(today)) / 86_400_000);
  return `${item.label} יהיה זמין ${days <= 1 ? 'מחר' : `בעוד ${days} ימים`}`;
}

export function DueDot({ status, size = 9 }: { status: DueStatus; size?: number }) {
  if (status === 'ok') return null;
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: DUE_COLORS[status].dot }} />;
}

/**
 * `compact`: one line that opens into the list (for screens where it shouldn't push content down).
 * `policies`: also the reminder to refresh the insurance list from הר הביטוח.
 */
export function DueReportsCard({ accounts, compact = false, policies = false }: { accounts: Account[]; compact?: boolean; policies?: boolean }) {
  const { items } = useDueReports();
  const [open, setOpen] = useState(!compact);
  const shown = items.filter((i) => i.status !== 'ok' && ((policies && i.accountId === POLICIES) || accounts.some((a) => a.id === i.accountId)));
  if (shown.length === 0) return null;
  const due = shown.filter((i) => i.status === 'due').length;
  const urgent = due > 0;
  return (
    <View
      style={{
        borderRadius: 14,
        borderWidth: 1,
        borderColor: urgent ? DUE_COLORS.due.border : DUE_COLORS.soon.border,
        backgroundColor: urgent ? DUE_COLORS.due.bg : DUE_COLORS.soon.bg,
        overflow: 'hidden',
      }}
    >
      <Pressable
        accessibilityRole={compact ? 'button' : undefined}
        accessibilityState={compact ? { expanded: open } : undefined}
        disabled={!compact}
        onPress={() => setOpen((o) => !o)}
        style={[styles.row, { justifyContent: 'flex-start', gap: 8, paddingHorizontal: 14, paddingTop: 12, paddingBottom: open ? 6 : 12 }]}
      >
        <Ionicons name={urgent ? 'notifications' : 'time-outline'} size={18} color={urgent ? colors.negative : colors.warning} />
        <Text style={{ flex: 1, fontWeight: '700', color: urgent ? colors.negative : colors.warning }}>
          {urgent ? (due === 1 ? 'דוח חדש מחכה להעלאה' : `${due} דוחות חדשים מחכים להעלאה`) : 'דוחות חדשים בקרוב'}
        </Text>
        {compact ? <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={urgent ? colors.negative : colors.warning} /> : null}
      </Pressable>
      {(open ? shown : []).map((i) => {
        const a = i.accountId === POLICIES ? { id: POLICIES, name: 'ביטוחים' } : accounts.find((x) => x.id === i.accountId)!;
        const isPolicies = a.id === POLICIES;
        return (
          <View key={i.accountId} style={[styles.row, { gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.dangerBorder }]}>
            <DueDot status={i.status} />
            <Pressable
              style={{ flex: 1, gap: 2 }}
              onPress={() => (isPolicies ? router.push('/insurance') : router.push({ pathname: '/account/[id]', params: { id: a.id } }))}
              accessibilityRole="link"
            >
              <Text style={{ fontWeight: '600' }}>{a.name}</Text>
              <Text style={[styles.muted, { fontSize: 13 }]}>{dueLine(i)}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={isPolicies ? 'עדכון הביטוחים מהר הביטוח' : `העלאת דוח ל${a.name}`}
              onPress={() => (isPolicies ? router.push('/insurance/import') : router.push({ pathname: '/upload', params: { accountId: a.id } }))}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                paddingHorizontal: 12,
                paddingVertical: 7,
                borderRadius: 999,
                backgroundColor: pressed ? colors.primarySoft : colors.card,
                borderWidth: 1,
                borderColor: colors.border,
              })}
            >
              <Ionicons name="cloud-upload-outline" size={16} color={colors.primary} />
              <Text style={{ color: colors.primary, fontWeight: '600', fontSize: 13 }}>{isPolicies ? 'עדכון' : 'העלאה'}</Text>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}
