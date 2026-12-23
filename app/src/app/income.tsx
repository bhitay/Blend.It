// A recurring income: entered once (what, whose, how much, which day), counted every month by
// itself. Opened with an id, it also edits one month: "this month it was different", or the
// numbers from the payslip (net, and gross if you like: only these two are kept).
//
//   /income                     new
//   /income?owner=…&payslip=1   from the "+" sheet: the payslip of that person's salary
//   /income?id=…&month=…        edit, and that month's amount

import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Platform, View } from 'react-native';
import { JOINT } from '@/components/AddSheet';
import { PrivateText } from '@/components/PrivateText';
import { Button, Card, Chips, ErrorText, Field, Loading, Screen, SectionTitle, styles, Text } from '@/components/ui';
import { clearIncomeMonth, createIncome, deleteIncome, fetchIncome, fetchIncomeMonths, fetchIncomes, setIncomeMonth, updateIncome } from '@/lib/api';
import { INCOME_TYPES, incomeTypeLabel, monthOf, monthTitle, type IncomeMonth, type IncomeType, type RecurringIncome } from '@/lib/cashflow';
import { formatMoney, parseAmount, todayISO } from '@/lib/format';
import { useHousehold } from '@/lib/session';

const amountOf = (s: string) => (s.trim() ? parseAmount(s) : null);
const str = (n: number | null | undefined) => (n == null ? '' : String(n));

