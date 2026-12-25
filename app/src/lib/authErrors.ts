/** Password rule for sign-up. Supabase's "Minimum password length" must match (SETUP.md). */
export const PASSWORD_MIN = 8;
export const PASSWORD_RULE = `סיסמה של ${PASSWORD_MIN} תווים לפחות`;

/** Hebrew for Supabase Auth's English errors, so a user knows what to fix. */
export function authError(message: string): string {
  const m = message ?? '';
  if (m === 'Invalid login credentials') return 'אימייל או סיסמה שגויים';
  if (/email not confirmed/i.test(m)) return 'האימייל עוד לא אומת. נרשמים שוב עם אותו אימייל כדי לקבל קוד חדש.';
  if (/signups? not allowed|signup is disabled/i.test(m)) return 'ההרשמה סגורה כרגע.';
  if (/already registered|already exists/i.test(m)) return 'כבר יש משתמש עם האימייל הזה. אפשר להתחבר.';
  if (/error sending .*email|sending (confirmation|magic link|recovery)/i.test(m))
    return 'לא הצלחנו לשלוח את המייל עם הקוד. זו תקלה אצלנו, לא אצלך. נסו שוב מאוחר יותר.';
  if (/rate limit|too many|security purposes/i.test(m)) return 'יותר מדי ניסיונות. נסו שוב בעוד כמה דקות.';
  if (/password/i.test(m) && /weak|short|least|characters|should contain|pwned|known/i.test(m))
    return /pwned|known|leak/i.test(m)
      ? 'הסיסמה הזו מופיעה ברשימות של סיסמאות שדלפו. כדאי לבחור אחרת.'
      : `הסיסמה קצרה מדי. צריך ${PASSWORD_RULE}.`;
  if (/invalid.*email|email.*invalid/i.test(m)) return 'כתובת האימייל לא תקינה.';
  return m || 'משהו השתבש. נסו שוב.';
}
