import assert from 'node:assert/strict';
import { test } from 'node:test';
import { authError } from '../src/lib/authErrors';

test('password errors give one rule: 8 characters, no letters required', () => {
  for (const m of ['Password should be at least 10 characters.', 'Password is too short', 'Password should contain at least one character of each: abcdefghijklmnopqrstuvwxyz']) {
    assert.equal(authError(m), 'הסיסמה קצרה מדי. צריך סיסמה של 8 תווים לפחות.');
  }
});

test('the email provider failing is ours, not the user\'s', () => {
  assert.match(authError('Error sending confirmation email'), /לא הצלחנו לשלוח את המייל/);
});

test('other known errors in Hebrew; unknown ones pass through', () => {
  assert.equal(authError('Invalid login credentials'), 'אימייל או סיסמה שגויים');
  assert.match(authError('email rate limit exceeded'), /יותר מדי ניסיונות/);
  assert.match(authError('User already registered'), /כבר יש משתמש/);
  assert.equal(authError('Something new'), 'Something new');
  assert.equal(authError(''), 'משהו השתבש. נסו שוב.');
});
