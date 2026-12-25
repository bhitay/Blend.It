import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { updateAccount, type Account } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { isAutoPropertyName, propertyMetrics, propertyName, unlinkedMortgages } from '@/lib/property';
import { dismissPropertyPrompt, wasPrompted } from '@/lib/propertyPrompt';
import { PrivateText } from './PrivateText';
import { EquityBar, PropertyMortgages } from './PropertyMortgage';
import { Button, Card, colors, Text, styles } from './ui';

const renameTried = new Set<string>();

/**
 * Overview: a mortgage without a property behind it. Opens the "add property" window
 * by itself once per mortgage (also for mortgages uploaded before this existed), and
 * keeps a banner until a property is linked.
 */
export function UnlinkedMortgageBanner({ accounts, onRenamed }: { accounts: Account[]; onRenamed?: () => void }) {
  const ids = unlinkedMortgages(accounts);
  const first = ids[0];

  // Properties still carrying an older automatic name get the short one ("דירה ברח׳ יואב").
  useEffect(() => {
    // Each account at most once per app run: if the saved name still differs afterwards (or the
    // save fails), trying again on every reload would loop.
    const stale = accounts.filter(
      (a) =>
        a.kind === 'real_estate' && a.details?.usage && isAutoPropertyName(a.name, a.details) && a.name !== propertyName(a.details) && !renameTried.has(a.id),
    );
    if (stale.length === 0) return;
    for (const a of stale) renameTried.add(a.id);
    Promise.all(stale.map((a) => updateAccount(a.id, { name: propertyName(a.details ?? {}) })))
      .then(() => onRenamed?.())
      .catch(() => {});
  }, [accounts, onRenamed]);

  useEffect(() => {
    if (first && !wasPrompted(first)) {
      dismissPropertyPrompt(first);
      router.push({ pathname: '/property', params: { mortgageId: first } });
    }
  }, [first]);

  if (!first) return null;
  const mortgage = accounts.find((a) => a.id === first)!;
  return (
    <Card style={{ borderColor: colors.primarySoft, backgroundColor: colors.primarySoft }}>
      <View style={styles.row}>
        <Ionicons name="home-outline" size={20} color={colors.primary} />
        <Text style={{ flex: 1, fontWeight: '700', color: colors.primary }}>על איזו דירה המשכנתא?</Text>
      </View>
      <Text style={[styles.muted, { fontSize: 13 }]}>
        {mortgage.name} עוד לא מקושרת לנכס. הוסיפו את הדירה כדי שהיא תיכנס לשווי הנקי, ונחשב הון עצמי ותשואה.
      </Text>
      <Button title="הוספת פרטי הדירה" onPress={() => router.push({ pathname: '/property', params: { mortgageId: first } })} />
    </Card>
  );
}

const pct = (n: number | null) => (n == null ? null : `${n}%`);

/** Account page of a property: details and the figures that matter. */
export function PropertyCard({ property, accounts }: { property: Account; accounts: Account[] }) {
  const d = property.details ?? {};
  const mortgages = accounts
    .filter((a) => a.kind === 'mortgage')
    .map((a) => ({ id: a.id, balance: a.balance, monthlyPayment: a.details?.monthly_payment ?? null }));
  const m = propertyMetrics(property, mortgages);
  const investment = d.usage === 'investment';

  const rows: [string, string | null][] = [
    ['שימוש', investment ? 'השקעה' : 'מגורים'],
    ['כתובת', [d.street, d.city].filter(Boolean).join(', ') || null],
    ['קומה · חדרים · מ"ר', [d.floor != null ? `קומה ${d.floor}` : null, d.rooms != null ? `${d.rooms} חד׳` : null, d.size_sqm != null ? `${d.size_sqm} מ"ר` : null].filter(Boolean).join(', ') || null],
    ['הון עצמי', m.equity != null ? formatMoney(m.equity) : null],
    ['אחוז מימון (LTV)', pct(m.ltvPct)],
    ['רכישה', d.purchase_price ? `${formatMoney(d.purchase_price)}${d.purchase_year ? ` (${d.purchase_year})` : ''}` : null],
    ['עליית ערך', m.appreciation != null ? `${formatMoney(m.appreciation)} (${m.appreciationPct}%)` : null],
  ];
  if (investment) {
    rows.push(
      ['שכר דירה', d.monthly_rent != null ? `${formatMoney(d.monthly_rent)} לחודש` : null],
      ['הוצאות', d.monthly_expenses ? `${formatMoney(d.monthly_expenses)} לחודש` : null],
      ['החזר משכנתא', m.mortgagePayment ? `${formatMoney(m.mortgagePayment)} לחודש` : null],
      ['תשואה ברוטו · נטו', m.grossYieldPct != null ? `${m.grossYieldPct}% · ${m.netYieldPct}%` : null],
      ['תזרים חודשי', m.monthlyCashFlow != null ? formatMoney(m.monthlyCashFlow) : null],
    );
  }

  return (
    <>
      <Card style={{ gap: 12 }}>
        <EquityBar value={m.value} mortgage={m.mortgageBalance} />
        <PropertyMortgages property={property} accounts={accounts} />
      </Card>
      <Card style={{ gap: 0, paddingVertical: 4 }}>
        {rows
          .filter(([, v]) => v)
          .map(([label, value], i) => (
            <View key={label} style={[styles.row, { paddingVertical: 10 }, i > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}>
              <Text style={styles.muted}>{label}</Text>
              <PrivateText
                style={{
                  fontWeight: '600',
                  flexShrink: 1,
                  color: label === 'תזרים חודשי' && (m.monthlyCashFlow ?? 0) < 0 ? colors.negative : colors.text,
                }}
              >
                {value}
              </PrivateText>
            </View>
          ))}
      </Card>
      {investment && m.monthlyCashFlow != null && m.monthlyCashFlow < 0 ? (
        <Card style={{ borderColor: colors.warnBorder, backgroundColor: colors.warnBg, gap: 4 }}>
          <Text style={{ fontWeight: '700', color: colors.warning }}>התזרים מהדירה שלילי</Text>
          <PrivateText style={[styles.muted, { fontSize: 14 }]}>
            {`השכירות לא מכסה את ההוצאות וההחזר. כל חודש יוצאים מהכיס ${formatMoney(-m.monthlyCashFlow)}. זה יכול להיות בסדר אם המטרה היא עליית ערך, אבל כדאי לדעת.`}
          </PrivateText>
        </Card>
      ) : null}
      {m.ltvPct != null && m.ltvPct > 75 ? (
        <Card style={{ borderColor: colors.warnBorder, backgroundColor: colors.warnBg, gap: 4 }}>
          <Text style={{ fontWeight: '700', color: colors.warning }}>{`אחוז מימון גבוה: ${m.ltvPct}%`}</Text>
          <Text style={[styles.muted, { fontSize: 14 }]}>
            המשכנתא גבוהה ביחס לשווי הנכס. ירידה במחירים תשחק את ההון העצמי מהר.
          </Text>
        </Card>
      ) : null}
    </>
  );
}
