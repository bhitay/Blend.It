import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Platform, View } from 'react-native';
import { PrivateText } from '@/components/PrivateText';
import { Button, Card, Chips, ErrorText, Field, Loading, Screen, SectionTitle, styles } from '@/components/ui';
import { createPolicies, deletePolicy, fetchPolicy, updatePolicy } from '@/lib/api';
import { formatDate, formatMoney, parseAmount } from '@/lib/format';
import { INSURANCE_TYPES, parsePeriod, type InsuranceType, type Policy, type PolicyInput, type PremiumPeriod } from '@/lib/insurance';
import { useHousehold } from '@/lib/session';

const OTHER = '__other__';

type Form = {
  type: InsuranceType;
  insurer: string;
  product: string;
  who: string; // a member's user id, or OTHER
  insuredLabel: string;
  premium: string;
  period: PremiumPeriod;
  coverage: string;
  renewal: string;
  notes: string;
};

const num = (s: string) => (s.trim() ? parseAmount(s) : null);
const str = (n: number | null | undefined) => (n == null ? '' : String(n));

/** Add a policy by hand, or edit / delete one (id). */
export default function PolicyScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { household, members, userId } = useHousehold();
  const [existing, setExisting] = useState<Policy | null>(null);
  const [loaded, setLoaded] = useState(!id);
  const [form, setForm] = useState<Form>({
    type: 'health', insurer: '', product: '', who: userId, insuredLabel: '', premium: '', period: 'monthly', coverage: '', renewal: '', notes: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    fetchPolicy(id)
      .then((p) => {
        if (p) {
          setExisting(p);
          setForm({
            type: p.type,
            insurer: p.insurer,
            product: p.product ?? '',
            who: p.owner_user_id ?? OTHER,
            insuredLabel: p.insured_label ?? '',
            premium: str(p.premium),
            period: p.premium_period,
            coverage: str(p.coverage),
            renewal: p.renewal_date ? formatDate(p.renewal_date) : '',
            notes: p.notes ?? '',
          });
        }
        setLoaded(true);
      })
      .catch((e) => setError((e as Error).message));
  }, [id]);

  if (!loaded) return error ? <ErrorText>{error}</ErrorText> : <Loading />;
  const set = (k: keyof Form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function save() {
    setError(null);
    if (!form.insurer.trim()) return setError('באיזו חברה הביטוח?');
    const premium = num(form.premium);
    const coverage = num(form.coverage);
    if ((form.premium.trim() && (premium == null || premium < 0)) || (form.coverage.trim() && (coverage == null || coverage < 0))) {
      return setError('אחד הסכומים לא תקין');
    }
    const renewal = form.renewal.trim() ? parsePeriod(form.renewal).start : null;
    if (form.renewal.trim() && !renewal) return setError('תאריך החידוש צריך להיות כמו 15/01/2027');
    const other = form.who === OTHER;
    const changes: Partial<PolicyInput> = {
      type: form.type,
      insurer: form.insurer.trim().slice(0, 80),
      product: form.product.trim().slice(0, 120) || null,
      owner_user_id: other ? null : form.who,
      insured_label: other ? form.insuredLabel.trim().slice(0, 60) || null : null,
      premium,
      premium_period: form.period,
      coverage,
      renewal_date: renewal,
      notes: form.notes.trim().slice(0, 500) || null,
    };
    // A new premium typed by hand keeps the old one, for the "premium went up" insight.
    if (existing && premium != null && existing.premium != null && premium !== existing.premium && form.period === existing.premium_period) {
      changes.previous_premium = existing.premium;
      changes.premium_changed_at = new Date().toISOString().slice(0, 10);
    }
    setBusy(true);
    try {
      if (existing) await updatePolicy(existing.id, changes);
      else {
        await createPolicies(household.id, [
          { previous_premium: null, premium_changed_at: null, start_date: null, source: 'manual', ...changes } as PolicyInput,
        ]);
      }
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
        await deletePolicy(existing.id);
        router.back();
      } catch (e) {
        setError((e as Error).message);
        setBusy(false);
      }
    };
    const msg = 'למחוק את הביטוח מהאפליקציה? (זה לא מבטל את הפוליסה בחברת הביטוח)';
    if (Platform.OS === 'web') {
      if (window.confirm(msg)) go();
    } else {
      Alert.alert('מחיקת ביטוח', msg, [
        { text: 'ביטול', style: 'cancel' },
        { text: 'מחיקה', style: 'destructive', onPress: go },
      ]);
    }
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: existing ? 'פרטי הביטוח' : 'ביטוח חדש' }} />

      <SectionTitle>סוג</SectionTitle>
      <Chips options={INSURANCE_TYPES} value={form.type} onChange={(v) => setForm((f) => ({ ...f, type: v }))} />

      <Card>
        <Field label="חברת הביטוח" value={form.insurer} onChangeText={set('insurer')} placeholder="למשל: הראל" />
        <Field label="שם המוצר (לא חובה)" value={form.product} onChangeText={set('product')} placeholder="למשל: ניתוחים בישראל" />
      </Card>

      <SectionTitle>של מי</SectionTitle>
      <Chips
        options={[...members.map((m) => ({ id: m.user_id, label: m.user_id === userId ? 'שלי' : m.display_name })), { id: OTHER, label: 'מישהו אחר' }]}
        value={form.who}
        onChange={(v) => setForm((f) => ({ ...f, who: v }))}
      />
      {form.who === OTHER ? (
        <Card>
          <Field label="שם" value={form.insuredLabel} onChangeText={set('insuredLabel')} placeholder="למשל: נועה (ילדה)" />
        </Card>
      ) : null}

      <SectionTitle>עלות</SectionTitle>
      <Card>
        <Field label="פרמיה (₪)" value={form.premium} onChangeText={set('premium')} keyboardType="numbers-and-punctuation" />
        <Chips
          options={[
            { id: 'monthly', label: 'בחודש' },
            { id: 'yearly', label: 'בשנה' },
          ]}
          value={form.period}
          onChange={(v) => setForm((f) => ({ ...f, period: v }))}
        />
        <Field label="סכום כיסוי (₪, לא חובה)" value={form.coverage} onChangeText={set('coverage')} keyboardType="numbers-and-punctuation" />
      </Card>

      <SectionTitle>חידוש</SectionTitle>
      <Card>
        <Field
          label="תאריך חידוש (לא חובה)"
          value={form.renewal}
          onChangeText={set('renewal')}
          placeholder="15/01/2027"
          keyboardType="numbers-and-punctuation"
          hint="לביטוח דירה, רכב ונסיעות. עם תזכורות במייל, יגיע מייל חודש ושבוע לפני."
        />
        <Field label="הערות" value={form.notes} onChangeText={set('notes')} multiline style={{ height: 80, paddingTop: 10 }} />
      </Card>

      {existing?.previous_premium != null && existing.premium_changed_at ? (
        <PrivateText style={[styles.muted, { fontSize: 13 }]}>{`הפרמיה הקודמת: ${formatMoney(existing.previous_premium, 'ILS', true)} (עד ${formatDate(existing.premium_changed_at)})`}</PrivateText>
      ) : null}

      <ErrorText>{error}</ErrorText>
      <View style={{ gap: 10 }}>
        <Button title={existing ? 'שמירה' : 'הוספה'} onPress={save} loading={busy} />
        {existing ? <Button title="מחיקה" variant="danger" onPress={remove} disabled={busy} /> : null}
      </View>
    </Screen>
  );
}
