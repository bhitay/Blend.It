// Pure helpers for the web viewport (tested).

/**
 * Pixels at the bottom covered by the keyboard (and iOS's accessory bar): the screen's full height
 * before the keyboard opened, minus what is visible now. Measured against a baseline because on
 * iPhone window.innerHeight shrinks along with the keyboard, so it can't be the reference.
 */
export function coveredBottom(fullHeight: number, visibleHeight: number): number {
  const covered = Math.round(fullHeight - visibleHeight);
  return covered > 80 ? covered : 0; // small differences are toolbars, not a keyboard
}

/** The baseline: grows to the tallest visible height seen; resets when the width changes (rotation). */
export function nextBaseline(prev: { width: number; height: number } | null, width: number, visibleHeight: number) {
  if (!prev || prev.width !== width) return { width, height: visibleHeight };
  return { width, height: Math.max(prev.height, visibleHeight) };
}
