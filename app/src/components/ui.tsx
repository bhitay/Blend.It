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

// Cool "mist" canvas with plain white surfaces, near-black ink, and one deep pine green that
// carries the money: actions, and the net-worth panel on Home (the one bold element).
// Status colors are clear but not loud. Surfaces are flat: no shadows, few borders.
const lightColors = {
  bg: '#F2F4F3',
  card: '#FFFFFF',
  text: '#14181B',
  muted: '#68707A',
  border: '#E3E7E5',
  primary: '#12564A',
  primarySoft: '#E2EEEA',
  /** Text and icons on a primary-colored background. */
  onPrimary: '#FFFFFF',
  /** The net-worth panel on Home, and what's on it. */
  hero: '#12564A',
  onHero: '#FFFFFF',
  onHeroMuted: '#B7DCD2',
  onHeroNegative: '#FFC2B5',
  positive: '#16794A',
  negative: '#C23B22',
  warning: '#A3580B',
  /** Small boxes (recent activity, panels) and their dividers. */
  subtle: '#F2F4F3',
  subtleStrong: '#EBEFED',
  divider: '#DCE1DF',
  /** Sub-headers inside cards. */
  subheaderBg: '#F7F9F8',
  subheaderText: '#4B535C',
  secondaryText: '#343B42',
  dashed: '#A3ABB3',
  warnBg: '#FDF4E6',
  warnBorder: '#F0D7AE',
  warnDot: '#E0902B',
  goodBg: '#E8F5EE',
  goodBorder: '#BFE2CD',
  /** "Good to know" insights: blue, so they don't look like the green "what's good" ones. */
  info: '#2457A6',
  infoBg: '#EAF1FB',
  dangerBg: '#FCEDEA',
  dangerBorder: '#F3C9C0',
  /** Mortgage rows inside a property, and the bank's share of a property. */
  mortgageBg: '#FBF1EF',
  mortgagePressed: '#F6E3DF',
  mortgageLine: '#EFD3CC',
  bank: '#E2ADA2',
  /** De-emphasized bars (past months, variable spending). */
  barDim: '#C5DDD6',
  barSoft: '#6FAE9D',
  shadow: '#0B1F1A',
};

export type Palette = typeof lightColors;

const darkColors: Palette = {
  bg: '#0F1312',
  card: '#181D1C',
  text: '#E8ECEA',
  muted: '#9AA3A0',
  border: '#27302D',
  primary: '#5FC4AC',
  primarySoft: '#16302A',
  onPrimary: '#06201A',
  hero: '#123F36',
  onHero: '#F2FBF8',
  onHeroMuted: '#9ED0C3',
  onHeroNegative: '#FFB4A4',
  positive: '#5BCB8E',
  negative: '#F2836C',
  warning: '#E9AE5B',
  subtle: '#1C2221',
  subtleStrong: '#212827',
  divider: '#313A37',
  subheaderBg: '#1B2120',
  subheaderText: '#B6BFBC',
  secondaryText: '#D2D9D6',
  dashed: '#5E6865',
  warnBg: '#2A2214',
  warnBorder: '#56441F',
  warnDot: '#E9AE5B',
  goodBg: '#132A1F',
  goodBorder: '#245238',
  info: '#86B4F0',
  infoBg: '#142238',
  dangerBg: '#2E1813',
  dangerBorder: '#5C2C22',
  mortgageBg: '#26191A',
  mortgagePressed: '#30201F',
  mortgageLine: '#4D312C',
  bank: '#9A5A4D',
  barDim: '#24453D',
  barSoft: '#3F8A77',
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
 * Typefaces (web; served from /fonts, see scripts/pwa.mjs). Assistant for text, Rubik for screen
 * titles, headings and amounts (with even-width digits, so figures line up). Native builds use
 * the system font.
 */
export const fonts = {
  body: Platform.OS === 'web' ? "Assistant, 'Segoe UI', system-ui, sans-serif" : undefined,
  display: Platform.OS === 'web' ? "Rubik, Assistant, system-ui, sans-serif" : undefined,
};

/** Style for titles, headings and amounts: the display face. */
export const display = { fontFamily: fonts.display, fontWeight: '600' as const, fontVariant: ['tabular-nums' as const] };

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
  // Room at the bottom for the tab bar and the assistant's button above it.
  screenContent: { padding: 16, paddingBottom: 168, gap: 16 },
  card: {
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 16,
    gap: 12,
    borderWidth: dark ? StyleSheet.hairlineWidth : 0,
    borderColor: colors.border,
  },
  sectionTitle: { fontSize: 18, fontFamily: fonts.display, fontWeight: '600', color: colors.text, marginTop: 8 },
  button: { height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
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
  chipText: { fontSize: 15, color: colors.text },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  muted: { color: colors.muted, fontSize: 14 },
}) as const;

export const styles = makeStyles();
