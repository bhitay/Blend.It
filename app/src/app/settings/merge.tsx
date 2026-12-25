import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ReauthFields } from '@/components/MergeCard';
import { Callout, EmailLine, MergeItemsList } from '@/components/MergeParts';
import { Button, Card, colors, ErrorText, Field, Screen, Text, styles } from '@/components/ui';
import { notifyMerge, previewMerge, reauthenticate, requestMerge } from '@/lib/api';
import { isMergeWord, MERGE_WORD, reviewLines, UNDO_DAYS, type MergePreview } from '@/lib/merge';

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
          <View style={{ alignItems: 'center', gap: 10, paddingVertical: 8 }}>
            <Ionicons name="paper-plane-outline" size={36} color={colors.primary} />
            <Text style={{ fontWeight: '800', fontSize: 18 }}>הבקשה נשלחה</Text>
            <Text style={[styles.muted, { textAlign: 'center' }]}>עכשיו צריך לאשר אותה באפליקציה:</Text>
            <EmailLine email={preview.inviter_email} />
          </View>
          <Callout tone="info" icon="time-outline" title="עד האישור שום דבר לא זז">
            <Text style={styles.muted}>הבקשה בתוקף 24 שעות. אפשר לבטל אותה במסך משק הבית.</Text>
          </Callout>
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

  const review = reviewLines(preview.moves);
  return (
    <Screen>
      <Card>
        <Text style={[styles.muted, { textAlign: 'center' }]}>מיזוג לתוך משק הבית</Text>
        <Text style={{ fontWeight: '800', fontSize: 20, textAlign: 'center' }}>{preview.household_name}</Text>
        <View style={{ backgroundColor: colors.primarySoft, borderRadius: 14, padding: 14, gap: 4, alignItems: 'center' }}>
          <Text style={[styles.muted, { fontSize: 13 }]}>שמנוהל על ידי{preview.inviter_name ? ` ${preview.inviter_name}` : ''}</Text>
          <EmailLine email={preview.inviter_email} size={19} />
        </View>
        <Callout tone="danger" icon="alert-circle-outline" title="מכירים את הכתובת הזו? אם לא, עצרו כאן." />
      </Card>

      <Card>
        <Text style={{ fontWeight: '800', fontSize: 17 }}>מה יעבור</Text>
        <MergeItemsList moves={preview.moves} />
        {review.length ? (
          <Callout tone="warn" icon="eye-outline" title="כדאי לבדוק אחרי המיזוג">
            {review.map((r) => (
              <Text key={r} style={{ fontSize: 14 }}>{r}</Text>
            ))}
          </Callout>
        ) : null}
      </Card>

      <Card>
        <Callout tone="warn" icon="home-outline" title="אחרי המיזוג לא יהיה לך יותר משק בית משלך">
          <Text style={{ fontSize: 14 }}>יהיה רק משק הבית המשותף. המנהל/ת יראה/תראה את כל הנתונים שלך, ואת/ה תהיה/י חבר/ה בו.</Text>
          <Text style={{ fontSize: 14 }}>לפני המיזוג נשמר גיבוי מלא של משק הבית שלך, ואפשר לבטל את המיזוג בתוך {UNDO_DAYS} ימים.</Text>
        </Callout>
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
