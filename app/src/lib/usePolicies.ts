import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { fetchPolicies } from './api';
import type { Policy } from './insurance';
import { useHousehold } from './session';

/**
 * The household's insurance policies, reloaded whenever the screen comes into focus.
 * `missing` is true when the table isn't there yet (migration 0012 not run): screens then
 * hide the insurance parts instead of showing an error.
 */
export function usePolicies() {
  const { household } = useHousehold();
  const [policies, setPolicies] = useState<Policy[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);

  const load = useCallback(async () => {
    try {
      setPolicies(await fetchPolicies(household.id));
      setError(null);
      setMissing(false);
    } catch (e) {
      const msg = (e as Error).message;
      if (/insurance_policies|schema cache|does not exist|42P01|PGRST205/i.test(msg)) setMissing(true);
      else setError(msg);
      setPolicies([]);
    }
  }, [household.id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return { policies, error, missing, reload: load };
}
