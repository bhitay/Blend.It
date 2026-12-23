// Runs after `expo export -p web`: makes dist/index.html installable to the home screen
// (manifest, iOS standalone meta tags, Hebrew RTL).
import { readFileSync, writeFileSync } from 'node:fs';

const file = new URL('../dist/index.html', import.meta.url);
let html = readFileSync(file, 'utf8');

// The app's typefaces, served from /fonts (public/fonts, SIL Open Font License): Assistant for
// text, Frank Ruhl Libre for titles and large amounts (components/ui.tsx → fonts).
const HEBREW = 'U+0307-0308,U+0590-05FF,U+200C-2010,U+20AA,U+25CC,U+FB1D-FB4F';
const LATIN =
  'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const face = (family, file, weights, range) =>
  `@font-face{font-family:'${family}';font-style:normal;font-display:swap;font-weight:${weights};src:url(/fonts/${file}) format('woff2');unicode-range:${range}}`;
const fontFaces = [
  face('Assistant', 'assistant-hebrew-wght-normal.woff2', '200 800', HEBREW),
  face('Assistant', 'assistant-latin-wght-normal.woff2', '200 800', LATIN),
  face('Frank Ruhl Libre', 'frank-ruhl-libre-hebrew-wght-normal.woff2', '300 900', HEBREW),
  face('Frank Ruhl Libre', 'frank-ruhl-libre-latin-wght-normal.woff2', '300 900', LATIN),
].join('');

const head = `
    <link rel="manifest" href="/manifest.json" />
    <link rel="apple-touch-icon" href="/icon-180.png" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="default" />
    <meta name="apple-mobile-web-app-title" content="BlendIt" />
    <meta name="theme-color" content="#F5F2EC" />
    <link rel="preload" href="/fonts/assistant-hebrew-wght-normal.woff2" as="font" type="font/woff2" crossorigin />
    <link rel="preload" href="/fonts/frank-ruhl-libre-hebrew-wght-normal.woff2" as="font" type="font/woff2" crossorigin />
    <style id="blendit-fonts">${fontFaces}</style>`;

html = html
  .replace(/<html[^>]*>/, '<html lang="he" dir="rtl">')
  .replace(/<meta name="viewport"[^>]*>/, '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />')
  .replace('</head>', `${head}\n  </head>`);

writeFileSync(file, html);
console.log('pwa: patched dist/index.html');
