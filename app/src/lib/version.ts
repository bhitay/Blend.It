// The app's version, shown at the bottom of Settings.
//
// APP_VERSION: raised with every change that's merged (1.36 = the 36th pull request).
// The build date and commit come from the Vercel build itself (package.json → build:web),
// so they always match what's actually installed.

export const APP_VERSION = '1.37';

const BUILD_TIME = process.env.EXPO_PUBLIC_BUILD_TIME ?? '';
const COMMIT = process.env.EXPO_PUBLIC_COMMIT ?? '';

/** e.g. "גרסה 1.36 · עודכנה 07/12/2026 · a1b2c3d" */
export function versionLine(): string {
  const date = /^\d{4}-\d{2}-\d{2}/.test(BUILD_TIME) ? BUILD_TIME.slice(0, 10).split('-').reverse().join('/') : null;
  const commit = /^[0-9a-f]{7,40}$/i.test(COMMIT) ? COMMIT.slice(0, 7) : null;
  // The commit is wrapped in a left-to-right isolate, so it doesn't reorder the Hebrew around it.
  return [`גרסה ${APP_VERSION}`, date ? `עודכנה ${date}` : null, commit ? `\u2066${commit}\u2069` : null].filter(Boolean).join(' · ');
}
