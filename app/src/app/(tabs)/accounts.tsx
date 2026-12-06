// "Our portfolio": a heading for every kind of financial product, even ones the family
// doesn't have yet, each with its own "+" to upload a report or add it by hand.

import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DueDot, dueLine, DueReportsCard, DUE_COLORS } from '@/components/DueReports';
import { OwnerBadge, OwnerStripe } from '@/components/Owner';
import { PrivateText } from '@/components/PrivateText';
import { colors, ErrorText, Loading, Text, styles } from '@/components/ui';
import { institutionLabel, KINDS, type AccountKind } from '@/lib/accountKinds';
import { setHiddenKinds, type Account } from '@/lib/api';
import { buildCatalog, type CatalogKind } from '@/lib/catalog';
import { useDueReports } from '@/lib/dueReports';
import { formatDate, formatMoney } from '@/lib/format';
import { colorOf } from '@/lib/memberColors';
import { propertyOfMortgage, unlinkedMortgages } from '@/lib/property';
import { useHousehold } from '@/lib/session';
import { useAccounts } from '@/lib/useAccounts';

export default function Accounts() {
  const { household, members, refreshHousehold } = useHousehold();
  const { accounts, error, refreshing, refresh } = useAccounts();
  const [hiddenKinds, setHidden] = useState<AccountKind[]>(household.hidden_kinds ?? []);
  const [adding, setAdding] = useState<AccountKind | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  useEffect(() => setHidden(household.hidden_kinds ?? []), [household.hidden_kinds]);

  if (!accounts) return error ? <ErrorText>{error}</ErrorText> : <Loading />;

  // A mortgage linked to a property is shown inside that property, like on the home screen.
  const nested = new Set(accounts.filter((a) => a.kind === 'mortgage' && propertyOfMortgage(accounts, a.id)).map((a) => a.id));
  const { groups, hidden } = buildCatalog(accounts, members, hiddenKinds, nested);
  const unlinked = unlinkedMortgages(accounts);

  async function changeHidden(next: AccountKind[]) {
    const before = hiddenKinds;
    setHidden(next); // feels instant; rolled back if saving fails
    setSaveError(null);
    try {
      await setHiddenKinds(household.id, next);
      await refreshHousehold();
    } catch (e) {
      setHidden(before);
      setSaveError((e as Error).message);
    }
  }

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 10 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      >
        <ErrorText>{saveError}</ErrorText>
        <DueReportsCard accounts={accounts} />
        {groups.map((g) => (
          <View key={g.id} style={{ gap: 10 }}>
            <Text style={[styles.sectionTitle, { marginTop: 14, marginBottom: 0 }]}>{g.label}</Text>
            {g.kinds.map((k) => (
              <KindCard
                key={k.kind}
                item={k}
                allAccounts={accounts}
                unlinked={unlinked}
                memberColor={(id) => colorOf(members, id)}
                onAdd={() => (KINDS[k.kind].report || k.kind === 'real_estate' ? setAdding(k.kind) : addManually(k.kind))}
                onHide={() => changeHidden([...hiddenKinds, k.kind])}
              />
            ))}
          </View>
        ))}

        {hidden.length > 0 ? (
          <View style={{ gap: 8, marginTop: 18 }}>
            <Text style={[styles.muted, { fontSize: 13 }]}>הסתרתם כלא רלוונטי. לחיצה מחזירה:</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {hidden.map((k) => (
                <Pressable
                  key={k}
                  accessibilityRole="button"
                  accessibilityLabel={`החזרת ${KINDS[k].heading}`}
                  onPress={() => changeHidden(hiddenKinds.filter((x) => x !== k))}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    paddingHorizontal: 12,
                    paddingVertical: 6,
                    borderRadius: 999,
                    borderWidth: 1,
                    borderColor: colors.border,
                    backgroundColor: pressed ? colors.primarySoft : colors.card,
                  })}
                >
                  <Ionicons name="eye-outline" size={15} color={colors.muted} />
                  <Text style={[styles.muted, { fontSize: 13 }]}>{KINDS[k].heading}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        <Pressable
          accessibilityRole="button"
          onPress={() => addManually('other')}
          style={[styles.row, { justifyContent: 'center', gap: 6, marginTop: 18, paddingVertical: 8 }]}
        >
          <Ionicons name="add" size={18} color={colors.muted} />
          <Text style={[styles.muted, { fontSize: 14 }]}>משהו אחר שלא מופיע ברשימה</Text>
        </Pressable>
      </ScrollView>

      <AddSheet kind={adding} onClose={() => setAdding(null)} />
    </SafeAreaView>
  );
}

function addManually(kind: AccountKind) {
  if (kind === 'real_estate') router.push('/property');
  else router.push({ pathname: '/account/new', params: { kind } });
}

/** One product heading: its accounts, or an empty state with where to get the report. */
function KindCard({
  item,
  allAccounts,
  unlinked,
  memberColor,
  onAdd,
  onHide,
}: {
  item: CatalogKind<Account>;
  allAccounts: Account[];
  unlinked: string[];
  memberColor: (userId: string) => string;
  onAdd: () => void;
  onHide: () => void;
}) {
  const info = KINDS[item.kind];
  const empty = item.accounts.length === 0;
  const total = item.accounts.reduce((s, a) => s + a.signed_balance, 0);
  return (
    <View
      style={{
        borderRadius: 14,
        borderWidth: 1,
        borderColor: empty ? '#D0D5DD' : colors.border,
        borderStyle: empty ? 'dashed' : 'solid',
        backgroundColor: empty ? 'transparent' : colors.card,
        overflow: 'hidden',
      }}
    >
      <View style={[styles.row, { paddingHorizontal: 14, paddingVertical: 12 }]}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontWeight: '700', fontSize: 16, color: empty ? colors.muted : colors.text }}>{info.heading}</Text>
          {!empty && item.accounts.length > 1 ? (
            <PrivateText style={[styles.muted, { fontSize: 12 }]}>{`${item.accounts.length} · סה״כ ${formatMoney(total)}`}</PrivateText>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`הוספה ל${info.heading}`}
          onPress={onAdd}
          hitSlop={8}
          style={({ pressed }) => ({
            width: 34,
            height: 34,
            borderRadius: 17,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: pressed ? colors.primary : colors.primarySoft,
          })}
        >
          {({ pressed }) => <Ionicons name="add" size={22} color={pressed ? '#fff' : colors.primary} />}
        </Pressable>
      </View>

      {empty ? (
        <View style={{ paddingHorizontal: 14, paddingBottom: 12, gap: 6 }}>
          <Text style={[styles.muted, { fontSize: 13 }]}>{info.hint}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${info.heading}: לא רלוונטי לנו`}
            onPress={onHide}
            hitSlop={6}
            style={{ alignSelf: 'flex-start' }}
          >
            <Text style={{ fontSize: 13, color: colors.muted, textDecorationLine: 'underline' }}>לא רלוונטי לנו</Text>
          </Pressable>
        </View>
      ) : (
        item.accounts.map((a) => (
          <View key={a.id}>
            <AccountRow a={a} accounts={allAccounts} unlinked={unlinked.includes(a.id)} />
            {a.kind === 'real_estate'
              ? allAccounts
                  .filter((m) => m.kind === 'mortgage' && (a.details?.mortgage_account_ids ?? []).includes(m.id))
                  .map((m) => <NestedMortgageRow key={m.id} m={m} />)
              : null}
          </View>
        ))
      )}

      {item.missing.map((m) => (
        <Pressable
          key={m.user_id}
          accessibilityRole="button"
          onPress={onAdd}
          style={({ pressed }) => [
            styles.row,
            {
              gap: 8,
              paddingHorizontal: 14,
              paddingVertical: 10,
              borderTopWidth: 1,
              borderTopColor: colors.border,
              backgroundColor: pressed ? colors.primarySoft : 'transparent',
            },
          ]}
        >
          <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: memberColor(m.user_id) }} />
          <Text style={[styles.muted, { flex: 1, fontSize: 13 }]}>{`ל${m.display_name} עוד אין ${info.label}`}</Text>
          <Text style={{ color: colors.primary, fontWeight: '600', fontSize: 13 }}>הוספה</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** A mortgage shown inside its property: indented, with a line joining it to the property. */
function NestedMortgageRow({ m }: { m: Account }) {
  const due = useDueReports().byAccount(m.id);
  const flagged = due && due.status !== 'ok' ? due : null;
  const monthly = m.details?.monthly_payment;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`המשכנתא על הדירה: ${m.name}`}
      onPress={() => router.push({ pathname: '/account/[id]', params: { id: m.id } })}
      style={({ pressed }) => [
        styles.row,
        { gap: 10, paddingVertical: 10, paddingEnd: 14, paddingStart: 30, backgroundColor: pressed ? '#FBEAE8' : '#FDF5F4' },
      ]}
    >
      {/* RN-web doesn't flip logical insets, so use `right` there (the start edge in RTL). */}
      <View style={{ position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: '#F4D3CF', ...(Platform.OS === 'web' ? { right: 22 } : { start: 22 }) }} />
      <Ionicons name="business-outline" size={16} color={colors.negative} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {flagged ? <DueDot status={flagged.status} /> : null}
          <Text style={{ fontWeight: '600', fontSize: 14, flexShrink: 1 }}>{m.name}</Text>
        </View>
        {flagged ? (
          <Text style={{ fontSize: 12, fontWeight: '600', color: flagged.status === 'due' ? DUE_COLORS.due.dot : '#B54708' }}>{dueLine(flagged)}</Text>
        ) : monthly != null ? (
          <PrivateText style={[styles.muted, { fontSize: 12 }]}>{`החזר ${formatMoney(monthly)} לחודש`}</PrivateText>
        ) : null}
      </View>
      <PrivateText style={{ fontWeight: '700', color: colors.negative, fontSize: 14 }}>
        {m.balance == null ? '—' : formatMoney(-Math.abs(m.balance))}
      </PrivateText>
    </Pressable>
  );
}

function AccountRow({ a, accounts, unlinked }: { a: Account; accounts: Account[]; unlinked: boolean }) {
  const property = a.kind === 'mortgage' ? propertyOfMortgage(accounts, a.id) : null;
  const due = useDueReports().byAccount(a.id);
  const flagged = due && due.status !== 'ok' ? due : null;
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/account/[id]', params: { id: a.id } })}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: pressed ? colors.primarySoft : colors.card,
          padding: 14,
          paddingStart: 18,
          borderTopWidth: 1,
          borderColor: colors.border,
        },
      ]}
    >
      <OwnerStripe ownerUserId={a.owner_user_id} />
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {flagged ? <DueDot status={flagged.status} /> : null}
          <Text style={{ fontWeight: '600', flexShrink: 1 }}>{a.name}</Text>
          {unlinked ? <Ionicons name="warning" size={16} color={colors.warning} accessibilityLabel="לא הוזנו פרטי הדירה" /> : null}
        </View>
        {property || a.institution ? (
          <Text style={styles.muted}>{[property ? `על ${property.name}` : null, institutionLabel(a.institution)].filter(Boolean).join(' · ')}</Text>
        ) : null}
        {flagged ? (
          <Text style={{ fontSize: 12, fontWeight: '600', color: flagged.status === 'due' ? DUE_COLORS.due.dot : '#B54708' }}>{dueLine(flagged)}</Text>
        ) : null}
        <OwnerBadge ownerUserId={a.owner_user_id} />
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <PrivateText style={{ fontWeight: '700', color: a.signed_balance < 0 ? colors.negative : colors.text }}>
          {a.balance == null ? '—' : formatMoney(a.signed_balance, a.currency)}
        </PrivateText>
        <Text style={[styles.muted, { fontSize: 12 }]}>{formatDate(a.balance_as_of)}</Text>
      </View>
    </Pressable>
  );
}

/** "+" on a heading: upload a report for exactly this product, or add it by hand. */
function AddSheet({ kind, onClose }: { kind: AccountKind | null; onClose: () => void }) {
  const info = kind ? KINDS[kind] : null;
  const go = (fn: () => void) => {
    onClose();
    fn();
  };
  return (
    <Modal visible={kind != null} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel="סגירה" onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(16,24,40,0.45)', justifyContent: 'flex-end' }}>
        <Pressable
          onPress={() => undefined}
          style={{ backgroundColor: colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 36, gap: 12 }}
        >
          <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border }} />
          <Text style={{ fontSize: 18, fontWeight: '700' }}>{info ? `הוספה ל${info.heading}` : ''}</Text>
          {kind && info?.report ? (
            <SheetOption
              icon="cloud-upload-outline"
              title="העלאת דוח"
              subtitle={info.hint}
              onPress={() => go(() => router.push({ pathname: '/import', params: { kind } }))}
            />
          ) : null}
          {kind ? (
            <SheetOption
              icon="create-outline"
              title={kind === 'real_estate' ? 'הוספת דירה' : 'הוספה ידנית'}
              subtitle={kind === 'real_estate' ? 'שווי, כתובת ושכירות' : 'שם, גוף מנהל ויתרה'}
              onPress={() => go(() => addManually(kind))}
            />
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function SheetOption({
  icon,
  title,
  subtitle,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { gap: 12, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.primarySoft : colors.card },
      ]}
    >
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={22} color={colors.primary} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontWeight: '700' }}>{title}</Text>
        <Text style={[styles.muted, { fontSize: 13 }]}>{subtitle}</Text>
      </View>
      <Ionicons name="chevron-back" size={18} color={colors.muted} />
    </Pressable>
  );
}
