import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ReauthFields } from '@/components/MergeCard';
import { Button, Card, colors, ErrorText, Field, Screen, Text, styles } from '@/components/ui';
import { notifyMerge, previewMerge, reauthenticate, requestMerge } from '@/lib/api';
import { isMergeWord, MERGE_WORD, moveLines, reviewLines, type MergePreview } from '@/lib/merge';

/**
 * The invitee: enter the merge code → see exactly what happens and with whom → type the word
 * and the password → the request goes to the inviter, who confirms. Nothing moves before that.
 */
export default function MergeScreen() {
  const [code, setCode] = useState('');
  const [preview, setPreview] = useState<MergePreview | null>(null);
  const [word, setWord] = useState('');
  const [password, setPassword] = useState('');
  const [mfa, setMfa] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (sent && preview) {
    return (
      <Screen>
        <Card>
          <View style={styles.row}>
            <Ionicons name="paper-plane-outline" size={22} color={colors.primary} />
            <Text style={{ fontWeight: '700', flex: 1 }}>הבקשה נשלחה</Text>
          </View>
          <Text style={styles.muted}>
            {preview.inviter_email} צריך/ה לאשר את המיזוג באפליקציה. עד אז שום דבר לא זז. אפשר לבטל במסך משק הבית.
          </Text>
          <Button title="חזרה למשק הבית" onPress={() => router.back()} />
        </Card>
      </Screen>
    );
  }

  if (!preview) {
    return (
      <Screen>
        <Card>
          <Text style={{ fontWeight: '700' }}>הזנת קוד מיזוג</Text>
          <Text style={styles.muted}>את הקוד יוצר מי שינהל את משק הבית המשותף, במסך משק הבית שלו. בשלב הזה רק רואים מה יקרה. שום דבר עוד לא זז.</Text>
          <Field label="קוד מיזוג" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} />
          <ErrorText>{error}</ErrorText>
          <Button title="המשך" loading={busy} onPress={() => run(async () => setPreview(await previewMerge(code)))} />
        </Card>
      </Screen>
    );
  }

  const lines = moveLines(preview.moves);
  const review = reviewLines(preview.moves);
  return (
    <Screen>
      <Card>
        <Text style={{ fontWeight: '700' }}>מיזוג לתוך "{preview.household_name}"</Text>
        <Text style={styles.muted}>המנהל/ת של משק הבית הזה:</Text>
        <Text selectable style={{ fontSize: 20, fontWeight: '800', textAlign: 'center', writingDirection: 'ltr', color: colors.primary }}>
          {preview.inviter_email}
        </Text>
        {preview.inviter_name ? <Text style={[styles.muted, { textAlign: 'center' }]}>{preview.inviter_name}</Text> : null}
        <Text style={{ fontWeight: '700', color: colors.negative }}>מכירים את הכתובת הזו? אם לא, אל תמשיכו.</Text>
      </Card>

      <Card>
        <Text style={{ fontWeight: '700' }}>מה יקרה</Text>
        <Text>• {lines.length ? `יעברו: ${lines.join(', ')}.` : 'אין אצלך עדיין נתונים.'}</Text>
        <Text>• אחרי המיזוג {preview.inviter_email} ינהל/תנהל את משק הבית ויראה/תראה את כל הנתונים שלך. את/ה תהיה/י חבר/ה בו.</Text>
        <Text>• משק הבית הנוכחי שלך ייסגר. לפני המיזוג נשמר גיבוי מלא.</Text>
        {review.map((r) => (
          <Text key={r}>• {r}</Text>
        ))}
      </Card>

      <Card>
        <Text style={{ fontWeight: '700' }}>אישור</Text>
        <Field label={`כדי לאשר, הקלידו "${MERGE_WORD}"`} value={word} onChangeText={setWord} autoCorrect={false} />
        <ReauthFields password={password} setPassword={setPassword} code={mfa} setCode={setMfa} />
        <ErrorText>{error}</ErrorText>
        <Button
          title="שליחת בקשת מיזוג"
          loading={busy}
          disabled={!isMergeWord(word) || !password}
          onPress={() =>
            run(async () => {
              await reauthenticate(password, mfa || undefined);
              const id = await requestMerge(code, word);
              notifyMerge(id, 'requested');
              setPassword('');
              setSent(true);
            })
          }
        />
        <Button title="ביטול" variant="secondary" disabled={busy} onPress={() => router.back()} />
      </Card>
    </Screen>
  );
}
