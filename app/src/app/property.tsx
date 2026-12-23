import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { PrivateText } from '@/components/PrivateText';
import { Button, Card, Chips, colors, ErrorText, Field, Loading, Screen, SectionTitle, Text, styles } from '@/components/ui';
import { createAccount, fetchAccount, fetchAccounts, setBalance, updateAccount, type Account, type PropertyDetails } from '@/lib/api';
import { formatMoney, parseAmount } from '@/lib/format';
import { dismissPropertyPrompt } from '@/lib/propertyPrompt';
import { isAutoPropertyName, propertyName, propertyOfMortgage } from '@/lib/property';
import { useHousehold } from '@/lib/session';

const JOINT = '__joint__';

type Form = {
  usage: 'residence' | 'investment';
  street: string;
  city: string;
  floor: string;
  rooms: string;
  size: string;
  value: string;
  purchasePrice: string;
  purchaseYear: string;
  rent: string;
  expenses: string;
};

const num = (s: string) => (s.trim() ? parseAmount(s) : null);
const str = (n: number | null | undefined) => (n == null ? '' : String(n));

/**
 * Add or edit a property (apartment). Opened by itself after a mortgage report is
 * uploaded (mortgageId), from a mortgage without a property, or to edit (id).
 */
export default function PropertyScreen() {
  const { id, mortgageId } = useLocalSearchParams<{ id?: string; mortgageId?: string }>();
  const { household, members, userId } = useHousehold();
  const [existing, setExisting] = useState<Account | null>(null);
  const [mortgages, setMortgages] = useState<Account[] | null>(null);
  const [linked, setLinked] = useState<string[]>(mortgageId ? [mortgageId] : []);
  const [owner, setOwner] = useState<string>(JOINT);
  const [form, setForm] = useState<Form>({
    usage: 'residence', street: '', city: '', floor: '', rooms: '', size: '', value: '', purchasePrice: '', purchaseYear: '', rent: '', expenses: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const all = await fetchAccounts(household.id);
      // A mortgage belongs to one property: only those free, or already on this one.
      setMortgages(
        all.filter((a) => a.kind === 'mortgage' && !a.archived && (!propertyOfMortgage(all, a.id) || propertyOfMortgage(all, a.id)?.id === id)),
      );
      if (id) {
        const a = await fetchAccount(id);
        if (!a) return;
        const d = a.details ?? {};
        setExisting(a);
        setOwner(a.owner_user_id ?? JOINT);
        setLinked(d.mortgage_account_ids ?? []);
        setForm({
          usage: d.usage === 'investment' ? 'investment' : 'residence',
          street: d.street ?? '',
          city: d.city ?? '',
          floor: str(d.floor),
          rooms: str(d.rooms),
          size: str(d.size_sqm),
          value: str(a.balance),
          purchasePrice: str(d.purchase_price),
          purchaseYear: str(d.purchase_year),
          rent: str(d.monthly_rent),
          expenses: str(d.monthly_expenses),
        });
      } else if (mortgageId) {
        const m = all.find((a) => a.id === mortgageId);
        if (m) setOwner(m.owner_user_id ?? JOINT);
      }
    })().catch((e) => setError((e as Error).message));
  }, [id, mortgageId, household.id]);

  if (!mortgages) return error ? <ErrorText>{error}</ErrorText> : <Loading />;

  const set = (k: keyof Form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const investment = form.usage === 'investment';

  async function save() {
    setError(null);
    const value = num(form.value);
    if (value == null || value <= 0) return setError('צריך את שווי הנכס (הערכה מספיקה)');
    const numbers = { floor: num(form.floor), rooms: num(form.rooms), size: num(form.size), purchasePrice: num(form.purchasePrice), purchaseYear: num(form.purchaseYear), rent: num(form.rent), expenses: num(form.expenses) };
    for (const [k, v] of Object.entries(numbers)) {
      const raw = (form as Record<string, string>)[k === 'size' ? 'size' : k];
      if (raw?.trim() && v == null) return setError('אחד המספרים לא תקין');
    }
    if (investment && numbers.rent == null) return setError('בדירה להשקעה, הזינו את שכר הדירה החודשי');
    const details: PropertyDetails = {
      usage: form.usage,
      street: form.street.trim() || null,
      city: form.city.trim() || null,
      floor: numbers.floor,
      rooms: numbers.rooms,
      size_sqm: numbers.size,
      purchase_price: numbers.purchasePrice,
      purchase_year: numbers.purchaseYear,
      monthly_rent: investment ? numbers.rent : null,
      monthly_expenses: investment ? numbers.expenses : null,
      mortgage_account_ids: linked.filter((m) => mortgages!.some((x) => x.id === m)),
    };
    const name = propertyName(details);
    setBusy(true);
    try {
      let propertyId = existing?.id;
      if (!propertyId) {
        propertyId = await createAccount({
          householdId: household.id,
          kind: 'real_estate',
          name,
          institution: null,
          ownerUserId: owner === JOINT ? null : owner,
          balance: value,
        });
      } else if (value !== existing?.balance) {
        await setBalance(propertyId, value, false);
      }
      await updateAccount(propertyId, {
        name: existing && !isAutoPropertyName(existing.name, existing.details ?? {}) ? existing.name : name,
        owner_user_id: owner === JOINT ? null : owner,
        details: { ...(existing?.details ?? {}), ...details },
      });
      for (const m of linked) dismissPropertyPrompt(m);
      router.replace({ pathname: '/account/[id]', params: { id: propertyId } });
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  function later() {
    if (mortgageId) dismissPropertyPrompt(mortgageId);
    router.back();
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: existing ? 'פרטי הנכס' : 'הוספת דירה' }} />
      {mortgageId && !existing ? (
        <Card style={{ backgroundColor: colors.primarySoft, borderColor: colors.primarySoft }}>
          <Text style={{ fontWeight: '600' }}>העלית דוח משכנתא. על איזו דירה היא?</Text>
          <Text style={[styles.muted, { fontSize: 13 }]}>
            ככה הדירה תיכנס לשווי הנקי כנכס, והמשכנתא תקוזז ממנה. נוכל לחשב הון עצמי, אחוז מימון ותשואה.
          </Text>
        </Card>
      ) : null}

      <SectionTitle>שימוש</SectionTitle>
      <Chips
        options={[
          { id: 'residence', label: 'מגורים' },
          { id: 'investment', label: 'השקעה' },
        ]}
        value={form.usage}
        onChange={(v) => setForm((f) => ({ ...f, usage: v }))}
      />

      <Card>
        <Field label="שווי הנכס היום (₪)" value={form.value} onChangeText={set('value')} keyboardType="numbers-and-punctuation" hint="הערכה מספיקה. אפשר לעדכן בכל זמן." />
        {investment ? (
          <>
            <Field label="שכר דירה חודשי (₪)" value={form.rent} onChangeText={set('rent')} keyboardType="numbers-and-punctuation" />
            <Field
              label="הוצאות חודשיות (₪)"
              value={form.expenses}
              onChangeText={set('expenses')}
              keyboardType="numbers-and-punctuation"
              hint="ועד בית, ארנונה (אם עליכם), ביטוח, תחזוקה. בלי המשכנתא."
            />
          </>
        ) : null}
      </Card>

      <SectionTitle>כתובת</SectionTitle>
      <Card>
        <Field label="רחוב ומספר" value={form.street} onChangeText={set('street')} placeholder="למשל: הרצל 12" />
        <Field label="עיר" value={form.city} onChangeText={set('city')} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Field label="קומה" value={form.floor} onChangeText={set('floor')} keyboardType="number-pad" />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="חדרים" value={form.rooms} onChangeText={set('rooms')} keyboardType="numbers-and-punctuation" />
          </View>
          <View style={{ flex: 1 }}>
            <Field label='מ"ר' value={form.size} onChangeText={set('size')} keyboardType="number-pad" />
          </View>
        </View>
      </Card>

      <SectionTitle>רכישה (לא חובה)</SectionTitle>
      <Card>
        <Field label="מחיר רכישה (₪)" value={form.purchasePrice} onChangeText={set('purchasePrice')} keyboardType="numbers-and-punctuation" hint="כדי לראות כמה הנכס עלה בערכו." />
        <Field label="שנת רכישה" value={form.purchaseYear} onChangeText={set('purchaseYear')} keyboardType="number-pad" />
      </Card>

      <SectionTitle>של מי</SectionTitle>
      <Chips
        options={[{ id: JOINT, label: 'משותף' }, ...members.map((m) => ({ id: m.user_id, label: m.user_id === userId ? `${m.display_name} (את/ה)` : m.display_name }))]}
        value={owner}
        onChange={setOwner}
      />

      <SectionTitle>משכנתא על הנכס</SectionTitle>
      {mortgages.length > 0 ? (
        <>
          <Text style={[styles.muted, { fontSize: 13 }]}>משכנתא שכבר הועלתה ועוד לא שייכת לדירה אחרת:</Text>
          <View style={styles.chips}>
            {mortgages.map((m) => {
              const on = linked.includes(m.id);
              return (
                <Pressable
                  key={m.id}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  onPress={() => setLinked(on ? [] : [m.id])}
                  style={[styles.chip, on && styles.chipActive]}
                >
                  <PrivateText style={[styles.chipText, on && { color: colors.onPrimary }]}>
                    {`${m.name}${m.balance != null ? ` · ${formatMoney(m.balance)}` : ''}`}
                  </PrivateText>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}
      {linked.length === 0 ? (
        <Text style={[styles.muted, { fontSize: 13 }]}>יש משכנתא חדשה? אחרי השמירה אפשר להעלות את דוח המשכנתא מדף הדירה.</Text>
      ) : null}

      <ErrorText>{error}</ErrorText>
      <Button title="שמירה" onPress={save} loading={busy} />
      {mortgageId && !existing ? <Button title="לא עכשיו" variant="secondary" onPress={later} /> : null}
    </Screen>
  );
}
