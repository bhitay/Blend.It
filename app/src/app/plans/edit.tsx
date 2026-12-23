// A future plan: what, how much, by when, what's saved (a number, or an account whose balance
// counts), and how much a month. A live preview says whether that gets there in time.

import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Platform, View } from 'react-native';
import { statusText } from '@/components/Plans';
import { PrivateText } from '@/components/PrivateText';
import { Button, Card, Chips, ErrorText, Field, Loading, Screen, SectionTitle, styles, Text } from '@/components/ui';
import { createPlan, deletePlan, fetchPlan, updatePlan } from '@/lib/api';
import { KINDS } from '@/lib/accountKinds';
import { formatMoney, parseAmount, todayISO } from '@/lib/format';
import { parseMonth, PLAN_ICONS, planProgress, type Plan, type PlanInput } from '@/lib/plans';
import { useAccounts } from '@/lib/useAccounts';
import { useHousehold } from '@/lib/session';

const NUMBER = '__number__';
const amountOf = (s: string) => (s.trim() ? parseAmount(s) : null);
const str = (n: number | null | undefined) => (n == null ? '' : String(n));

const showMonth = (iso: string | null) => (iso ? `${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

export default function PlanEdit() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { household } = useHousehold();
  const { accounts } = useAccounts();
  const [existing, setExisting] = useState<Plan | null>(null);
  const [loaded, setLoaded] = useState(!id);
  const [title, setTitle] = useState('');
  const [icon, setIcon] = useState('home-outline');
  const [target, setTarget] = useState('');
  const [date, setDate] = useState('');
  const [source, setSource] = useState<string>(NUMBER); // NUMBER, or an account id
  const [saved, setSaved] = useState('');
  const [monthly, setMonthly] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    fetchPlan(id)
      .then((p) => {
        if (p) {
          setExisting(p);
          setTitle(p.title);
          setIcon(p.icon ?? 'flag-outline');
          setTarget(str(p.target_amount));
          setDate(showMonth(p.target_date));
          setSource(p.account_id ?? NUMBER);
          setSaved(p.saved_amount ? str(p.saved_amount) : '');
          setMonthly(str(p.monthly_contribution));
          setNotes(p.notes ?? '');
        }
        setLoaded(true);
      })
      .catch((e) => setError((e as Error).message));
  }, [id]);

  if (!loaded) return error ? <ErrorText>{error}</ErrorText> : <Loading />;

  // Accounts whose balance can stand for what's saved (assets, not liabilities or property).
  const savingAccounts = (accounts ?? []).filter((a) => !a.archived && !a.is_liability && a.kind !== 'real_estate' && a.kind !== 'pension');

  const input = (): PlanInput | string => {
    const t = amountOf(target);
    // No name typed: the category's ("דירה").
    const name = title.trim() || PLAN_ICONS.find((i) => i.id === icon)?.label || '';
    if (!name) return 'איך קוראים לתכנית?';
    if (t == null || t <= 0) return 'כמה צריך?';
    const d = date.trim() ? parseMonth(date) : null;
    if (date.trim() && !d) return 'עד מתי? למשל 12/2027';
    const s = source === NUMBER ? (amountOf(saved) ?? 0) : 0;
    const m = amountOf(monthly);
    if (s < 0 || (m != null && m < 0)) return 'אחד הסכומים לא תקין';
    return {
      title: name.slice(0, 60),
      icon,
      target_amount: t,
      target_date: d,
      saved_amount: s,
      account_id: source === NUMBER ? null : source,
      monthly_contribution: m,
      notes: notes.trim().slice(0, 500) || null,
    };
  };

  const draft = input();
  const preview =
    typeof draft === 'string'
      ? null
      : planProgress(
          { ...draft, id: '', household_id: '' },
          draft.account_id ? (accounts?.find((a) => a.id === draft.account_id)?.balance ?? null) : null,
          todayISO(),
        );

  async function save() {
    setError(null);
    const p = input();
    if (typeof p === 'string') return setError(p);
    setBusy(true);
    try {
      if (existing) await updatePlan(existing.id, p);
      else await createPlan(household.id, p);
      router.back();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  function remove() {
    if (!existing) return;
    const go = async () => {
      setBusy(true);
      try {
        await deletePlan(existing.id);
        router.back();
      } catch (e) {
        setError((e as Error).message);
        setBusy(false);
      }
    };
    const msg = 'למחוק את התכנית?';
    if (Platform.OS === 'web') {
      if (window.confirm(msg)) go();
    } else {
      Alert.alert('מחיקת תכנית', msg, [
        { text: 'ביטול', style: 'cancel' },
        { text: 'מחיקה', style: 'destructive', onPress: go },
      ]);
    }
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: existing ? existing.title : 'תכנית חדשה' }} />
      <SectionTitle>מה</SectionTitle>
      <Chips
        options={PLAN_ICONS.map((i) => ({ id: i.id, label: i.label }))}
        value={icon}
        onChange={(v) => {
          setIcon(v);
        }}
      />
      <Card>
        <Field label="שם (לא חובה)" value={title} onChangeText={setTitle} placeholder={PLAN_ICONS.find((i) => i.id === icon)?.label} />
        <Field label="כמה צריך (₪)" value={target} onChangeText={setTarget} keyboardType="numbers-and-punctuation" />
        <Field label="עד מתי (לא חובה)" value={date} onChangeText={setDate} placeholder="12/2027" keyboardType="numbers-and-punctuation" />
      </Card>

      <SectionTitle>כמה כבר יש</SectionTitle>
      <Chips
        options={[{ id: NUMBER, label: 'סכום' }, ...savingAccounts.map((a) => ({ id: a.id, label: `${a.name} (${KINDS[a.kind].label})` }))]}
        value={source}
        onChange={setSource}
      />
      <Card>
        {source === NUMBER ? (
          <Field label="נחסך עד עכשיו (₪)" value={saved} onChangeText={setSaved} keyboardType="numbers-and-punctuation" />
        ) : (
          <Text style={styles.muted}>היתרה של החשבון נספרת כמה שנחסך, ומתעדכנת לבד עם כל דוח.</Text>
        )}
        <Field label="שמים בצד כל חודש (₪, לא חובה)" value={monthly} onChangeText={setMonthly} keyboardType="numbers-and-punctuation" />
        <Field label="הערות" value={notes} onChangeText={setNotes} multiline style={{ height: 70, paddingTop: 10 }} />
      </Card>

      {preview && typeof draft !== 'string' ? (
        <Card style={{ gap: 4 }}>
          <PrivateText style={{ fontWeight: '700' }}>{`חסרים ${formatMoney(preview.remaining)}`}</PrivateText>
          <PrivateText style={{ color: statusText(preview, { ...draft, id: '', household_id: '' }).color }}>
            {statusText(preview, { ...draft, id: '', household_id: '' }).text}
          </PrivateText>
          {preview.monthlyNeeded != null && preview.status !== 'done' ? (
            <PrivateText style={styles.muted}>{`כדי להגיע בזמן: ${formatMoney(preview.monthlyNeeded)} בחודש, ${preview.monthsLeft} חודשים`}</PrivateText>
          ) : null}
        </Card>
      ) : null}

      <ErrorText>{error}</ErrorText>
      <View style={{ gap: 10 }}>
        <Button title={existing ? 'שמירה' : 'הוספה'} onPress={save} loading={busy} />
        {existing ? <Button title="מחיקה" variant="danger" onPress={remove} disabled={busy} /> : null}
      </View>
    </Screen>
  );
}
