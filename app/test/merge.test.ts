import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isMergeWord, mergedEmail, mergeError, moveLines, requestedEmail, reviewLines, type MergeMoves } from '../src/lib/merge';

const moves: MergeMoves = {
  accounts: 3, snapshots: 12, transactions: 1, policies: 2, incomes: 0, plans: 1, imports: 0,
  joint_accounts: [{ source: 's', target: 't' }], review_policies: ['p'], review_accounts: [],
};

test('what moves: counts in Hebrew, only what exists', () => {
  assert.deepEqual(moveLines(moves), ['3 חשבונות, עם היסטוריית היתרות', 'תנועה אחת', '2 ביטוחים', 'תכנית עתידית אחת']);
  assert.equal(reviewLines(moves).length, 2);
  assert.match(reviewLines(moves)[0], /חשבון משותף אחד/);
  assert.deepEqual(moveLines({ ...moves, accounts: 0, transactions: 0, policies: 0, plans: 0 }), []);
});

test('the confirmation word must be exact', () => {
  assert.ok(isMergeWord(' מיזוג '));
  assert.ok(!isMergeWord('כן'));
  assert.ok(!isMergeWord('מיזו'));
});

test('server errors in Hebrew', () => {
  assert.match(mergeError('invalid merge code'), /הקוד לא תקין/);
  assert.match(mergeError('sign in again to confirm'), /סיסמה/);
  assert.match(mergeError('merge check failed: 2 row(s) would be lost'), /שום דבר לא השתנה/);
  assert.equal(mergeError('something else'), 'something else');
});

test('emails: no amounts, escaped, with who and what', () => {
  const r = requestedEmail('b<x>@example.com', moves, 'https://app.example');
  assert.match(r.text, /b<x>@example\.com/);
  assert.ok(r.html.includes('b&lt;x&gt;@example.com') && !r.html.includes('b<x>'));
  assert.match(r.text, /3 חשבונות/);
  assert.ok(!/₪/.test(r.text + r.html));
  const m = mergedEmail('invitee', 'הבית', 'a@example.com', '');
  assert.match(m.text, /מוזג לתוך "הבית" של a@example\.com/);
  assert.ok(!m.html.includes('href'));
});

import { historyLine, itemGroups } from '../src/lib/mergeItems';

test('item by item: grouped by type with names, flags for joint and look-alike, no empty groups', () => {
  const g = itemGroups({
    ...moves,
    joint_accounts: [{ source: 'a1', target: 't' }],
    review_policies: ['p1'],
    items: {
      accounts: [{ id: 'a1', kind: 'bank', name: 'עו"ש לאומי' }, { id: 'a2', kind: 'study_fund', name: 'קרן השתלמות' }],
      policies: [{ id: 'p1', type: 'health', insurer: 'הראל', product: null }],
      incomes: [],
      plans: [{ id: 'f1', title: 'דירה' }],
    },
  });
  assert.deepEqual(g.map((x) => x.key), ['accounts', 'policies', 'plans']);
  assert.equal(g[0].items[0].label, 'עו"ש');
  assert.equal(g[0].items[0].detail, 'עו"ש לאומי');
  assert.equal(g[0].items[0].flag, 'משותף, יאוחד');
  assert.equal(g[0].items[1].detail, undefined, 'a name equal to the type is not repeated');
  assert.equal(g[1].items[0].label, 'ביטוח בריאות');
  assert.equal(g[1].items[0].flag, 'נראה כפול');
  assert.deepEqual(itemGroups(moves), [], 'before migration 0018 there is no item list');
  assert.match(historyLine(moves)!, /תנועה אחת, 12 עדכוני יתרה/);
  assert.equal(historyLine({ ...moves, transactions: 0, snapshots: 0, imports: 0 }), null);
});
