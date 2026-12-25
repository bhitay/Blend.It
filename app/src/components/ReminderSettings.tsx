// Settings → תזכורות: email reminders (per member) at the top, then every kind of report with how
// often it comes out and how early to remind (per household).

import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import AppModal from '@/components/AppModal';
import { Button, Card, colors, ErrorText, SectionTitle, Text, styles } from './ui';
import { KINDS } from '@/lib/accountKinds';
import { setEmailReminders, setReportFrequencies, setReportLeadDays } from '@/lib/api';
import { useDueReports } from '@/lib/dueReports';
import { sendSampleReminder } from '@/lib/imports';
import {
  builtInLead,
  defaultFrequency,
  FREQUENCY_LABELS,
  LEAD_CHOICES,
  leadDays,
  leadLabel,
  NO_REMINDER,
  POLICIES,
  REMINDER_KINDS,
  type Frequency,
  type KindFrequencies,
  type KindLeadDays,
  type ReminderKey,
} from '@/lib/reportDue';
import { useHousehold, useSession } from '@/lib/session';

const FREQ_CHOICES: (Frequency | 'default')[] = ['default', 'monthly', 'quarterly', 'yearly', 'none'];

export function EmailReminders() {
  const { household, members, userId, refreshHousehold } = useHousehold();
  const { session } = useSession();
  const me = members.find((m) => m.user_id === userId);
  const [emailOn, setEmailOn] = useState(Boolean(me?.email_reminders));
  const [busy, setBusy] = useState(false);
  const [sample, setSample] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setEmailOn(Boolean(me?.email_reminders)), [me?.email_reminders]);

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

  return (
    <Card style={{ gap: 10 }}>
      <View style={[styles.row, { justifyContent: 'flex-start', gap: 10 }]}>
        <Ionicons name={emailOn ? 'mail' : 'mail-outline'} size={22} color={colors.primary} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontWeight: '600' }}>לשלוח תזכורות במייל</Text>
          {session?.user.email ? <Text style={[styles.muted, { fontSize: 13 }]}>{session.user.email}</Text> : null}
        </View>
        <Toggle label="לשלוח תזכורות במייל" value={emailOn} onChange={toggleEmail} />
      </View>
      <Text style={[styles.muted, { fontSize: 12 }]}>
        מייל ביום שהדוח זמין באתר של החברה, עם קישור להעלאה והוראות איך להוציא אותו, ותזכורת פעם בשבוע עד שמעלים. בלי סכומים במייל. ההגדרה הזו אישית: כל אחד מבני הבית בוחר לעצמו.
      </Text>
      {emailOn ? <Button title={busy ? 'שולח…' : 'שליחת מייל לדוגמה'} variant="secondary" onPress={sendSample} disabled={busy} /> : null}
      {sample ? <Text style={{ fontSize: 13, color: colors.positive }}>{sample}</Text> : null}
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

const REMINDER_KEYS: ReminderKey[] = [...REMINDER_KINDS, POLICIES];
const keyLabel = (k: ReminderKey) => (k === POLICIES ? 'ביטוחים (עדכון מהר הביטוח)' : KINDS[k].label);

/**
 * Every kind of report, each with how often it comes out and how early to remind (both shared by
 * the household). Shown in full: this is its own page.
 */
