// The little markdown the assistant may use, turned into lines and spans (pure, unit-tested).
// Supported: **bold**, bullet lines ("- ", "* ", "• "), numbered lines ("1. ").
// Anything else markdown-ish (# headings, stray ** or __) is dropped so no symbols show.

export type Span = { text: string; bold: boolean };
export type Line = { kind: 'text' | 'bullet' | 'number'; marker?: string; spans: Span[] };

function spans(s: string): Span[] {
  const out: Span[] = [];
  const parts = s.split('**');
  // An odd number of "**" leaves the last one unpaired: show that part as plain text.
  const paired = parts.length % 2 === 1;
  parts.forEach((p, i) => {
    const bold = paired && i % 2 === 1;
    const text = p.replace(/__/g, '');
    if (text) out.push({ text, bold });
  });
  return out;
}

export function parseChatMarkdown(src: string): Line[] {
  const lines: Line[] = [];
  for (const raw of src.replace(/\r/g, '').split('\n')) {
    const line = raw.trim();
    if (!line) {
      if (lines.length && lines[lines.length - 1].spans.length) lines.push({ kind: 'text', spans: [] });
      continue;
    }
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^[-*•]\s+(.*)$/))) lines.push({ kind: 'bullet', spans: spans(m[1]) });
    else if ((m = line.match(/^(\d{1,2})[.)]\s+(.*)$/))) lines.push({ kind: 'number', marker: `${m[1]}.`, spans: spans(m[2]) });
    else lines.push({ kind: 'text', spans: spans(line.replace(/^#{1,6}\s+/, '')) });
  }
  while (lines.length && !lines[lines.length - 1].spans.length) lines.pop();
  return lines;
}
