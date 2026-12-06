// Home screen charts, drawn with plain Views (no chart library).
// Thin marks, 4px rounded data ends, 2px gaps; values in text colors, never the series color.

import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { PrivateText } from './PrivateText';
import { colors, Text, styles } from './ui';
import { HEBREW_MONTHS_FULL, inkOn, type AccountChange, type MonthPoint, type Part } from '@/lib/dashboard';
import { formatMoney } from '@/lib/format';

const CHART_H = 96;
const BAR_DIM = '#B7D7D3'; // the app's teal, de-emphasized: past months
const pct = (share: number) => (share > 0 && share < 0.005 ? '<1%' : `${Math.round(share * 100)}%`);

/** Net worth at each month end; tap a month to see its value and what moved. The selected month is highlighted. */
export function NetWorthTrend({
  points,
  changesFor,
}: {
  points: MonthPoint[];
  /** What moved in each account between two dates (for the selected month's breakdown). */
  changesFor?: (fromDate: string, toDate: string) => AccountChange[];
}) {
  // Selected by month (null = the latest), so it stays right when more history loads.
  const [sel, setSel] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const found = sel ? points.findIndex((x) => x.month === sel) : -1;
  const i = found >= 0 ? found : points.length - 1;
  const p = points[i];
  const first = points[0];
  const last = points[points.length - 1];
  const total = last.value - first.value;
  const [fy, fm] = first.month.split('-').map(Number);
  const prev = i > 0 ? points[i - 1] : null;
  const delta = prev ? p.value - prev.value : null;
  const lo = Math.min(0, ...points.map((x) => x.value));
  const hi = Math.max(0, ...points.map((x) => x.value));
  const range = hi - lo || 1;
  const zeroY = ((0 - lo) / range) * CHART_H; // distance of the zero line from the bottom
  const [y, m] = p.month.split('-').map(Number);

  return (
    <View style={{ gap: 8 }}>
      <PrivateText style={{ fontSize: 15, fontWeight: '700', color: total >= 0 ? colors.positive : colors.negative }}>
        {`${total >= 0 ? 'עלה' : 'ירד'} ב-${formatMoney(Math.abs(total))} מאז ${HEBREW_MONTHS_FULL[fm - 1]}${fy !== Number(last.month.slice(0, 4)) ? ` ${fy}` : ''}`}
      </PrivateText>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
        <Text style={{ fontSize: 13, color: colors.muted }}>
          {i === points.length - 1 ? 'היום' : `סוף ${HEBREW_MONTHS_FULL[m - 1]} ${y}`}
        </Text>
        <PrivateText style={{ fontSize: 13, fontWeight: '700' }}>
          {formatMoney(p.value)}
          {delta ? `  (${delta >= 0 ? '+' : '−'}${formatMoney(Math.abs(delta))} בחודש)` : ''}
        </PrivateText>
      </View>
      {/* Time runs left to right, as on any chart, even in the RTL layout. */}
      <View style={{ direction: 'ltr', flexDirection: 'row', alignItems: 'flex-end', height: CHART_H, gap: 4 }}>
        {lo < 0 ? <View style={{ position: 'absolute', left: 0, right: 0, bottom: zeroY, height: 1, backgroundColor: colors.border }} /> : null}
        {points.map((pt, k) => {
          const h = Math.max(2, (Math.abs(pt.value) / range) * CHART_H);
          const up = pt.value >= 0;
          const active = k === i;
          return (
            <Pressable
              key={pt.month}
              onPress={() => {
                setSel(k === points.length - 1 ? null : pt.month);
                setShowAll(false);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${pt.label}: ${formatMoney(pt.value)}`}
              style={{ flex: 1, height: CHART_H, maxWidth: 36 }}
            >
              <View
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  height: h,
                  ...(up ? { bottom: zeroY } : { bottom: zeroY - h }),
                  backgroundColor: active ? colors.primary : BAR_DIM,
                  borderTopLeftRadius: up ? 4 : 0,
                  borderTopRightRadius: up ? 4 : 0,
                  borderBottomLeftRadius: up ? 0 : 4,
                  borderBottomRightRadius: up ? 0 : 4,
                }}
              />
            </Pressable>
          );
        })}
      </View>
      <View style={{ direction: 'ltr', flexDirection: 'row', gap: 4 }}>
        {points.map((pt, k) => (
          <Text
            key={pt.month}
            numberOfLines={1}
            style={{ flex: 1, maxWidth: 36, fontSize: 10, textAlign: 'center', color: k === i ? colors.text : colors.muted, fontWeight: k === i ? '700' : '400' }}
          >
            {pt.label}
          </Text>
        ))}
      </View>
      {changesFor ? (
        <MonthChanges
          title={i === points.length - 1 ? 'מה השתנה החודש' : `מה השתנה ב${HEBREW_MONTHS_FULL[m - 1]}`}
          changes={prev ? changesFor(prev.endDate, p.endDate) : null}
          showAll={showAll}
          onShowAll={() => setShowAll(true)}
        />
      ) : null}
    </View>
  );
}

const FIRST_ROWS = 4;

/** Gray panel under the chart: which accounts moved in the selected month, and by how much. */
function MonthChanges({ title, changes, showAll, onShowAll }: { title: string; changes: AccountChange[] | null; showAll: boolean; onShowAll: () => void }) {
  const rows = changes ? (showAll ? changes : changes.slice(0, FIRST_ROWS)) : [];
  const more = changes ? changes.length - rows.length : 0;
  return (
    <View style={{ backgroundColor: '#F2F4F7', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, gap: 2, marginTop: 4 }}>
      <Text style={{ fontWeight: '700', fontSize: 14, marginBottom: 2 }}>{title}</Text>
      {changes == null ? (
        <Text style={[styles.muted, { fontSize: 13 }]}>זה החודש הראשון עם נתונים, אין למה להשוות.</Text>
      ) : changes.length === 0 ? (
        <Text style={[styles.muted, { fontSize: 13 }]}>לא עודכנו יתרות בחודש הזה.</Text>
      ) : (
        rows.map((c) => (
          <Pressable
            key={c.id}
            accessibilityRole="button"
            accessibilityHint="פתיחת פרטי החשבון"
            onPress={() => router.push({ pathname: '/account/[id]', params: { id: c.id } })}
            style={({ pressed }) => [styles.row, { paddingVertical: 6, gap: 8, opacity: pressed ? 0.6 : 1 }]}
          >
            <View style={{ flex: 1, gap: 1 }}>
              <Text numberOfLines={1} style={{ fontSize: 14 }}>
                {c.name}
              </Text>
              <Text style={{ fontSize: 12, color: colors.muted }}>{changeNote(c)}</Text>
            </View>
            <PrivateText style={{ fontWeight: '700', fontSize: 14, color: c.change >= 0 ? colors.positive : colors.negative }}>
              {`${c.change >= 0 ? '+' : '−'}${formatMoney(Math.abs(c.change))}`}
            </PrivateText>
          </Pressable>
        ))
      )}
      {more > 0 ? (
        <Pressable accessibilityRole="button" onPress={onShowAll} hitSlop={6} style={{ paddingTop: 4 }}>
          <Text style={{ color: colors.primary, fontWeight: '600', fontSize: 13 }}>{more === 1 ? 'ועוד חשבון אחד' : `ועוד ${more} חשבונות`}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function changeNote(c: AccountChange): string {
  if (c.isNew) return 'חשבון חדש';
  if (c.pct == null || c.pct === 0) return c.isLiability ? 'חוב' : '';
  const abs = `${Math.abs(c.pct)}%`;
  if (c.isLiability) return c.pct < 0 ? `החוב ירד ב-${abs}` : `החוב עלה ב-${abs}`;
  return c.pct > 0 ? `עלה ב-${abs}` : `ירד ב-${abs}`;
}

/** One whole split into parts: a 28px bar with each share inside, and a legend list below. */
export function PartsChart({ parts, onPressPart }: { parts: Part[]; onPressPart?: (id: string) => void }) {
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', height: 28, gap: 2 }} accessibilityRole="image" accessibilityLabel={parts.map((p) => `${p.label} ${pct(p.share)}`).join(', ')}>
        {parts.map((p) => (
          <View
            key={p.id}
            style={{ flex: p.share, backgroundColor: p.color, borderRadius: 4, justifyContent: 'center', paddingHorizontal: 6, overflow: 'hidden', minWidth: 3 }}
          >
            {p.share >= 0.12 ? <Text style={{ color: inkOn(p.color), fontSize: 12, fontWeight: '700' }}>{pct(p.share)}</Text> : null}
          </View>
        ))}
      </View>
      <View style={{ gap: 0 }}>
        {parts.map((p, k) => {
          const row = (
            <View style={[styles.row, { paddingVertical: 9, gap: 10 }, k > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}>
              <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: p.color }} />
              <Text style={{ flex: 1 }} numberOfLines={1}>
                {p.label}
              </Text>
              <Text style={{ color: colors.muted, fontSize: 13, minWidth: 36, textAlign: 'left' }}>{pct(p.share)}</Text>
              <PrivateText style={{ fontWeight: '700', minWidth: 96, textAlign: 'left', fontVariant: ['tabular-nums'] }}>{formatMoney(p.value)}</PrivateText>
              {onPressPart ? <Ionicons name="chevron-back" size={16} color={colors.muted} /> : null}
            </View>
          );
          return onPressPart ? (
            <Pressable key={p.id} accessibilityRole="button" accessibilityHint="פתיחת הפירוט" onPress={() => onPressPart(p.id)} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
              {row}
            </Pressable>
          ) : (
            <View key={p.id}>{row}</View>
          );
        })}
      </View>
    </View>
  );
}
