// Light / dark mode. The choice is kept on this device (it's a display preference, not
// family data). "system" follows the phone's own setting.

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Appearance, Platform, useColorScheme } from 'react-native';
import { applyPalette, colors } from '@/components/ui';

export type ThemePref = 'light' | 'dark' | 'system';
const KEY = 'blendit.theme';

function storage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function readPref(): ThemePref {
  const v = storage()?.getItem(KEY);
  return v === 'dark' || v === 'system' ? v : 'light';
}

export function resolveTheme(pref: ThemePref, system: 'light' | 'dark' | null | undefined): 'light' | 'dark' {
  return pref === 'system' ? (system === 'dark' ? 'dark' : 'light') : pref;
}

/** Page background, browser UI color and form controls on web (outside React's tree). */
function applyToDocument(dark: boolean) {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  const root = document.documentElement;
  root.style.colorScheme = dark ? 'dark' : 'light';
  root.style.backgroundColor = colors.bg;
  document.body.style.backgroundColor = colors.bg;
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    document.head.appendChild(meta);
  }
  meta.setAttribute('content', colors.bg);
}

// Apply before the first render, so the app doesn't flash light first.
const initialPref = readPref();
const initialDark = resolveTheme(initialPref, Appearance.getColorScheme()) === 'dark';
applyPalette(initialDark);
applyToDocument(initialDark);

const ThemeContext = createContext<{ pref: ThemePref; dark: boolean; setPref: (p: ThemePref) => void }>({
  pref: initialPref,
  dark: initialDark,
  setPref: () => {},
});

export function ThemeProvider({ children }: { children: (dark: boolean) => ReactNode }) {
  const system = useColorScheme();
  const [pref, setPrefState] = useState<ThemePref>(initialPref);
  const dark = resolveTheme(pref, system) === 'dark';

  // Swap the palette during render, before any child reads `colors`.
  useMemo(() => applyPalette(dark), [dark]);
  useEffect(() => applyToDocument(dark), [dark]);

  const value = useMemo(
    () => ({
      pref,
      dark,
      setPref: (p: ThemePref) => {
        storage()?.setItem(KEY, p);
        setPrefState(p);
      },
    }),
    [pref, dark],
  );
  return <ThemeContext.Provider value={value}>{children(dark)}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
