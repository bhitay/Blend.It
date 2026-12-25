import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Share, View } from 'react-native';
import { cancelMerge, confirmMerge, createMergeInvite, fetchLastMerge, fetchOpenMerge, notifyMerge, reauthenticate, type OpenMerge } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { MERGE_CODE_MINUTES, reviewLines, type MergeRow } from '@/lib/merge';
import { Callout, EmailLine, MergeItemsList } from '@/components/MergeParts';
import { useHousehold, useSession } from '@/lib/session';
import { formatInviteCode } from './InviteCard';
import { Button, Card, colors, ErrorText, Field, Text, styles } from './ui';

function left(iso: string | null, now: number): string {
  const s = iso ? Math.max(0, Math.floor((new Date(iso).getTime() - now) / 1000)) : 0;
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** Password (and the 2FA code, if on): the server accepts a merge step only after a fresh sign-in. */
export function ReauthFields(props: { password: string; setPassword: (v: string) => void; code: string; setCode: (v: string) => void }) {
  const { mfaEnabled } = useSession();
  return (
    <>
      <Field label="הסיסמה שלך" value={props.password} onChangeText={props.setPassword} secureTextEntry autoComplete="current-password" textContentType="password" />
      {mfaEnabled ? (
        <Field label="קוד אימות דו-שלבי" value={props.code} onChangeText={props.setCode} keyboardType="number-pad" maxLength={8} textContentType="oneTimeCode" />
      ) : null}
    </>
  );
}

/**
 * Household screen: merging with another household (migration 0016).
 *   alone and owner → invite to a merge, or enter a code (settings/merge);
 *   inviter with a request waiting → see who and what, confirm with the password, or decline;
 *   invitee waiting → "waiting for …", cancel;
 *   after a merge → when it happened.
 */
export default function MergeCard() {
  const { household, members, userId, refreshHousehold } = useHousehold();
  const solo = members.length === 1 && members[0]?.user_id === userId && members[0]?.role === 'owner';
  const [open, setOpen] = useState<OpenMerge | null>(null);
  const [last, setLast] = useState<MergeRow | null>(null);
  const [code, setCode] = useState<{ code: string; expires_at: string } | null>(null);
  const [password, setPassword] = useState('');
  const [mfa, setMfa] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  const load = useCallback(async () => {
    const [o, l] = await Promise.all([fetchOpenMerge().catch(() => null), fetchLastMerge(household.id).catch(() => null)]);
    setOpen(o);
    setLast(l);
    if (!o || o.status !== 'invited') setCode(null);
  }, [household.id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // While something is open: a countdown, and a refresh so the other side's step shows up.
  useEffect(() => {
    if (!open && !code) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const poll = setInterval(async () => {
      const before = open;
      await load();
      // The invitee's household changes once the inviter confirms.
      if (before?.role === 'invitee') await refreshHousehold();
    }, 8000);
    return () => {
      clearInterval(tick);
      clearInterval(poll);
    };
  }, [open, code, load, refreshHousehold]);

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

  if (done) {
    return (
      <Card>
        <View style={styles.row}>
          <Ionicons name="checkmark-circle" size={22} color={colors.positive} />
          <Text style={{ fontWeight: '700', flex: 1 }}>משקי הבית מוזגו</Text>
        </View>
        <Text style={styles.muted}>{done}</Text>
      </Card>
    );
  }

  // Inviter: a request is waiting.
  if (open?.role === 'inviter' && open.status === 'requested') {
    const review = open.summary ? reviewLines(open.summary) : [];
    return (
      <Card>
        <View style={[styles.row, { gap: 8 }]}>
          <Ionicons name="git-merge-outline" size={22} color={colors.primary} />
          <Text style={{ fontWeight: '800', fontSize: 17, flex: 1 }}>בקשה למזג משקי בית</Text>
        </View>
        <View style={{ backgroundColor: colors.primarySoft, borderRadius: 14, padding: 14, gap: 4, alignItems: 'center' }}>
          <Text style={[styles.muted, { fontSize: 13 }]}>מבקש/ת להצטרף עם כל הנתונים{open.other_name ? `: ${open.other_name}` : ''}</Text>
          <EmailLine email={open.other_email} size={18} />
        </View>
        <Text style={{ fontWeight: '700' }}>מה יעבור אליך</Text>
        {open.summary ? <MergeItemsList moves={open.summary} /> : null}
        {review.length ? (
          <Callout tone="warn" icon="eye-outline" title="כדאי לבדוק אחרי המיזוג">
            {review.map((r) => (
              <Text key={r} style={{ fontSize: 14 }}>{r}</Text>
            ))}
          </Callout>
        ) : null}
        <Callout tone="info" icon="shield-checkmark-outline" title="את/ה נשאר/ת המנהל/ת">
          <Text style={{ fontSize: 14 }}>אחרי האישור יהיה משק בית משותף אחד. החבר/ה החדש/ה יראה/תראה את כל הנתונים שלו. לפני המיזוג נשמר גיבוי מלא.</Text>
        </Callout>
        <ReauthFields password={password} setPassword={setPassword} code={mfa} setCode={setMfa} />
        <ErrorText>{error}</ErrorText>
        <Button
          title="אישור המיזוג"
          loading={busy}
          onPress={() =>
            run(async () => {
              await reauthenticate(password, mfa || undefined);
              await confirmMerge(open.id);
              notifyMerge(open.id, 'merged');
              setPassword('');
              setDone('החבר/ה החדש/ה הצטרף/ה למשק הבית, וכל הנתונים שלו/ה כאן. נשלח מייל לשניכם.');
              await refreshHousehold();
            })
          }
        />
        <Button title="דחייה" variant="danger" disabled={busy} onPress={() => run(async () => { await cancelMerge(open.id); await load(); })} />
      </Card>
    );
  }

  // Invitee: waiting for the other side.
  if (open?.role === 'invitee') {
    return (
      <Card>
        <Text style={{ fontWeight: '700' }}>ממתין לאישור המיזוג</Text>
        <Text style={styles.muted}>ביקשת למזג את משק הבית שלך לתוך "{open.household_name}". המיזוג יקרה כשיאשר/תאשר:</Text>
        <EmailLine email={open.other_email} />
        <Text style={[styles.muted, { fontSize: 13 }]}>הבקשה בתוקף 24 שעות. עד אז שום דבר לא זז.</Text>
        <ErrorText>{error}</ErrorText>
        <Button title="ביטול הבקשה" variant="danger" loading={busy} onPress={() => run(async () => { await cancelMerge(open.id); await load(); })} />
      </Card>
    );
  }

  // Inviter: a code is out.
  if (open?.role === 'inviter' && open.status === 'invited') {
    return (
      <Card>
        <Text style={{ fontWeight: '700' }}>קוד מיזוג חד-פעמי</Text>
        {code ? (
          <>
            <Text selectable style={{ fontSize: 24, fontWeight: '800', letterSpacing: 2, textAlign: 'center', color: colors.primary, writingDirection: 'ltr' }}>
              {formatInviteCode(code.code)}
            </Text>
            <Button
              title="שליחת הקוד"
              onPress={() =>
                Share.share({ message: `קוד למיזוג משקי בית ב-BlendIt (תקף ל-${MERGE_CODE_MINUTES} דקות, לשימוש אחד): ${formatInviteCode(code.code)}` }).catch(() => {})
              }
            />
          </>
        ) : (
          <Text style={styles.muted}>הקוד מוצג רק פעם אחת, כשיוצרים אותו. אם הוא לא אצלך, בטלו וצרו חדש.</Text>
        )}
        <View style={[styles.row, { justifyContent: 'center' }]}>
          <Ionicons name="time-outline" size={16} color={colors.muted} />
          <Text style={styles.muted}>בתוקף עוד {left(open.code_expires_at, now)} · עובד פעם אחת בלבד</Text>
        </View>
        <ErrorText>{error}</ErrorText>
        <Button title="ביטול הקוד" variant="danger" loading={busy} onPress={() => run(async () => { await cancelMerge(open.id); setCode(null); await load(); })} />
      </Card>
    );
  }

  if (!solo) {
    return last?.merged_at ? <Text style={[styles.muted, { fontSize: 13 }]}>משקי הבית מוזגו ב-{formatDate(last.merged_at)}.</Text> : null;
  }

  return (
    <Card>
      <Text style={{ fontWeight: '700' }}>מיזוג עם משק בית אחר</Text>
      <Text style={styles.muted}>
        לשניכם כבר יש משק בית עם נתונים? אחד יוצר קוד מיזוג ונשאר המנהל. השני מזין את הקוד, וכל הנתונים שלו עוברים למשק הבית המשותף. שניכם מאשרים עם הסיסמה.
      </Text>
      <ErrorText>{error}</ErrorText>
      <Button
        title="יצירת קוד מיזוג"
        loading={busy}
        onPress={() =>
          run(async () => {
            setCode(await createMergeInvite());
            await load();
          })
        }
      />
      <Button title="יש לי קוד מיזוג" variant="secondary" onPress={() => router.push('/settings/merge')} />
    </Card>
  );
}
