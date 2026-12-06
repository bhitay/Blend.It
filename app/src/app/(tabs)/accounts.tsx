// "Our portfolio": one card per group (עו"ש, פנסיה, השתלמות…) with a clear heading and
// total. Inside: each product's accounts (each row opens the account), and at the bottom
// the products the family doesn't have yet, as "+" chips.

import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DueDot, dueLine, DueReportsCard, DUE_COLORS } from '@/components/DueReports';
import { OwnerBadge, OwnerStripe } from '@/components/Owner';
import { PrivateText } from '@/components/PrivateText';
import { colors, ErrorText, isDark, Loading, Text, styles } from '@/components/ui';
import { institutionLabel, KINDS, type AccountGroup, type AccountKind } from '@/lib/accountKinds';
import { setHiddenKinds, type Account, type Member } from '@/lib/api';
import { buildCatalog, type CatalogGroup, type CatalogKind } from '@/lib/catalog';
import { useDueReports } from '@/lib/dueReports';
import { formatMoney, formatShortDate } from '@/lib/format';
import { colorOf, tint } from '@/lib/memberColors';
import { propertyOfMortgage, unlinkedMortgages } from '@/lib/property';
import { useHousehold } from '@/lib/session';
import { useAccounts } from '@/lib/useAccounts';

type IconName = keyof typeof Ionicons.glyphMap;

/** Icon tile per group: [icon, color & tile in light mode, color in dark mode (tile = a tint of it)]. */
const GROUP_STYLE: Record<AccountGroup, { icon: IconName; light: [string, string]; dark: string }> = {
  cash: { icon: 'wallet-outline', light: ['#2563EB', '#E0EAFF'], dark: '#7AA7FF' },
  pension: { icon: 'leaf-outline', light: ['#15803D', '#DCFAE6'], dark: '#4ADE80' },
  study: { icon: 'school-outline', light: ['#B45309', '#FEF0C7'], dark: '#FBBF24' },
  provident: { icon: 'library-outline', light: ['#7C3AED', '#F4EBFF'], dark: '#B794F6' },
  investments: { icon: 'trending-up-outline', light: ['#0E7490', '#CFF9FE'], dark: '#22D3EE' },
  property: { icon: 'home-outline', light: ['#BE123C', '#FFE4E8'], dark: '#FB7185' },
  debts: { icon: 'card-outline', light: ['#B42318', '#FEE4E2'], dark: '#F97066' },
};

