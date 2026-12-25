// On the web (the installed PWA on iPhone), the keyboard doesn't shrink the page: Safari scrolls
// the whole page up instead, pushing the header off screen and hiding the input. This measures how
// much of the screen the keyboard (and its accessory bar) covers, from window.visualViewport
// against the height before it opened, and keeps the page itself from scrolling. Native: always 0.
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { coveredBottom, nextBaseline } from './viewport';

export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    let base: { width: number; height: number } | null = null;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const update = () => {
      const editing = document.activeElement instanceof HTMLTextAreaElement || document.activeElement instanceof HTMLInputElement;
      // The baseline is taken only while no field is focused (no keyboard).
      if (!editing || !base) base = nextBaseline(base, window.innerWidth, Math.max(vv.height, editing ? 0 : window.innerHeight));
      setInset(editing ? coveredBottom(base.height, vv.height) : 0);
      // Undo Safari's page shift so the header stays where it is.
      if (window.scrollY !== 0) window.scrollTo(0, 0);
    };
    // iOS animates the keyboard in: measure again while it settles.
    const settle = () => {
      update();
      for (const ms of [100, 300, 600]) timers.push(setTimeout(update, ms));
    };
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    window.addEventListener('focusin', settle);
    window.addEventListener('focusout', settle);
    update();
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      window.removeEventListener('focusin', settle);
      window.removeEventListener('focusout', settle);
      timers.forEach(clearTimeout);
    };
  }, []);
  return inset;
}
