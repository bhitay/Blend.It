// A property and the mortgage(s) on it, shown together: the mortgage lives inside
// its property, with a clear way into the mortgage's own details.

import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import type { Account } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import { figuresLine } from './ReportFigures';
import { useState } from 'react';
import { pickFile, setPendingUpload } from '@/lib/pendingImport';
import { propertyMetrics, unlinkedMortgages } from '@/lib/property';
import { OwnerBadge, OwnerStripe } from './Owner';
import { PrivateText } from './PrivateText';
import { Button, Card, colors, ErrorText, Text, styles } from './ui';

/** How much of the property is yours (equity) and how much is the bank's (mortgage). */
export function EquityBar({ value, mortgage }: { value: number | null; mortgage: number }) {
  if (!value || value <= 0) return null;
  const debt = Math.min(mortgage, value);
  const mine = value - debt;
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden', backgroundColor: colors.border }}>
        <View style={{ flex: mine, backgroundColor: colors.primary }} />
        <View style={{ flex: debt, backgroundColor: colors.bank }} />
      </View>
      <View style={styles.row}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary }} />
          <PrivateText style={[styles.muted, { fontSize: 13 }]}>{`שלכם ${formatMoney(mine)}`}</PrivateText>
        </View>
        {debt > 0 ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.bank }} />
            <PrivateText style={[styles.muted, { fontSize: 13 }]}>{`משכנתא ${formatMoney(debt)}`}</PrivateText>
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** One mortgage inside its property. Tapping opens the mortgage's own page. */
export function MortgageRow({ mortgage }: { mortgage: Account }) {
  const d = mortgage.details ?? {};
  const tracks = d.tracks?.length ?? 0;
  const facts = [
    d.monthly_payment != null ? `החזר ${formatMoney(d.monthly_payment)} לחודש` : null,
    tracks ? (tracks === 1 ? 'מסלול אחד' : `${tracks} מסלולים`) : null,
    d.end_date ? `עד ${formatDate(d.end_date)}` : null,
  ].filter(Boolean);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`פרטי המשכנתא: ${mortgage.name}`}
      onPress={() => router.push({ pathname: '/account/[id]', params: { id: mortgage.id } })}
      style={({ pressed }) => ({
        borderRadius: 12,
        borderWidth: 1,
        borderColor: colors.mortgageLine,
        backgroundColor: pressed ? colors.mortgagePressed : colors.mortgageBg,
        padding: 12,
        gap: 6,
      })}
    >
      <View style={styles.row}>
        <Ionicons name="business-outline" size={18} color={colors.negative} />
        <Text style={{ flex: 1, fontWeight: '600' }} numberOfLines={1}>
          {mortgage.name}
        </Text>
        <PrivateText style={{ fontWeight: '700', color: colors.negative }}>
          {mortgage.balance == null ? '—' : formatMoney(-Math.abs(mortgage.balance))}
        </PrivateText>
      </View>
      {facts.length ? <PrivateText style={[styles.muted, { fontSize: 13 }]}>{facts.join(', ')}</PrivateText> : null}
      <View style={[styles.row, { justifyContent: 'flex-end', gap: 4 }]}>
        <Text style={{ color: colors.primary, fontWeight: '600', fontSize: 14 }}>פרטי המשכנתא</Text>
        <Ionicons name="chevron-back" size={16} color={colors.primary} />
      </View>
    </Pressable>
  );
}

/** The mortgages on a property, as a section of the property's card or page. */
export function PropertyMortgages({ property, accounts }: { property: Account; accounts: Account[] }) {
  const ids = property.details?.mortgage_account_ids ?? [];
  const linked = accounts.filter((a) => ids.includes(a.id));
  if (linked.length === 0) return <AddMortgage property={property} accounts={accounts} />;
  return (
    <View style={{ gap: 8 }}>
      <Text style={[styles.sectionTitle, { marginTop: 0 }]}>{linked.length === 1 ? 'משכנתא על הדירה' : 'משכנתאות על הדירה'}</Text>
      {linked.map((m) => (
        <MortgageRow key={m.id} mortgage={m} />
      ))}
    </View>
  );
}

