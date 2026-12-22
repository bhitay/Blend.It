import * as DocumentPicker from 'expo-document-picker';
import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { PrivateText } from '@/components/PrivateText';
import { Button, Card, Chips, colors, ErrorText, Field, Screen, SectionTitle, styles, Text } from '@/components/ui';
import { createPolicies, fetchPolicies, updatePolicy } from '@/lib/api';
import { formatMoney, todayISO } from '@/lib/format';
import { readSpreadsheet } from '@/lib/importer';
import {
  insuredPeople,
  monthlyPremium,
  planImport,
  readHarRows,
  typeLabel,
  type InsuredChoice,
  type InsuredPerson,
  type ParsedPolicy,
} from '@/lib/insurance';
import { takePendingInsuranceFile } from '@/lib/pendingImport';
import { useHousehold } from '@/lib/session';

const OTHER = '__other__';

type Step =
  | { kind: 'pick' }
  | { kind: 'review'; fileName: string; parsed: ParsedPolicy[]; people: InsuredPerson[] }
  | { kind: 'done'; added: number; updated: number; unchanged: number };

/**
 * Import from "הר הביטוח": the file is read on the device, the family says who each insured
 * person is, and the policies are saved (new ones added, known ones updated). ID numbers and
 * policy numbers are not saved and not sent anywhere.
 */
export default function InsuranceImport() {
  const { household, members, userId } = useHousehold();
  const [step, setStep] = useState<Step>({ kind: 'pick' });
  const [who, setWho] = useState<Record<string, string>>({});
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function review(fileName: string, parsed: ParsedPolicy[]) {
    const people = insuredPeople(parsed);
    // The person with the most policies is usually the one who downloaded the file.
    const order = [...people].sort((a, b) => b.count - a.count);
    const others = members.filter((m) => m.user_id !== userId);
    const guess: Record<string, string> = {};
    order.forEach((p, i) => (guess[p.key] = i === 0 ? userId : (others[i - 1]?.user_id ?? OTHER)));
    setWho(guess);
    setLabels({});
    setStep({ kind: 'review', fileName, parsed, people: order });
  }

  // A file picked in the Import tab.
  useEffect(() => {
    const p = takePendingInsuranceFile();
    if (!p) return;
    try {
      review(p.fileName, readHarRows([{ rows: p.rows }]));
    } catch (e) {
      setError((e as Error).message);
    }
  }, []); // once, when the screen opens

  async function pick() {
    setError(null);
    const res = await DocumentPicker.getDocumentAsync({
      type: ['application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'text/csv', '*/*'],
      copyToCacheDirectory: false,
      multiple: false,
    });
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    setBusy(true);
    try {
      const data: ArrayBuffer = asset.file ? await asset.file.arrayBuffer() : await (await fetch(asset.uri)).arrayBuffer();
      review(asset.name ?? 'file', readHarRows(await readSpreadsheet(data)));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (step.kind !== 'review') return;
    setError(null);
    const choices: Record<string, InsuredChoice> = {};
    for (const p of step.people) {
      const w = who[p.key] ?? OTHER;
      choices[p.key] = w === OTHER ? { owner_user_id: null, insured_label: labels[p.key]?.trim().slice(0, 60) || null } : { owner_user_id: w, insured_label: null };
    }
    setBusy(true);
    try {
      const existing = await fetchPolicies(household.id);
      const plan = planImport(step.parsed, choices, existing, todayISO());
      await createPolicies(household.id, plan.inserts);
      for (const u of plan.updates) await updatePolicy(u.id, u.changes);
      setStep({ kind: 'done', added: plan.inserts.length, updated: plan.updates.length, unchanged: plan.unchanged });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const memberOptions = [...members.map((m) => ({ id: m.user_id, label: m.user_id === userId ? 'אני' : m.display_name })), { id: OTHER, label: 'מישהו אחר' }];

  return (
    <Screen>
      <Stack.Screen options={{ title: 'ייבוא מהר הביטוח' }} />
      <ErrorText>{error}</ErrorText>

      {step.kind === 'pick' ? (
        <>
          <Card>
            <Text style={{ fontWeight: '700' }}>מעלים את קובץ ה-Excel מהר הביטוח</Text>
            <Text style={[styles.muted, { lineHeight: 21 }]}>
              הקובץ נקרא כאן בטלפון. נשמרים רק סוג הביטוח, החברה, הפרמיה ותאריכים. מספרי תעודת זהות ופוליסה לא נשמרים ולא נשלחים.
            </Text>
          </Card>
          <Button title="בחירת קובץ" onPress={pick} loading={busy} />
        </>
      ) : null}

      {step.kind === 'review' ? (
        <>
          <SectionTitle>{`נמצאו ${step.parsed.length} ביטוחים. של מי כל אחד?`}</SectionTitle>
          {step.people.map((p) => {
            const rows = step.parsed.filter((x) => x.insuredKey === p.key);
            return (
              <Card key={p.key} style={{ gap: 10 }}>
                <Text style={{ fontWeight: '700' }}>{`מבוטח עם ת"ז ${p.hint}`}</Text>
                <Chips options={memberOptions} value={who[p.key] ?? OTHER} onChange={(v) => setWho((w) => ({ ...w, [p.key]: v }))} />
                {(who[p.key] ?? OTHER) === OTHER ? (
                  <Field label="שם" value={labels[p.key] ?? ''} onChangeText={(v) => setLabels((l) => ({ ...l, [p.key]: v }))} placeholder="למשל: נועה (ילדה)" />
                ) : null}
                <View style={{ gap: 6, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 }}>
                  {rows.map((r, i) => (
                    <View key={i} style={styles.row}>
                      <Text style={{ flex: 1, fontSize: 14 }} numberOfLines={1}>{`${typeLabel(r.type)} · ${r.insurer}`}</Text>
                      {r.premium != null ? <PrivateText style={[styles.muted, { fontSize: 14 }]}>{`${formatMoney(monthlyPremium(r))} בחודש`}</PrivateText> : null}
                    </View>
                  ))}
                </View>
              </Card>
            );
          })}
          <Text style={[styles.muted, { fontSize: 13 }]}>ביטוח שכבר שמור יתעדכן (ואם הפרמיה השתנתה, נראה בכמה). שום דבר לא נמחק.</Text>
          <Button title="שמירת הביטוחים" onPress={save} loading={busy} />
          <Button title="קובץ אחר" variant="secondary" onPress={() => setStep({ kind: 'pick' })} disabled={busy} />
        </>
      ) : null}

      {step.kind === 'done' ? (
        <>
          <Card>
            <Text style={{ fontWeight: '700', fontSize: 18 }}>הביטוחים נשמרו</Text>
            <Text style={styles.muted}>
              {[step.added ? `${step.added} חדשים` : null, step.updated ? `${step.updated} עודכנו` : null, step.unchanged ? `${step.unchanged} בלי שינוי` : null]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </Card>
          <Button title="לביטוחים" onPress={() => router.dismissTo('/insurance')} />
        </>
      ) : null}
    </Screen>
  );
}
