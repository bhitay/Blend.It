import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseChatMarkdown } from '../src/lib/chatMarkdown';

test('bold and bullets become structure, with no asterisks left', () => {
  const lines = parseChatMarkdown('סיכום ההון:\n- **פנסיה**: 120,000 ₪\n* **השתלמות**: 40,000 ₪\n\n1. שלב ראשון');
  assert.deepEqual(lines.map((l) => l.kind), ['text', 'bullet', 'bullet', 'text', 'number']);
  assert.deepEqual(lines[1].spans, [{ text: 'פנסיה', bold: true }, { text: ': 120,000 ₪', bold: false }]);
  assert.equal(lines[4].marker, '1.');
  assert.ok(!JSON.stringify(lines).includes('*'));
});

test('headings and an unpaired ** show as plain text', () => {
  const lines = parseChatMarkdown('## הון\nסך הכל**');
  assert.deepEqual(lines[0].spans, [{ text: 'הון', bold: false }]);
  assert.deepEqual(lines[1].spans, [{ text: 'סך הכל', bold: false }]);
});