export default function IncomeScreen() {
  const params = useLocalSearchParams<{ id?: string; month?: string; owner?: string; payslip?: string }>();
  const { household, members, userId } = useHousehold();
  const payslip = params.payslip === '1';
  const month = params.month || monthOf(todayISO());
  const [existing, setExisting] = useState<RecurringIncome | null>(null);
  const [own, setOwn] = useState<IncomeMonth | null>(null);
  const [loaded, setLoaded] = useState(!params.id && !payslip);
  const [type, setType] = useState<IncomeType>('salary');
  const [label, setLabel] = useState('');
  const [who, setWho] = useState(params.owner || userId);
  const [amount, setAmount] = useState('');
  const [day, setDay] = useState('10');
  // This month (edit, or a payslip).
  const [net, setNet] = useState('');
  const [gross, setGross] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      let id = params.id;
      // A payslip from the "+" sheet: that person's salary, if there is one already.
      if (!id && payslip) {
        const mine = (await fetchIncomes(household.id)).filter((i) => i.type === 'salary' && i.owner_user_id === (params.owner === JOINT ? null : params.owner || userId));
        if (mine.length === 1) id = mine[0].id;
      }
      if (id) {
        const [income, months] = await Promise.all([fetchIncome(id), fetchIncomeMonths(household.id, month)]);
        if (income) {
          setExisting(income);
          setType(income.type);
          setLabel(income.label);
          setWho(income.owner_user_id ?? JOINT);
          setAmount(str(income.amount));
          setDay(String(income.day_of_month));
          const m = months.find((x) => x.income_id === income.id && x.month === month) ?? null;
          setOwn(m);
          setNet(str(m?.amount ?? income.amount));
          setGross(str(m?.gross));
        }
      }
      setLoaded(true);
    })().catch((e) => setError((e as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on opening
  }, []);

  if (!loaded) return error ? <ErrorText>{error}</ErrorText> : <Loading />;

  function details(): Omit<RecurringIncome, 'id' | 'household_id'> | string {
    const a = amountOf(amount);
    const d = Number(day);
    if (a == null || a < 0) return 'כמה נכנס בחודש? (סכום נטו)';
    if (!Number.isInteger(d) || d < 1 || d > 31) return 'באיזה יום בחודש? (1 עד 31)';
    return {
      type,
      label: (label.trim() || incomeTypeLabel(type)).slice(0, 60),
      owner_user_id: who === JOINT ? null : who,
      amount: a,
      day_of_month: d,
      start_month: existing?.start_month ?? monthOf(todayISO()),
      end_month: existing?.end_month ?? null,
    };
  }

  async function save() {
    setError(null);
    const d = details();
    if (typeof d === 'string') return setError(d);
    const g = amountOf(gross);
    if (gross.trim() && (g == null || g < 0)) return setError('הברוטו לא תקין');
    setBusy(true);
    try {
      if (existing) await updateIncome(existing.id, d);
      else {
        const id = await createIncome(household.id, d);
        // From a payslip: this month's net and gross too.
        if (payslip) await setIncomeMonth({ income_id: id, month, amount: d.amount, gross: g, source: 'payslip' });
      }
      router.back();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  async function saveMonth() {
    if (!existing) return;
    setError(null);
    const n = amountOf(net);
    const g = amountOf(gross);
    if (n == null || n < 0) return setError('כמה נכנס החודש? (נטו)');
    if (gross.trim() && (g == null || g < 0)) return setError('הברוטו לא תקין');
    setBusy(true);
    try {
      if (n === existing.amount && g == null) await clearIncomeMonth(existing.id, month);
      else await setIncomeMonth({ income_id: existing.id, month, amount: n, gross: g, source: payslip || g != null ? 'payslip' : 'manual' });
      router.back();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  async function backToUsual() {
    if (!existing) return;
    setBusy(true);
    try {
      await clearIncomeMonth(existing.id, month);
      router.back();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  function confirm(message: string, title: string, go: () => void) {
    if (Platform.OS === 'web') {
      if (window.confirm(message)) go();
    } else {
      Alert.alert(title, message, [
        { text: 'ביטול', style: 'cancel' },
        { text: 'אישור', style: 'destructive', onPress: go },
      ]);
    }
  }

  const run = (fn: () => Promise<void>) => async () => {
    setBusy(true);
    try {
      await fn();
      router.back();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const whoOptions = [...members.map((m) => ({ id: m.user_id, label: m.user_id === userId ? 'שלי' : m.display_name })), { id: JOINT, label: 'משותף' }];

  // Edit: this month first (the common case), then the usual details.
  if (existing) {
    return (
      <Screen>
        <Stack.Screen options={{ title: existing.label }} />
        <SectionTitle>{payslip ? `התלוש של ${monthTitle(month)}` : monthTitle(month)}</SectionTitle>
        <Card>
          <PrivateText style={styles.muted}>{`בדרך כלל: ${formatMoney(existing.amount)}${own ? '. החודש נרשם סכום אחר.' : ''}`}</PrivateText>
          <Field label="נכנס החודש (נטו, ₪)" value={net} onChangeText={setNet} keyboardType="numbers-and-punctuation" />
          <Field
            label="ברוטו מהתלוש (₪, לא חובה)"
            value={gross}
            onChangeText={setGross}
            keyboardType="numbers-and-punctuation"
            hint="מהתלוש נשמרים רק ברוטו ונטו. שום פרט אחר מהתלוש לא נשמר."
          />
          <Button title="שמירת החודש" onPress={saveMonth} loading={busy} />
          {own ? <Button title="חזרה לסכום הרגיל" variant="secondary" onPress={backToUsual} disabled={busy} /> : null}
        </Card>

        <SectionTitle>כל חודש</SectionTitle>
        <Card>
          <Chips options={INCOME_TYPES} value={type} onChange={setType} />
          <Field label="שם" value={label} onChangeText={setLabel} />
          <Text style={styles.label}>של מי</Text>
          <Chips options={whoOptions} value={who} onChange={setWho} />
          <Field label="סכום רגיל בחודש (נטו, ₪)" value={amount} onChangeText={setAmount} keyboardType="numbers-and-punctuation" />
          <Field label="יום בחודש שהכסף נכנס" value={day} onChangeText={setDay} keyboardType="number-pad" />
          <Button title="שמירה" variant="secondary" onPress={save} disabled={busy} />
        </Card>

        <ErrorText>{error}</ErrorText>
        <View style={{ gap: 10 }}>
          <Button
            title="הפסקה מהחודש הבא"
            variant="secondary"
            disabled={busy}
            onPress={() => confirm(`ההכנסה תיספר עד ${monthTitle(month)}, ולא אחריו.`, 'הפסקת הכנסה', run(() => updateIncome(existing.id, { end_month: month })))}
          />
          <Button
            title="מחיקה"
            variant="danger"
            disabled={busy}
            onPress={() => confirm('למחוק את ההכנסה מכל החודשים?', 'מחיקת הכנסה', run(() => deleteIncome(existing.id)))}
          />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: payslip ? 'תלוש שכר' : 'הכנסה קבועה' }} />
      <Card style={{ gap: 6 }}>
        <Text style={{ fontWeight: '700' }}>{payslip ? 'מזינים את התלוש פעם אחת' : 'מזינים פעם אחת, והיא נרשמת כל חודש לבד'}</Text>
        <Text style={styles.muted}>
          {payslip
            ? 'המשכורת תיספר כל חודש לפי הנטו. כשסכום משתנה, לוחצים עליה בתזרים ומעדכנים רק את החודש. מהתלוש נשמרים רק ברוטו ונטו.'
            : 'כשבחודש מסוים נכנס סכום אחר, לוחצים על ההכנסה בתזרים ומעדכנים רק את החודש הזה.'}
        </Text>
      </Card>

      {payslip ? null : (
        <>
          <SectionTitle>מה</SectionTitle>
          <Chips options={INCOME_TYPES} value={type} onChange={setType} />
        </>
      )}
      <Card>
        <Field label="שם" value={label} onChangeText={setLabel} placeholder={payslip ? 'משכורת' : incomeTypeLabel(type)} />
        <Text style={styles.label}>של מי</Text>
        <Chips options={whoOptions} value={who} onChange={setWho} />
      </Card>

      <SectionTitle>כמה ומתי</SectionTitle>
      <Card>
        <Field label={payslip ? 'נטו מהתלוש (₪)' : 'סכום בחודש (נטו, ₪)'} value={amount} onChangeText={setAmount} keyboardType="numbers-and-punctuation" />
        {payslip ? <Field label="ברוטו מהתלוש (₪, לא חובה)" value={gross} onChangeText={setGross} keyboardType="numbers-and-punctuation" /> : null}
        <Field label="יום בחודש שהכסף נכנס" value={day} onChangeText={setDay} keyboardType="number-pad" hint={`נספרת החל מ${monthTitle(monthOf(todayISO()))}.`} />
      </Card>

      <ErrorText>{error}</ErrorText>
      <Button title="הוספה" onPress={save} loading={busy} />
    </Screen>
  );
}
