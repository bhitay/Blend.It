import type { ReactNode, Ref } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text as RNText,
  TextInput,
  View,
  type ScrollViewInstance,
  type TextInputProps,
  type TextProps,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const lightColors = {
  bg: '#F4F5F7',
  card: '#FFFFFF',
  text: '#14181F',
  muted: '#667085',
  border: '#E4E7EC',
  primary: '#0F6E66',
  primarySoft: '#E3F1EF',
  /** Text and icons on a primary-colored background. */
  onPrimary: '#FFFFFF',
  positive: '#067647',
  negative: '#B42318',
  warning: '#B54708',
  /** Small gray boxes (recent activity, panels) and their dividers. */
  subtle: '#F2F4F7',
  subtleStrong: '#EAECF0',
  divider: '#D0D5DD',
  /** Sub-headers inside cards. */
  subheaderBg: '#F9FAFB',
  subheaderText: '#475467',
  secondaryText: '#344054',
  dashed: '#98A2B3',
  warnBg: '#FFFAEB',
  warnBorder: '#FEDF89',
  warnDot: '#F79009',
  goodBg: '#ECFDF3',
  goodBorder: '#ABEFC6',
  /** "Good to know" insights: blue, so they don't look like the green "what's good" ones. */
  info: '#175CD3',
  infoBg: '#EFF8FF',
  dangerBg: '#FEF3F2',
  dangerBorder: '#FECDCA',
  /** Mortgage rows inside a property, and the bank's share of a property. */
  mortgageBg: '#FDF5F4',
  mortgagePressed: '#FBEAE8',
  mortgageLine: '#F4D3CF',
  bank: '#E8B4AE',
  /** De-emphasized bars (past months, variable spending). */
  barDim: '#B7D7D3',
  barSoft: '#7CC4BC',
  shadow: '#101828',
};

export type Palette = typeof lightColors;

const darkColors: Palette = {
  bg: '#0E1116',
  card: '#171B22',
  text: '#E6E8EB',
  muted: '#98A2B3',
  border: '#2A3039',
  primary: '#3FB8A8',
  primarySoft: '#15302D',
  onPrimary: '#0B1513',
  positive: '#47CD89',
  negative: '#F97066',
  warning: '#FDB022',
  subtle: '#1E232B',
  subtleStrong: '#222831',
  divider: '#353C47',
  subheaderBg: '#1C2129',
  subheaderText: '#B4BCC8',
  secondaryText: '#CED4DC',
  dashed: '#5D6673',
  warnBg: '#2A2113',
  warnBorder: '#5C4515',
  warnDot: '#FDB022',
  goodBg: '#10291D',
  goodBorder: '#1F5A3B',
  info: '#53B1FD',
  infoBg: '#102A43',
  dangerBg: '#2D1715',
  dangerBorder: '#5E2A25',
  mortgageBg: '#241A1A',
  mortgagePressed: '#2E2020',
  mortgageLine: '#4A3030',
  bank: '#9B5B54',
  barDim: '#25514B',
  barSoft: '#2E7C72',
  shadow: '#000000',
};

/**
 * The current palette. Changed in place by applyPalette() (see lib/theme.tsx), which then
 * remounts the screens so everything redraws in the new colors.
 */
export const colors: Palette = { ...lightColors };
let dark = false;
/** Whether the dark palette is active (for the few colors that need their own dark variant). */
export const isDark = () => dark;

export function applyPalette(on: boolean) {
  dark = on;
  Object.assign(colors, on ? darkColors : lightColors);
  Object.assign(styles, makeStyles());
}

/** App text. Alignment follows the RTL layout direction (see app/_layout.tsx). */
export function Text({ style, ...rest }: TextProps) {
  return <RNText style={[styles.text, webAlign, style]} {...rest} />;
}

// On web each text node gets dir="auto", so a line starting with Latin letters or digits
// ("SPOTIFY", "15/11/2026") would align left. Pin text to the right edge instead.
const webAlign = Platform.OS === 'web' ? ({ textAlign: 'right' } as const) : null;
// Same for inputs: numbers and Latin text would otherwise start at the left edge.
const webInputAlign = Platform.OS === 'web' ? ({ textAlign: 'right' } as const) : null;

export function Screen({
  children,
  scroll = true,
  edges = ['bottom'],
  scrollRef,
}: {
  children: ReactNode;
  scroll?: boolean;
  edges?: ('top' | 'bottom')[];
  /** To scroll the page from code (e.g. to a section that just appeared). */
  scrollRef?: Ref<ScrollViewInstance>;
}) {
  return (
    <SafeAreaView style={styles.screen} edges={edges}>
      {scroll ? (
        <ScrollView ref={scrollRef} contentContainerStyle={styles.screenContent} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.screenContent, { flex: 1 }]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <Text style={styles.sectionTitle}>{children}</Text>;
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  loading,
  disabled,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  loading?: boolean;
  disabled?: boolean;
}) {
  const bg = variant === 'primary' ? colors.primary : variant === 'danger' ? colors.card : colors.primarySoft;
  const fg = variant === 'primary' ? colors.onPrimary : variant === 'danger' ? colors.negative : colors.primary;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 },
        variant === 'danger' && { borderWidth: 1, borderColor: colors.border },
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : <Text style={[styles.buttonText, { color: fg }]}>{title}</Text>}
    </Pressable>
  );
}

export function Field({ label, hint, ...input }: TextInputProps & { label: string; hint?: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput placeholderTextColor={colors.muted} {...input} style={[styles.input, webInputAlign, input.style]} />
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

/** Horizontal wrap of selectable pills. */
export function Chips<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { id: T; label: string }[];
  value: T | null;
  onChange: (id: T) => void;
}) {
  return (
    <View style={styles.chips}>
      {options.map((o) => {
        const active = o.id === value;
        return (
          <Pressable
            key={o.id}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.id)}
            style={[styles.chip, active && styles.chipActive]}
          >
            <Text style={[styles.chipText, active && { color: colors.onPrimary }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <Text style={{ color: colors.negative }}>{children}</Text>;
}

export function Loading() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}>
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}

// Plain objects (not StyleSheet.create) so applyPalette() can rebuild them for dark mode.
const makeStyles = () => ({
  text: { color: colors.text, fontSize: 16 },
  screen: { flex: 1, backgroundColor: colors.bg },
  // Bottom padding leaves room for the floating tab bar (components/GlassTabBar.tsx).
  screenContent: { padding: 16, paddingBottom: 104, gap: 16 },
  card: {
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 16,
    gap: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  sectionTitle: { fontSize: 13, fontWeight: '600', color: colors.muted, marginTop: 4 },
  button: { height: 50, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  buttonText: { fontSize: 16, fontWeight: '600', textAlign: 'center' },
  label: { fontSize: 14, fontWeight: '600' },
  hint: { fontSize: 13, color: colors.muted },
  input: {
    height: 48,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    paddingHorizontal: 12,
    fontSize: 16,
    color: colors.text,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 14, color: colors.text },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  muted: { color: colors.muted, fontSize: 14 },
}) as const;

export const styles = makeStyles();
