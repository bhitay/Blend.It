// On the web (the installed PWA on iPhone), the keyboard doesn't shrink the page: Safari scrolls
// the whole page up instead, pushing the header off screen and leaving a gap above the keyboard.
// This measures how much of the screen the keyboard (and its accessory bar) covers, from
// window.visualViewport, and keeps the page itself from scrolling. On native it's always 0.
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { coveredBottom } from './viewport';

export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const update = () => {
      setInset(coveredBottom(window.innerHeight, vv.height, vv.offsetTop));
      // Undo Safari's page shift so the header stays where it is.
      if (window.scrollY !== 0) window.scrollTo(0, 0);
    };
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    update();
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);
  return inset;
}