/** A property without a mortgage: upload its report, or link one already uploaded (and free). */
function AddMortgage({ property, accounts }: { property: Account; accounts: Account[] }) {
  const [error, setError] = useState<string | null>(null);
  const free = unlinkedMortgages(accounts);

  async function upload() {
    setError(null);
    try {
      const file = await pickFile(); // straight from the tap: browsers allow the chooser only then
      if (!file) return;
      setPendingUpload(file);
      router.push({
        pathname: '/upload',
        params: { kind: 'mortgage', propertyId: property.id, owner: property.owner_user_id ?? '__joint__' },
      });
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <View style={{ gap: 8 }}>
      <Text style={{ fontWeight: '700' }}>יש משכנתא על הדירה?</Text>
      <Text style={[styles.muted, { fontSize: 13 }]}>מעלים את דוח המשכנתא מהבנק, והיא תקושר לדירה הזאת.</Text>
      <Button title="העלאת דוח משכנתא" onPress={upload} />
      {free.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/property', params: { id: property.id } })}
          style={[styles.row, { justifyContent: 'center', gap: 6, paddingVertical: 4 }]}
        >
          <Text style={{ color: colors.primary, fontWeight: '600', fontSize: 14 }}>או קישור משכנתא שכבר הועלתה</Text>
        </Pressable>
      ) : null}
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

/** "Real estate and mortgages" screen: each property with its mortgage inside; unlinked mortgages apart. */
export function PropertyGroupList({ accounts }: { accounts: Account[] }) {
  const properties = accounts.filter((a) => a.kind === 'real_estate');
  const loose = unlinkedMortgages(accounts).map((id) => accounts.find((a) => a.id === id)!);
  const mortgages = accounts
    .filter((a) => a.kind === 'mortgage')
    .map((a) => ({ id: a.id, balance: a.balance, monthlyPayment: a.details?.monthly_payment ?? null }));

  return (
    <>
      {properties.map((p) => {
        const m = propertyMetrics(p, mortgages);
        const line = figuresLine(p.details);
        return (
          <Card key={p.id} style={{ gap: 12, overflow: 'hidden', paddingStart: 20 }}>
            <OwnerStripe ownerUserId={p.owner_user_id} width={6} />
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/account/[id]', params: { id: p.id } })}
              style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]}
            >
              <Ionicons name="home" size={22} color={colors.primary} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontWeight: '700', fontSize: 17 }}>{p.name}</Text>
                {line ? <PrivateText style={[styles.muted, { fontSize: 13 }]}>{line}</PrivateText> : null}
                <OwnerBadge ownerUserId={p.owner_user_id} />
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={[styles.muted, { fontSize: 12 }]}>שווי</Text>
                <PrivateText style={{ fontWeight: '800', fontSize: 17 }}>{m.value == null ? '—' : formatMoney(m.value)}</PrivateText>
              </View>
              <Ionicons name="chevron-back" size={18} color={colors.muted} />
            </Pressable>
            <EquityBar value={m.value} mortgage={m.mortgageBalance} />
            <PropertyMortgages property={p} accounts={accounts} />
          </Card>
        );
      })}

      {loose.map((mg) => (
        <Card key={mg.id} style={{ gap: 10, borderColor: colors.warnBorder }}>
          <View style={[styles.row, { justifyContent: 'flex-start', gap: 6 }]}>
            <Ionicons name="warning" size={18} color={colors.warning} />
            <Text style={{ color: colors.warning, fontWeight: '700' }}>משכנתא שלא מקושרת לדירה</Text>
          </View>
          <MortgageRow mortgage={mg} />
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/property', params: { mortgageId: mg.id } })}
            style={[styles.row, { justifyContent: 'flex-start', gap: 6 }]}
          >
            <Ionicons name="home-outline" size={18} color={colors.primary} />
            <Text style={{ color: colors.primary, fontWeight: '600' }}>הוספת פרטי הדירה</Text>
          </Pressable>
        </Card>
      ))}
    </>
  );
}
