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

// "Paper and ink": warm off-white paper, near-black ink, one deep green for money and actions,
// muted earthy tones for status. Lines instead of tinted fills wherever possible.
const lightColors = {
  bg: '#F5F2EC',
  card: '#FFFDF9',
  text: '#1C1B18',
  muted: '#76706A',
  border: '#E4DED3',
  primary: '#1F4D3A',
  primarySoft: '#E6EDE7',
  /** Text and icons on a primary-colored background. */
  onPrimary: '#FFFDF9',
  positive: '#2E6B40',
  negative: '#A2381F',
  warning: '#94590F',
  /** Small boxes (recent activity, panels) and their dividers. */
  subtle: '#F0ECE4',
  subtleStrong: '#E9E4DA',
  divider: '#D8D1C5',
  /** Sub-headers inside cards. */
  subheaderBg: '#F9F6F0',
  subheaderText: '#5B564F',
  secondaryText: '#3C3934',
  dashed: '#B3ACA1',
  warnBg: '#FAF2E2',
  warnBorder: '#E8D2A6',
  warnDot: '#C48A2C',
  goodBg: '#EDF3EC',
  goodBorder: '#C6D8C4',
  /** "Good to know" insights: blue, so they don't look like the green "what's good" ones. */
  info: '#2C5A84',
  infoBg: '#EBF0F5',
  dangerBg: '#F8ECE7',
  dangerBorder: '#E9C8BD',
  /** Mortgage rows inside a property, and the bank's share of a property. */
  mortgageBg: '#F8EFEB',
  mortgagePressed: '#F2E3DD',
  mortgageLine: '#E8D2C9',
  bank: '#D9AFA2',
  /** De-emphasized bars (past months, variable spending). */
  barDim: '#CBD6CC',
  barSoft: '#86A58F',
  shadow: '#2A2117',
};

export type Palette = typeof lightColors;

const darkColors: Palette = {
  bg: '#141311',
  card: '#1C1B18',
  text: '#ECE7DE',
  muted: '#A29B91',
  border: '#2F2C27',
  primary: '#8FC1A0',
  primarySoft: '#1E2C24',
  onPrimary: '#10170F',
  positive: '#8FC79C',
  negative: '#E58B74',
  warning: '#DDAE63',
  subtle: '#22201C',
  subtleStrong: '#272520',
  divider: '#3A3631',
  subheaderBg: '#201E1B',
  subheaderText: '#BCB4A9',
  secondaryText: '#D5CFC5',
  dashed: '#6A645B',
  warnBg: '#2A2316',
  warnBorder: '#55452A',
  warnDot: '#DDAE63',
  goodBg: '#18261C',
  goodBorder: '#2F4A36',
  info: '#8DB6DC',
  infoBg: '#18222C',
  dangerBg: '#2C1A15',
  dangerBorder: '#583027',
  mortgageBg: '#251B18',
  mortgagePressed: '#2F221E',
  mortgageLine: '#4A322B',
  bank: '#8E5C4E',
  barDim: '#2C4234',
  barSoft: '#4F7A5E',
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

/**
 * Typefaces (web; served from /fonts, see scripts/pwa.mjs). Assistant for all text, Frank Ruhl
 * Libre for screen titles and large amounts. Native builds use the system font.
 */
export const fonts = {
  body: Platform.OS === 'web' ? "Assistant, 'Segoe UI', system-ui, sans-serif" : undefined,
  display: Platform.OS === 'web' ? "'Frank Ruhl Libre', Georgia, serif" : undefined,
};

/** Style for titles and large amounts: the display face. */
export const display = { fontFamily: fonts.display, fontWeight: '700' as const, letterSpacing: -0.2 };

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
  text: { color: colors.text, fontSize: 16, fontFamily: fonts.body },
  screen: { flex: 1, backgroundColor: colors.bg },
  // Bottom padding leaves room for the floating tab bar (components/GlassTabBar.tsx).
  screenContent: { padding: 16, paddingBottom: 104, gap: 16 },
  card: {
    backgroundColor: colors.card,
    borderRadius: 12,
    padding: 16,
    gap: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: colors.subheaderText, marginTop: 6, letterSpacing: 0.3 },
  button: { height: 50, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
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
    fontFamily: fonts.body,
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
