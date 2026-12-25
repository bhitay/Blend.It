// "בלנדי": the assistant's mascot on the floating chat button (components/ChatButton.tsx).
// An original drawing: a round robot head with a smiling screen face, a coin on its antenna and
// pink cheeks. An SVG data URI, so it works as a plain <Image> on the web with no extra library.

function svg(bg: string, head: string, face: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<circle cx="32" cy="32" r="32" fill="${bg}"/>
<line x1="32" y1="17" x2="32" y2="10" stroke="${head}" stroke-width="2.4" stroke-linecap="round"/>
<circle cx="32" cy="8.5" r="4" fill="#F2B544"/><circle cx="32" cy="8.5" r="1.6" fill="#D9932A"/>
<rect x="10" y="27" width="5" height="11" rx="2.5" fill="${head}"/><rect x="49" y="27" width="5" height="11" rx="2.5" fill="${head}"/>
<rect x="13" y="16" width="38" height="33" rx="14" fill="${head}"/>
<rect x="17.5" y="21" width="29" height="23" rx="10" fill="${face}"/>
<ellipse cx="26" cy="31" rx="3" ry="3.8" fill="#12564A"/><ellipse cx="38" cy="31" rx="3" ry="3.8" fill="#12564A"/>
<circle cx="27" cy="29.6" r="1.1" fill="#fff"/><circle cx="39" cy="29.6" r="1.1" fill="#fff"/>
<path d="M27.5 37.5 Q32 41 36.5 37.5" stroke="#12564A" stroke-width="2.2" fill="none" stroke-linecap="round"/>
<circle cx="21.5" cy="37" r="2.2" fill="#F4A3A3" opacity=".8"/><circle cx="42.5" cy="37" r="2.2" fill="#F4A3A3" opacity=".8"/>
<rect x="24" y="51" width="16" height="5" rx="2.5" fill="${head}" opacity=".55"/>
</svg>`;
}

const uri = (s: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(s)}`;

export const BLENDY_LIGHT = uri(svg('#12564A', '#E2EEEA', '#FFFFFF'));
export const BLENDY_DARK = uri(svg('#1E2523', '#5FC4AC', '#F4FBF8'));
