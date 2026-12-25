// Pure helpers for the web viewport (tested).

/** Pure: pixels at the bottom covered by the keyboard, from the window and visual viewport. */
export function coveredBottom(innerHeight: number, viewportHeight: number, offsetTop: number): number {
  const covered = Math.round(innerHeight - viewportHeight - offsetTop);
  return covered > 40 ? covered : 0; // small differences are toolbars, not a keyboard
}