export function ReportReminders() {
  const { household, refreshHousehold } = useHousehold();
  const { refresh: refreshDue, leads: savedLeads } = useDueReports();
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState<ReminderKey | null>(null);
  const [help, setHelp] = useState(false);
  const [leads, setLeads] = useState<KindLeadDays>(savedLeads ?? {});
  const freqs: KindFrequencies = household.report_frequencies ?? {};
  // When the picker opened: the tap that opens it must not also land on an option under the finger.
  const openedAt = useRef(0);

  // Show what's saved now: another member may have changed it since this phone loaded the household.
  // Once, when the page opens. (Depending on the two functions would loop: reloading the household
  // makes a new refreshDue, which would run this again, and again; that froze the app.)
  const reload = useRef({ refreshHousehold, refreshDue });
  reload.current = { refreshHousehold, refreshDue };
  useEffect(() => {
    reload.current.refreshHousehold().catch(() => {});
    reload.current.refreshDue().catch(() => {});
  }, []);
  useEffect(() => setLeads(savedLeads ?? {}), [savedLeads]);

  function openPicker(k: ReminderKey) {
    openedAt.current = Date.now();
    setPicking(k);
  }
  const tooSoon = () => Date.now() - openedAt.current < 400;

  async function chooseFrequency(k: ReminderKey, choice: Frequency | 'default') {
    if (tooSoon()) return;
    setError(null);
    const next: KindFrequencies = { ...freqs };
    if (choice === 'default') delete next[k];
    else next[k] = choice;
    try {
      await setReportFrequencies(household.id, next);
      await refreshHousehold();
      await refreshDue();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function chooseLead(k: ReminderKey, choice: number | 'default') {
    if (tooSoon()) return;
    setError(null);
    const before = leads;
    const next: KindLeadDays = { ...leads };
    if (choice === 'default') delete next[k];
    else next[k] = choice;
    setLeads(next);
    try {
      await setReportLeadDays(household.id, next);
      await refreshDue();
    } catch (e) {
      setLeads(before);
      setError((e as Error).message);
    }
  }

  const freqOf = (k: ReminderKey) => defaultFrequency(k, freqs);
  const leadOf = (k: ReminderKey) => leadDays(k, freqOf(k), leads);
  const builtInFreq = (k: ReminderKey) => defaultFrequency(k, null);

  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <SectionTitle>הדוחות</SectionTitle>
        <Pressable accessibilityRole="button" accessibilityLabel="הסבר על התזכורות" onPress={() => setHelp(true)} hitSlop={12} style={{ padding: 4, marginTop: 8 }}>
          <Ionicons name="alert-circle-outline" size={22} color={colors.muted} />
        </Pressable>
      </View>
      <Card style={{ gap: 0, paddingVertical: 4 }}>
        {REMINDER_KEYS.map((k, i) => {
          const f = freqOf(k);
          const lead = leadOf(k);
          const off = f === 'none' || lead === NO_REMINDER;
          const custom = freqs[k] != null || leads[k] != null;
          const value = off ? 'בלי תזכורת' : `${FREQUENCY_LABELS[f]} · ${leadLabel(lead)}`;
          return (
            <Pressable
              key={k}
              accessibilityRole="button"
              accessibilityLabel={`${keyLabel(k)}: ${value}`}
              onPress={() => openPicker(k)}
              style={[styles.row, { paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }]}
            >
              <Text style={{ fontWeight: '600', flex: 1 }}>{keyLabel(k)}</Text>
              <Text style={{ color: custom ? colors.primary : colors.muted, fontWeight: custom ? '700' : '400', fontSize: 14 }}>{value}</Text>
              <Ionicons name="chevron-back" size={16} color={colors.muted} />
            </Pressable>
          );
        })}
      </Card>

      <AppModal visible={picking != null} transparent animationType="fade" onRequestClose={() => setPicking(null)}>
        <Pressable accessibilityLabel="סגירה" onPress={() => setPicking(null)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 }}>
          <Pressable onPress={() => {}} style={{ backgroundColor: colors.card, borderRadius: 16, padding: 18, gap: 4, maxWidth: 440, width: '100%', alignSelf: 'center', maxHeight: '90%' }}>
            {picking ? (
              <ScrollView contentContainerStyle={{ gap: 4 }}>
                <Text style={{ fontSize: 17, fontWeight: '800', marginBottom: 4 }}>{keyLabel(picking)}</Text>
                <Text style={[styles.muted, { fontSize: 13, fontWeight: '700', marginTop: 6 }]}>כל כמה זמן</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {FREQ_CHOICES.map((c) => {
                    const selected = c === 'default' ? freqs[picking] == null : freqs[picking] === c;
                    const label = c === 'default' ? `ברירת מחדל (${FREQUENCY_LABELS[builtInFreq(picking)]})` : FREQUENCY_LABELS[c];
                    return <Chip key={c} label={label} selected={selected} onPress={() => chooseFrequency(picking, c)} />;
                  })}
                </View>
                {freqOf(picking) !== 'none' ? (
                  <>
                    <Text style={[styles.muted, { fontSize: 13, fontWeight: '700', marginTop: 14 }]}>מתי להזכיר</Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      {(['default', ...LEAD_CHOICES] as const).map((c) => {
                        const selected = c === 'default' ? leads[picking] == null : leads[picking] === c;
                        const label = c === 'default' ? `ברירת מחדל (${leadLabel(builtInLead(picking, freqOf(picking)))})` : leadLabel(c);
                        return <Chip key={String(c)} label={label} selected={selected} onPress={() => chooseLead(picking, c)} />;
                      })}
                    </View>
                  </>
                ) : null}
                <View style={{ marginTop: 16 }}>
                  <Button title="סיום" onPress={() => setPicking(null)} />
                </View>
              </ScrollView>
            ) : null}
          </Pressable>
        </Pressable>
      </AppModal>
      <AppModal visible={help} transparent onRequestClose={() => setHelp(false)}>
        <Pressable accessibilityLabel="סגירה" onPress={() => setHelp(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 }}>
          <Pressable onPress={() => {}} accessibilityRole="summary" style={{ backgroundColor: colors.card, borderRadius: 16, padding: 18, gap: 10, maxWidth: 440, width: '100%', alignSelf: 'center' }}>
            <Text style={{ fontSize: 17, fontWeight: '800' }}>איך התזכורות עובדות</Text>
            {HELP.map((line) => (
              <View key={line} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
                <Text style={{ color: colors.muted, lineHeight: 21 }}>•</Text>
                <Text style={{ flex: 1, lineHeight: 21, fontSize: 14 }}>{line}</Text>
              </View>
            ))}
            <View style={{ marginTop: 6 }}>
              <Button title="הבנתי" onPress={() => setHelp(false)} />
            </View>
          </Pressable>
        </Pressable>
      </AppModal>
      <ErrorText>{error}</ErrorText>
    </>
  );
}

const HELP = [
  '"כל כמה זמן": מתי יוצא דוח חדש.',
  '"מתי להזכיר": כמה זמן לפני שהדוח יוצא תופיע באפליקציה התראה בצהוב, ומספר אדום על הטאב.',
  'במייל (אם הוא מופעל למעלה): ביום שהדוח זמין מגיע מייל, ואחר כך תזכורת פעם בשבוע עד שמעלים. זה קורה בכל תזכורת, גם של 3 ימים.',
  'אם בחרתם להזכיר שבוע או יותר מראש, מגיע גם מייל מוקדם כשהזמן הזה מגיע.',
  'ההגדרות כאן משותפות לכל משק הבית. תדירות שהוגדרה בעריכת חשבון מסוים גוברת על מה שכאן.',
];

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        paddingVertical: 9,
        paddingHorizontal: 12,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: selected ? colors.primary : colors.border,
        backgroundColor: selected ? colors.primarySoft : 'transparent',
      }}
    >
      <Text style={{ fontSize: 14, fontWeight: selected ? '700' : '400', color: selected ? colors.primary : colors.text }}>{label}</Text>
    </Pressable>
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
