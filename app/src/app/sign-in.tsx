import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';
import { Button, Card, colors, display, Field, ErrorText, Screen, styles, Text } from '@/components/ui';
import { isAvailable } from '@/lib/deviceAuth';
import { offerPasskeyAutofill, signInWithPasskey } from '@/lib/passkeys';
import { usePrivacy } from '@/lib/privacy';
import { supabase } from '@/lib/supabase';

/** Hebrew for the errors a user can fix. */
function authError(message: string): string {
  if (message === 'Invalid login credentials') return 'אימייל או סיסמה שגויים';
  if (/email not confirmed/i.test(message)) return 'האימייל עוד לא אומת. נרשמים שוב עם אותו אימייל כדי לקבל קוד חדש.';
  if (/signups? not allowed|signup is disabled/i.test(message)) return 'ההרשמה סגורה כרגע.';
  if (/rate limit|too many|security purposes/i.test(message)) return 'יותר מדי ניסיונות. נסו שוב בעוד כמה דקות.';
  if (/password/i.test(message) && /weak|short|least|characters/i.test(message)) return 'הסיסמה חלשה מדי. כדאי לפחות 10 תווים, עם אותיות ומספרים.';
  return message || 'משהו השתבש. נסו שוב.';
}

/** Tells the admin about the new user (api/signup.ts). Best effort: the daily job catches misses. */
function notifyAdmin() {
  const base = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '') ?? '';
  supabase.auth.getSession().then(({ data }) => {
    const token = data.session?.access_token;
    if (token) fetch(`${base}/api/signup`, { method: 'POST', headers: { authorization: `Bearer ${token}` } }).catch(() => {});
  });
}

export default function SignIn() {
  const [mode, setMode] = useState<'in' | 'up' | 'code'>('in');
  const [code, setCode] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [faceId, setFaceId] = useState(false);
  const { signedInJustNow } = usePrivacy();

  // Passkey suggestion above the keyboard on the email field (no extra iOS sheet).
  const autofill = useRef<AbortController | null>(null);
  useEffect(() => {
    isAvailable().then(setFaceId);
    const ctrl = new AbortController();
    autofill.current = ctrl;
    offerPasskeyAutofill(ctrl.signal).then((ok) => {
      if (ok) signedInJustNow();
    });
    return () => ctrl.abort();
  }, [signedInJustNow]);

  async function passkey() {
    setError(null);
    autofill.current?.abort(); // only one Face ID request at a time
    setBusy(true);
    try {
      await signInWithPasskey();
      signedInJustNow();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    setError(null);
    setInfo(null);
    if (!email.trim() || password.length < 8) {
      setError('צריך אימייל וסיסמה של 8 תווים לפחות');
      return;
    }
    setBusy(true);
    const creds = { email: email.trim(), password };
    const { data, error } =
      mode === 'in' ? await supabase.auth.signInWithPassword(creds) : await supabase.auth.signUp(creds);
    setBusy(false);
    if (error) {
      setError(authError(error.message));
    } else if (mode === 'up' && !data.session) {
      // Email confirmation is on: a 6-digit code was sent to the address.
      setInfo(`שלחנו קוד אימות ל-${email.trim()}. הקוד מגיע תוך דקה. כדאי לבדוק גם בספאם.`);
      setCode('');
      setMode('code');
    } else if (data.session) {
      if (mode === 'up') notifyAdmin();
      signedInJustNow();
    }
  }

  async function verify() {
    setError(null);
    const token = code.replace(/\D/g, '');
    if (token.length < 6) {
      setError('הקוד מהמייל הוא 6 ספרות');
      return;
    }
    setBusy(true);
    const { data, error } = await supabase.auth.verifyOtp({ email: email.trim(), token, type: 'email' });
    setBusy(false);
    if (error || !data.session) {
      setError(error && /expired|invalid/i.test(error.message) ? 'הקוד שגוי או שפג תוקפו. אפשר לבקש קוד חדש.' : authError(error?.message ?? ''));
      return;
    }
    notifyAdmin();
    signedInJustNow();
  }

  async function resend() {
    setError(null);
    setBusy(true);
    const { error } = await supabase.auth.resend({ type: 'signup', email: email.trim() });
    setBusy(false);
    if (error) setError(authError(error.message));
    else setInfo('שלחנו קוד חדש. הקוד הקודם כבר לא תקף.');
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <Screen edges={['top', 'bottom']}>
        <View style={{ marginTop: 48, marginBottom: 8, gap: 6 }}>
          <Text style={{ fontSize: 38, ...display, color: colors.primary, alignSelf: 'flex-start' }}>BlendIt</Text>
          <Text style={styles.muted}>כל הכסף של המשפחה, במקום אחד.</Text>
        </View>
        {mode === 'code' ? (
          <Card>
            <Text style={{ fontWeight: '700' }}>אימות האימייל</Text>
            {info ? <Text style={styles.muted}>{info}</Text> : null}
            <Field
              label="הקוד מהמייל"
              value={code}
              onChangeText={setCode}
              keyboardType="number-pad"
              autoComplete={'one-time-code' as 'off'}
              textContentType="oneTimeCode"
              maxLength={8}
              onSubmitEditing={verify}
            />
            <ErrorText>{error}</ErrorText>
            <Button title="אישור" onPress={verify} loading={busy} />
            <Button title="שליחת קוד חדש" variant="secondary" onPress={resend} disabled={busy} />
          </Card>
        ) : (
        <Card>
          <Field
            label="אימייל"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete={(faceId ? 'username webauthn' : 'email') as 'email'}
            keyboardType="email-address"
            textContentType="emailAddress"
          />
          <Field
            label="סיסמה"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
            textContentType={mode === 'in' ? 'password' : 'newPassword'}
            onSubmitEditing={submit}
          />
          <ErrorText>{error}</ErrorText>
          {info ? <Text style={{ color: colors.positive }}>{info}</Text> : null}
          <Button title={mode === 'in' ? 'התחברות' : 'יצירת משתמש'} onPress={submit} loading={busy} />
        </Card>
        )}
        {faceId && mode === 'in' ? <Button title="כניסה עם Face ID" variant="secondary" onPress={passkey} /> : null}
        <Pressable
          onPress={() => {
            setError(null);
            setInfo(null);
            setMode(mode === 'in' ? 'up' : 'in');
          }}
          accessibilityRole="button"
        >
          <Text style={{ textAlign: 'center', color: colors.primary, fontWeight: '600' }}>
            {mode === 'in' ? 'אין לך משתמש? הרשמה' : 'כבר רשומים? התחברות'}
          </Text>
        </Pressable>
        {mode === 'up' ? (
          <Text style={[styles.muted, { textAlign: 'center', fontSize: 13 }]}>
            נשלח אליך קוד אימות במייל. משתמש חדש מקבל משק בית משלו, ומצטרף למשפחה רק עם קוד הזמנה ובאישור המנהל.
          </Text>
        ) : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}
