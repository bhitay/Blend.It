import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';
import { Card, Chips, colors, Screen, Text, styles } from '@/components/ui';
import { useTheme, type ThemePref } from '@/lib/theme';

export default function DisplaySettings() {
  const theme = useTheme();
  return (
    <Screen>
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
    </Screen>
  );
}
