// Which accounts need a new report, shared by the tab badge, the Accounts screen and
// the account page. Recomputed whenever the app opens or comes back from the background,
// and after an upload or a change to an account's reminder frequency (refresh()).
// Runs on the phone: nothing extra is stored or sent anywhere.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { fetchAccounts, fetchPolicies, fetchReminderSettings } from './api';
import type { Policy } from './insurance';
import { todayISO } from './format';
import { fetchImports } from './imports';
import { policiesDue, reportsDue, tabBadges, type BadgeTab, type DueItem, type KindFrequencies, type KindLeadDays } from './reportDue';
import type { AccountKind } from './accountKinds';
import { useSession } from './session';

type DueState = {
  items: DueItem[];
  /** Accounts whose new report is already out (the red number). */
  dueCount: number;
  /** The red number on each tab (due + coming soon, on the tab where it's uploaded). */
  badges: Record<BadgeTab, number>;
  /** The household's reminder settings as last read (for the settings page). */
  frequencies: KindFrequencies | null;
  leads: KindLeadDays | null;
  /** The account's kind, for splitting the list by tab. */
  kindOf: (accountId: string) => AccountKind | undefined;
  byAccount: (accountId: string) => DueItem | undefined;
  refresh: () => Promise<void>;
};

const DueContext = createContext<DueState>({ items: [], dueCount: 0, badges: { accounts: 0, cashflow: 0, insurance: 0 }, frequencies: null, leads: null, kindOf: () => undefined, byAccount: () => undefined, refresh: async () => {} });

export function DueReportsProvider({ children }: { children: ReactNode }) {
  const { household, mfaRequired } = useSession();
  const householdId = !mfaRequired ? household?.id : undefined;
  const [items, setItems] = useState<DueItem[]>([]);
  const [kinds, setKinds] = useState<Record<string, AccountKind>>({});
  const [settings, setSettings] = useState<{ frequencies: KindFrequencies | null; leads: KindLeadDays | null }>({ frequencies: null, leads: null });
  // Several checks can overlap (e.g. right after a frequency change): only the latest one counts,
  // so an older, slower check can't bring back a reminder that no longer applies.
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    const run = ++latest.current;
    if (!householdId) {
      setKinds({});
      return setItems([]);
    }
    try {
      // The frequencies are read fresh too: they're shared, and another member may have changed
      // them since this phone loaded the household (otherwise two phones could disagree).
      const [accounts, imports, saved, policies] = await Promise.all([
        fetchAccounts(householdId),
        fetchImports(householdId),
        fetchReminderSettings(householdId).catch(() => ({ frequencies: household?.report_frequencies ?? null, leads: null })),
        fetchPolicies(householdId).catch((): Policy[] => []),
      ]);
      if (run === latest.current) {
        const today = todayISO();
        setKinds(Object.fromEntries(accounts.map((a) => [a.id, a.kind])));
        setSettings(saved);
        setItems([...reportsDue(accounts, imports, today, saved.frequencies, saved.leads), ...policiesDue(policies, today, saved.frequencies, saved.leads)]);
      }
    } catch (e) {
      console.warn('checking due reports failed', e); // keep the last result
    }
  }, [householdId, household?.report_frequencies]);

  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  const value = useMemo<DueState>(
    () => ({
      items,
      dueCount: items.filter((i) => i.status === 'due').length,
      badges: tabBadges(items, (id) => kinds[id]),
      frequencies: settings.frequencies,
      leads: settings.leads,
      kindOf: (id) => kinds[id],
      byAccount: (id) => items.find((i) => i.accountId === id),
      refresh,
    }),
    [items, kinds, settings, refresh],
  );
  return <DueContext.Provider value={value}>{children}</DueContext.Provider>;
}

export const useDueReports = () => useContext(DueContext);
