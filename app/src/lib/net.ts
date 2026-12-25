// Network requests that can't hang forever. Pure (unit-tested): no react-native imports.
//
// On a weak connection a request can stay open with no answer, and a screen waiting on it
// (a spinner, a disabled button, a check that never finishes) looks frozen. Every request
// the app makes gets a time limit: after it, the request is cancelled with a clear message.

export const TIMEOUT_MESSAGE = 'החיבור לא הגיב בזמן. בודקים את האינטרנט ומנסים שוב.';

/** Database and small API calls. */
export const DB_TIMEOUT_MS = 30_000;
/** AI calls (file analysis, the assistant): the server allows up to 120 seconds. */
export const AI_TIMEOUT_MS = 125_000;

type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

/**
 * `fetchImpl` with a time limit. The limit also covers reading the answer (the timer isn't
 * cleared when the headers arrive). A caller's own signal still works.
 */
export function withTimeout(fetchImpl: Fetch, ms: number): Fetch {
  return async (input, init = {}) => {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, ms);
    const outer = init.signal;
    if (outer) {
      if (outer.aborted) controller.abort();
      else outer.addEventListener('abort', () => controller.abort(), { once: true });
    }
    try {
      return await fetchImpl(input, { ...init, signal: controller.signal });
    } catch (e) {
      clearTimeout(timer);
      if (timedOut) throw new Error(TIMEOUT_MESSAGE);
      throw e;
    }
  };
}

/** fetch with a time limit (the global fetch, looked up at call time). */
export function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit = {}, ms = DB_TIMEOUT_MS): Promise<Response> {
  return withTimeout((i, o) => fetch(i, o), ms)(input, init);
}
