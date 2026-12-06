// Whose account it is, by color: a thin stripe on the account's start (right) edge
// and a small tag with a dot and the name. Joint accounts blend everyone's colors.

import { Platform, View, type ViewStyle } from 'react-native';
import { ownerColors, tint } from '@/lib/memberColors';
import { useHousehold } from '@/lib/session';
import { colors as themeColors, Text } from './ui';

export function useOwnerColors() {
  const { members } = useHousehold();
  return (ownerUserId: string | null) => ownerColors(members, ownerUserId);
}

/** Vertical gradient on web; on native, stacked bands of each color. */
function Blend({ colors, style }: { colors: string[]; style: ViewStyle }) {
  if (colors.length === 1) return <View style={[style, { backgroundColor: colors[0] }]} />;
  if (Platform.OS === 'web') {
    return <View style={[style, { backgroundImage: `linear-gradient(to bottom, ${colors.join(', ')})` } as ViewStyle]} />;
  }
  return (
    <View style={[style, { overflow: 'hidden' }]}>
      {colors.map((c) => (
        <View key={c} style={{ flex: 1, backgroundColor: c }} />
      ))}
    </View>
  );
}

/** Thin color stripe along the start edge of a row or card. Put it inside a container with overflow hidden. */
export function OwnerStripe({ ownerUserId, width = 5 }: { ownerUserId: string | null; width?: number }) {
  const colorsFor = useOwnerColors();
  // The right edge in RTL. RN-web doesn't flip logical insets, so use `right` there.
  const edge = Platform.OS === 'web' ? { right: 0 } : { start: 0 };
  return <Blend colors={colorsFor(ownerUserId)} style={{ position: 'absolute', top: 0, bottom: 0, width, ...edge }} />;
}

/** Small tag: colored dot(s) + "שלי" / name / "משותף". */
export function OwnerBadge({ ownerUserId }: { ownerUserId: string | null }) {
  const { members, userId } = useHousehold();
  const colors = ownerColors(members, ownerUserId);
  const label = !ownerUserId
    ? 'משותף'
    : ownerUserId === userId
      ? 'שלי'
      : (members.find((m) => m.user_id === ownerUserId)?.display_name ?? 'חבר/ה לשעבר');
  const bg = colors.length === 1 ? tint(colors[0], 0.12) : undefined;
  return (
    <View
      style={[
        { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
        bg ? { backgroundColor: bg } : null,
      ]}
    >
      {colors.length > 1 ? (
        <Blend colors={colors} style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, borderRadius: 999, opacity: 0.14 }} />
      ) : null}
      <View style={{ flexDirection: 'row' }}>
        {colors.map((c, i) => (
          <View
            key={c + i}
            style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: c, marginStart: i > 0 ? -3 : 0, borderWidth: 1, borderColor: themeColors.card }}
          />
        ))}
      </View>
      <Text style={{ fontSize: 12, fontWeight: '600', color: colors.length === 1 ? colors[0] : themeColors.secondaryText }}>{label}</Text>
    </View>
  );
}