function groupStyle(id: AccountGroup) {
  const g = GROUP_STYLE[id];
  return isDark() ? { icon: g.icon, color: g.dark, bg: tint(g.dark, 0.16) } : { icon: g.icon, color: g.light[0], bg: g.light[1] };
}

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
        contentContainerStyle={{ padding: 16, paddingBottom: 104, gap: 16 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      >
        <ErrorText>{saveError}</ErrorText>
        <DueReportsCard accounts={accounts} compact />
        {groups.map((g) => (
          <GroupCard key={g.id} group={g} accounts={accounts} unlinked={unlinked} members={members} onAdd={setAdding} />
        ))}

        {hidden.length > 0 ? (
          <View style={{ gap: 8, marginTop: 8 }}>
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
          style={[styles.row, { justifyContent: 'center', gap: 6, paddingVertical: 8 }]}
        >
          <Ionicons name="add" size={18} color={colors.muted} />
          <Text style={[styles.muted, { fontSize: 14 }]}>משהו אחר שלא מופיע ברשימה</Text>
        </Pressable>
      </ScrollView>

      <AddSheet
        kind={adding}
        canHide={adding != null && !accounts.some((a) => a.kind === adding)}
        onClose={() => setAdding(null)}
        onHide={(k) => changeHidden([...hiddenKinds, k])}
      />
    </SafeAreaView>
  );
}

function addManually(kind: AccountKind) {
  if (kind === 'real_estate') router.push('/property');
  else router.push({ pathname: '/account/new', params: { kind } });
}

/** A group: big heading with icon and total, its products' accounts, and "+" chips for what's missing. */
function GroupCard({
  group,
  accounts,
  unlinked,
  members,
  onAdd,
}: {
  group: CatalogGroup<Account>;
  accounts: Account[];
  unlinked: string[];
  members: Member[];
  onAdd: (k: AccountKind) => void;
}) {
  const style = groupStyle(group.id);
  const inGroup = accounts.filter((a) => KINDS[a.kind].group === group.id);
  const total = inGroup.reduce((s, a) => s + a.signed_balance, 0);
  const filled = group.kinds.filter((k) => k.accounts.length > 0 || k.missing.length > 0);
  const empty = group.kinds.filter((k) => k.accounts.length === 0 && k.missing.length === 0);
  // One product in the group (קרן השתלמות): its heading would just repeat the group's.
  const single = group.kinds.length === 1;
  const isEmpty = inGroup.length === 0;

  return (
    <View
      style={{
        backgroundColor: colors.card,
        borderRadius: 18,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: colors.border,
        shadowColor: colors.shadow,
        shadowOpacity: 0.05,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 },
      }}
    >
      <View style={[styles.row, { gap: 12, paddingHorizontal: 16, paddingVertical: 14 }]}>
        <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: style.bg, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={style.icon} size={21} color={style.color} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text accessibilityRole="header" style={{ fontSize: 19, fontWeight: '800', color: isEmpty ? colors.muted : colors.text }}>
            {group.label}
          </Text>
          <Text style={[styles.muted, { fontSize: 13 }]}>
            {isEmpty ? 'עדיין ריק' : inGroup.length === 1 ? 'חשבון אחד' : `${inGroup.length} חשבונות`}
          </Text>
        </View>
        {!isEmpty ? (
          <PrivateText style={{ fontSize: 17, fontWeight: '800', color: total < 0 ? colors.negative : colors.text }}>{formatMoney(total)}</PrivateText>
        ) : null}
        {single && !isEmpty ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`הוספה ל${KINDS[group.kinds[0].kind].heading}`}
            onPress={() => onAdd(group.kinds[0].kind)}
            hitSlop={8}
            style={({ pressed }) => ({
              width: 30,
              height: 30,
              borderRadius: 15,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: pressed ? colors.primary : colors.primarySoft,
            })}
          >
            {({ pressed }) => <Ionicons name="add" size={20} color={pressed ? colors.onPrimary : colors.primary} />}
          </Pressable>
        ) : null}
      </View>

      {filled.map((k) => (
        <KindSection
          key={k.kind}
          item={k}
          showHeading={!single}
          accounts={accounts}
          unlinked={unlinked}
          memberColor={(id) => colorOf(members, id)}
          onAdd={() => onAdd(k.kind)}
        />
      ))}

      {empty.length > 0 ? (
        <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 14, gap: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
          <Text style={[styles.muted, { fontSize: 13 }]}>{isEmpty ? 'יש לכם? הוסיפו:' : 'חסר משהו? אפשר להוסיף:'}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {empty.map((k) => (
              <AddChip key={k.kind} label={KINDS[k.kind].heading} onPress={() => onAdd(k.kind)} />
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

function AddChip({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`הוספת ${label}`}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: 999,
        borderWidth: 1,
        borderStyle: 'dashed',
        borderColor: pressed ? colors.primary : colors.dashed,
        backgroundColor: pressed ? colors.primarySoft : 'transparent',
      })}
    >
      <Ionicons name="add" size={16} color={colors.primary} />
      <Text style={{ fontSize: 14, color: colors.secondaryText }}>{label}</Text>
    </Pressable>
  );
}

/** One product inside a group: a small sub-heading (with "+"), its accounts, and who's missing one. */
function KindSection({
  item,
  showHeading,
  accounts,
  unlinked,
  memberColor,
  onAdd,
}: {
  item: CatalogKind<Account>;
  showHeading: boolean;
  accounts: Account[];
  unlinked: string[];
  memberColor: (userId: string) => string;
  onAdd: () => void;
}) {
  const info = KINDS[item.kind];
  return (
    <View>
      {showHeading ? (
        <View style={[styles.row, { paddingHorizontal: 16, paddingVertical: 7, backgroundColor: colors.subheaderBg, borderTopWidth: 1, borderTopColor: colors.border }]}>
          <Text style={{ flex: 1, fontSize: 13, fontWeight: '700', color: colors.subheaderText }}>{info.heading}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={`הוספה ל${info.heading}`} onPress={onAdd} hitSlop={8} style={[styles.row, { gap: 2 }]}>
            <Ionicons name="add" size={16} color={colors.primary} />
            <Text style={{ color: colors.primary, fontWeight: '600', fontSize: 13 }}>הוספה</Text>
          </Pressable>
        </View>
      ) : null}

      {item.accounts.map((a) => (
        <View key={a.id}>
          <AccountRow a={a} accounts={accounts} unlinked={unlinked.includes(a.id)} />
          {a.kind === 'real_estate'
            ? accounts
                .filter((m) => m.kind === 'mortgage' && (a.details?.mortgage_account_ids ?? []).includes(m.id))
                .map((m) => <NestedMortgageRow key={m.id} m={m} />)
            : null}
        </View>
      ))}

      {item.missing.map((m) => (
        <Pressable
          key={m.user_id}
          accessibilityRole="button"
          onPress={onAdd}
          style={({ pressed }) => [
            styles.row,
            { gap: 8, paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: pressed ? colors.primarySoft : colors.card },
          ]}
        >
          <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: memberColor(m.user_id) }} />
          <Text style={[styles.muted, { flex: 1, fontSize: 13 }]}>{`ל${m.display_name} עוד אין ${info.label}`}</Text>
          <Ionicons name="add" size={16} color={colors.primary} />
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
        { gap: 10, paddingVertical: 10, paddingEnd: 14, paddingStart: 30, backgroundColor: pressed ? colors.mortgagePressed : colors.mortgageBg },
      ]}
    >
      {/* RN-web doesn't flip logical insets, so use `right` there (the start edge in RTL). */}
      <View style={{ position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: colors.mortgageLine, ...(Platform.OS === 'web' ? { right: 22 } : { start: 22 }) }} />
      <Ionicons name="business-outline" size={16} color={colors.negative} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {flagged ? <DueDot status={flagged.status} /> : null}
          <Text style={{ fontWeight: '600', fontSize: 14, flexShrink: 1 }}>{m.name}</Text>
        </View>
        {flagged ? (
          <Text style={{ fontSize: 12, fontWeight: '600', color: flagged.status === 'due' ? DUE_COLORS.due.dot : colors.warning }}>{dueLine(flagged)}</Text>
        ) : monthly != null ? (
          <PrivateText style={[styles.muted, { fontSize: 12 }]}>{`החזר ${formatMoney(monthly)} לחודש`}</PrivateText>
        ) : null}
      </View>
      <PrivateText style={{ fontWeight: '700', color: colors.negative, fontSize: 14 }}>
        {m.balance == null ? '—' : formatMoney(-Math.abs(m.balance))}
      </PrivateText>
      <Ionicons name="chevron-back" size={16} color={colors.dashed} />
    </Pressable>
  );
}

function AccountRow({ a, accounts, unlinked }: { a: Account; accounts: Account[]; unlinked: boolean }) {
  const property = a.kind === 'mortgage' ? propertyOfMortgage(accounts, a.id) : null;
  const due = useDueReports().byAccount(a.id);
  const flagged = due && due.status !== 'ok' ? due : null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="פתיחת פרטי החשבון"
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
          <Text style={{ fontSize: 12, fontWeight: '600', color: flagged.status === 'due' ? DUE_COLORS.due.dot : colors.warning }}>{dueLine(flagged)}</Text>
        ) : null}
        <OwnerBadge ownerUserId={a.owner_user_id} />
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <PrivateText style={{ fontWeight: '700', color: a.signed_balance < 0 ? colors.negative : colors.text }}>
          {a.balance == null ? '—' : formatMoney(a.signed_balance, a.currency)}
        </PrivateText>
        <Text style={[styles.muted, { fontSize: 12 }]}>{formatShortDate(a.balance_as_of)}</Text>
      </View>
      {/* "Opens": every account row leads to its details. */}
      <Ionicons name="chevron-back" size={18} color={colors.dashed} />
    </Pressable>
  );
}

/** "+": upload a report for exactly this product, add it by hand, or mark it not relevant. */
function AddSheet({
  kind,
  canHide,
  onClose,
  onHide,
}: {
  kind: AccountKind | null;
  canHide: boolean;
  onClose: () => void;
  onHide: (k: AccountKind) => void;
}) {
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
              subtitle={kind === 'real_estate' ? 'שווי, כתובת ושכירות' : info?.report ? 'שם, גוף מנהל ויתרה' : info?.hint || 'שם, גוף מנהל ויתרה'}
              onPress={() => go(() => addManually(kind))}
            />
          ) : null}
          {kind && canHide ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${info!.heading}: לא רלוונטי לנו`}
              onPress={() => go(() => onHide(kind))}
              style={[styles.row, { justifyContent: 'center', gap: 6, paddingTop: 6 }]}
            >
              <Ionicons name="eye-off-outline" size={16} color={colors.muted} />
              <Text style={[styles.muted, { fontSize: 14 }]}>לא רלוונטי לנו, להסתיר</Text>
            </Pressable>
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
