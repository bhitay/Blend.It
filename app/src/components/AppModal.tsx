// Every popup in the app goes through this instead of react-native's Modal.
//
// Why: on the web, an animated Modal ("fade" / "slide") stays on screen until the browser reports
// that the closing animation ended. If that event never comes (Reduce Motion on the iPhone,
// navigating to another screen mid-animation, the app going to the background), its dark backdrop
// stays on top of everything and swallows every tap: the app looks frozen on a black screen.
// So on the web popups open and close without an animation. Native keeps the animation.

import type { ComponentProps } from 'react';
import { Modal, Platform } from 'react-native';

type Props = ComponentProps<typeof Modal>;

export default function AppModal({ animationType = 'fade', ...rest }: Props) {
  return <Modal {...rest} animationType={Platform.OS === 'web' ? 'none' : animationType} />;
}
