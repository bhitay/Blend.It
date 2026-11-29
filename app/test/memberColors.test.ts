import assert from 'node:assert/strict';
import { test } from 'node:test';
import { colorOf, ownerColors, PALETTE, takenBy, tint } from '../src/lib/memberColors';

const m = (user_id: string, color: string | null = null) => ({ user_id, color });

test('defaults by join order, chosen colors win, defaults avoid chosen ones', () => {
  assert.equal(colorOf([m('a'), m('b')], 'a'), PALETTE[0].hex);
  assert.equal(colorOf([m('a'), m('b')], 'b'), PALETTE[1].hex);
  assert.equal(colorOf([m('a', '#7C3AED'), m('b')], 'a'), '#7C3AED');
  assert.equal(colorOf([m('a', '#2563EB'), m('b')], 'b'), PALETTE[1].hex, 'blue taken, b gets pink');
  assert.equal(colorOf([m('a', '#16A34A'), m('b')], 'b'), PALETTE[1].hex, 'a changes to green: b stays pink');
  assert.equal(colorOf([m('a', '#7C3AED'), m('b')], 'b'), PALETTE[1].hex, 'a changes to purple: b stays pink');
  assert.equal(colorOf([m('a', '#DB2777'), m('b')], 'b'), PALETTE[2].hex, 'a chose pink: b moves to the next color, not blue');
  assert.equal(colorOf([m('a'), m('b', '#2563EB')], 'a'), PALETTE[1].hex, 'b chose blue: a takes the next free color');
});

test('two members chose the same color: the one who joined first keeps it', () => {
  const both = [m('a', '#DB2777'), m('b', '#DB2777')];
  assert.equal(colorOf(both, 'a'), '#DB2777');
  assert.equal(colorOf(both, 'b'), PALETTE[2].hex, 'b moves to the next free color (not blue, not pink)');
  assert.notEqual(colorOf([m('a', '#2563EB'), m('b', '#2563eb')], 'b'), '#2563EB', 'case-insensitive');
});

test('takenBy: colors shown by other members', () => {
  const ms = [m('a', '#16A34A'), m('b')];
  assert.deepEqual([...takenBy(ms, 'a').keys()], [PALETTE[1].hex]);
  assert.deepEqual([...takenBy(ms, 'b').keys()], ['#16A34A']);
});

test('owner colors: one member, everyone for joint, grey for a former member', () => {
  const members = [m('a', '#2563EB'), m('b', '#DB2777')];
  assert.deepEqual(ownerColors(members, 'a'), ['#2563EB']);
  assert.deepEqual(ownerColors(members, null), ['#2563EB', '#DB2777']);
  assert.deepEqual(ownerColors(members, 'gone'), ['#98A2B3']);
});

test('tint', () => {
  assert.equal(tint('#2563EB', 0.1), '#2563EB1A');
});
