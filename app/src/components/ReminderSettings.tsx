// Settings: email reminders for new reports, and how often each kind of account reports.

import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, View } from 'react-native';
import { Button, Card, colors, ErrorText, SectionTitle, Text, styles } from './ui';
import { KINDS, type AccountKind } from '@/lib/accountKinds';
import { fetchAccounts, setEmailReminders, setReportFrequencies } from '@/lib/api';
import { useDueReports } from '@/lib/dueReports';
import { sendSampleReminder } from '@/lib/imports';
import { builtInFrequency, FREQUENCY_LABELS, REMINDER_KINDS, type Frequency, type KindFrequencies } from '@/lib/reportDue';
import { useHousehold, useSession } from '@/lib/session';

const CHOICES: (Frequency | 'default')[] = ['default', 'monthly', 'quarterly', 'yearly', 'none'];

export default function ReminderSettings() {
  const { household, members, userId, refreshHousehold } = useHousehold();
  const { session } = useSession();
  const { refresh: refreshDue } = useDueReports();
  const me = members.find((m) => m.user_id === userId);
  const [emailOn, setEmailOn] = useState(Boolean(me?.email_reminders));
  const [busy, setBusy] = useState(false);
  const [sample, setSample] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [owned, setOwned] = useState<AccountKind[] | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [picking, setPicking] = useState<AccountKind | null>(null);
  const freqs: KindFrequencies = household.report_frequencies ?? {};

  useEffect(() => setEmailOn(Boolean(me?.email_reminders)), [me?.email_reminders]);
  useEffect(() => {
    fetchAccounts(household.id)
      .then((list) => setOwned([...new Set(list.filter((a) => !a.archived).map((a) => a.kind))]))
      .catch(() => setOwned([]));
  }, [household.id]);

  async function toggleEmail(on: boolean) {
    setEmailOn(on);
    setError(null);
    try {
      await setEmailReminders(household.id, userId, on);
      await refreshHousehold();
    } catch (e) {
      setEmailOn(!on);
      setError((e as Error).message);
    }
  }

  async function sendSample() {
    setBusy(true);
    setError(null);
    setSample(null);
    try {
      const r = await sendSampleReminder();
      setSample(`נשלח מייל לדוגמה ל-${r.sentTo}${r.items ? ` (${r.items === 1 ? 'דוח אחד שמחכה' : `${r.items} דוחות שמחכים`} להעלאה)` : ''}.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function choose(kind: AccountKind, choice: Frequency | 'default') {
    setPicking(null);
    setError(null);
    const next: KindFrequencies = { ...freqs };
    if (choice === 'default') delete next[kind];
    else next[kind] = choice;
    try {
      await setReportFrequencies(household.id, next);
      await refreshHousehold();
      await refreshDue();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const kinds = REMINDER_KINDS.filter((k) => showAll || !owned || owned.includes(k) || freqs[k]);
  const hiddenCount = REMINDER_KINDS.length - kinds.length;

  return (
    <>
      <SectionTitle>התראות במייל</SectionTitle>
      <Card style={{ gap: 10 }}>
        <View style={[styles.row, { justifyContent: 'flex-start', gap: 10 }]}>
          <Ionicons name={emailOn ? 'mail' : 'mail-outline'} size={22} color={colors.primary} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontWeight: '600' }}>מייל כשיש דוח חדש להעלאה</Text>
            {session?.user.email ? <Text style={[styles.muted, { fontSize: 13 }]}>{session.user.email}</Text> : null}
          </View>
          <Toggle label="מייל כשיש דוח חדש להעלאה" value={emailOn} onChange={toggleEmail} />
        </View>
        <Text style={[styles.muted, { fontSize: 12 }]}>
          מייל אחד ביום שהדוח זמין באתר של החברה, עם קישור להעלאה, ותזכורת פעם בשבוע עד שמעלים. בלי סכומים במייל. ההגדרה אישית: כל אחד מבני הבית בוחר לעצמו.
        </Text>
        {emailOn ? (
          <Button title={busy ? 'שולח…' : 'שליחת מייל לדוגמה'} variant="secondary" onPress={sendSample} disabled={busy} />
        ) : null}
        {sample ? <Text style={{ fontSize: 13, color: colors.positive }}>{sample}</Text> : null}
        <ErrorText>{error}</ErrorText>
      </Card>

      <SectionTitle>תדירות דוחות לפי סוג חשבון</SectionTitle>
      <Card style={{ gap: 0, paddingVertical: 4 }}>
        {owned === null ? <ActivityIndicator style={{ margin: 12 }} /> : null}
        {kinds.map((k, i) => {
          const set = freqs[k];
          const value = set ? FREQUENCY_LABELS[set] : `${FREQUENCY_LABELS[builtInFrequency(k)]} (ברירת מחדל)`;
          return (
            <Pressable
              key={k}
              accessibilityRole="button"
              accessibilityLabel={`${KINDS[k].label}: ${value}`}
              onPress={() => setPicking(k)}
              style={[styles.row, { paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }]}
            >
              <Text style={{ fontWeight: '600', flex: 1 }}>{KINDS[k].label}</Text>
              <Text style={{ color: set ? colors.primary : colors.muted, fontWeight: set ? '700' : '400' }}>{value}</Text>
              <Ionicons name="chevron-back" size={16} color={colors.muted} />
            </Pressable>
          );
        })}
        {hiddenCount > 0 ? (
          <Pressable accessibilityRole="button" onPress={() => setShowAll(true)} style={{ paddingVertical: 10 }}>
            <Text style={{ color: colors.primary, fontWeight: '600', fontSize: 13 }}>{`הצגת כל הסוגים (עוד ${hiddenCount})`}</Text>
          </Pressable>
        ) : null}
        <Text style={[styles.muted, { fontSize: 12, paddingBottom: 10, paddingTop: 4 }]}>
          קובע מתי מופיעה התראה (ומייל) שיש דוח חדש. משותף לכל משק הבית. הגדרה בעריכת חשבון מסוים גוברת על זו.
        </Text>
      </Card>

      <Modal visible={picking != null} transparent animationType="fade" onRequestClose={() => setPicking(null)}>
        <Pressable accessibilityLabel="סגירה" onPress={() => setPicking(null)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 }}>
          <Pressable onPress={() => {}} style={{ backgroundColor: colors.card, borderRadius: 16, padding: 18, gap: 6, maxWidth: 420, width: '100%', alignSelf: 'center' }}>
            {picking ? (
              <>
                <Text style={{ fontSize: 17, fontWeight: '800', marginBottom: 6 }}>{`כל כמה זמן דוח ${KINDS[picking].label}?`}</Text>
                {CHOICES.map((c) => {
                  const selected = c === 'default' ? !freqs[picking] : freqs[picking] === c;
                  const label = c === 'default' ? `ברירת מחדל (${FREQUENCY_LABELS[builtInFrequency(picking)]})` : FREQUENCY_LABELS[c];
                  return (
                    <Pressable
                      key={c}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      onPress={() => choose(picking, c)}
                      style={[styles.row, { paddingVertical: 12, paddingHorizontal: 10, borderRadius: 10, backgroundColor: selected ? colors.primarySoft : 'transparent' }]}
                    >
                      <Text style={{ flex: 1, fontWeight: selected ? '700' : '400', color: selected ? colors.primary : colors.text }}>{label}</Text>
                      {selected ? <Ionicons name="checkmark" size={18} color={colors.primary} /> : null}
                    </Pressable>
                  );
                })}
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

/** On/off switch that lays out right in RTL (RN-web's Switch draws its knob on the wrong side). */
function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      onPress={() => onChange(!value)}
      hitSlop={8}
      style={{
        width: 50,
        height: 30,
        borderRadius: 15,
        padding: 3,
        flexDirection: 'row',
        // In RTL, "start" is the right side: off = knob on the right, on = knob on the left (like iOS in Hebrew).
        justifyContent: value ? 'flex-end' : 'flex-start',
        backgroundColor: value ? colors.primary : colors.border,
      }}
    >
      <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: '#FFFFFF', shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 2, shadowOffset: { width: 0, height: 1 } }} />
    </Pressable>
  );
}
