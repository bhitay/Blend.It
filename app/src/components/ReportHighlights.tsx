// The report's own points ("דמי ניהול שנגבו השנה 2,683 ₪", "קצבה צפויה בגיל 67 …"), shown with the insights:
// one row each, an icon for the subject and the figures in bold, so they are read and not lost in small print.

import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';
import { highlightIcon, splitFigures } from '@/lib/highlights';
import { PrivateText } from './PrivateText';
import { colors, Text } from './ui';

export function ReportHighlights({ items }: { items: string[] }) {
  if (items.length === 0) return null;
  return (
    <View style={{ backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 4 }}>
      <Text style={{ fontSize: 15, fontWeight: '700' }}>מהדוח</Text>
      {items.map((h, i) => (
        <View
          key={h + i}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, borderTopWidth: i > 0 ? 1 : 0, borderTopColor: colors.border, marginTop: i === 0 ? 6 : 0 }}
        >
          <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: colors.infoBg, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={highlightIcon(h)} size={17} color={colors.info} />
          </View>
          <Text style={{ flex: 1, fontSize: 15, lineHeight: 21, color: colors.text }}>
            {splitFigures(h).map((p, k) =>
              p.figure ? (
                <PrivateText key={k} style={{ fontWeight: '800', fontSize: 15, color: colors.text }}>
                  {p.text}
                </PrivateText>
              ) : (
                <PrivateText key={k} style={{ fontSize: 15, color: colors.text }}>
                  {p.text}
                </PrivateText>
              ),
            )}
          </Text>
        </View>
      ))}
    </View>
  );
}
