// Uploading a file: opened from the "+" sheet (with the file and whose it is), from a product
// heading in הון, or from an account ("update from a new report"). The AI reads the file, and
// a confirm card says what was found ("a קרן השתלמות report of איתי, from אלטשולר. Right?"):
// nothing is saved before "yes". "Fix" opens the full choice (which account, whose).

import { PrivateText } from '@/components/PrivateText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import AppModal from '@/components/AppModal';
import AdviceView from '@/components/AdviceView';
import { Button, Card, Chips, colors, ErrorText, Field, Screen, SectionTitle, Text, styles } from '@/components/ui';
import { createAccount, fetchAccounts, updateAccount, type Account } from '@/lib/api';
import { institutionLabel, INSTITUTIONS, KINDS, type AccountKind } from '@/lib/accountKinds';
import { formatDate, formatMoney, todayISO } from '@/lib/format';
import { propertyOfMortgage, unlinkedMortgages } from '@/lib/property';
import { dismissPropertyPrompt } from '@/lib/propertyPrompt';
import {
  applyMapping,
  readSpreadsheet,
  toBase64,
  upcomingCardCharges,
  validateMapping,
  type ParsedTransaction,
  type TableMapping,
} from '@/lib/importer';
import {
  adviseDocument,
  adviseSpending,
  analyzeDocument,
  analyzeSheetReport,
  adviseSheetReport,
  analyzeTable,
  categorizeOnly,
  categorizePending,
  fetchImports,
  REPORT_LABELS,
  saveReport,
  saveTransactions,
  type DocumentReport,
  type ImportRow,
} from '@/lib/imports';
import { planReport, type PlannedProduct } from '@/lib/reportPlan';
import { spendingDigest, type Advice, type SpendingDigest } from '@/lib/quickInsights';
import { useDueReports } from '@/lib/dueReports';
import { useHousehold } from '@/lib/session';
import { isHarHabituach } from '@/lib/insurance';
import { pickFile, setPendingInsuranceFile, takePendingUpload } from '@/lib/pendingImport';

const NEW = '__new__';
/** A mortgage's apartment that isn't in the app yet: its details are added after saving. */
const NEW_HOME = '__new_home__';
const JOINT = '__joint__';
const MAX_PDF_BYTES = 3_000_000; // request bodies to the server are capped at ~4.5MB after base64

type Step =
  | { kind: 'idle' }
  | { kind: 'working'; message: string }
  | {
      kind: 'table';
      fileName: string;
      mapping: TableMapping;
      transactions: ParsedTransaction[];
      balance: number | null;
      skipped: number;
    }
  | { kind: 'report'; fileName: string; items: ReviewItem[]; expectedFound: boolean }
  | { kind: 'done'; message: string }
  /** "Analyze only": insights on a file that was not saved. `data` lets the user save it after all. */
  | { kind: 'advice'; fileName: string; advice: Advice; digest: SpendingDigest | null; data: ArrayBuffer; isPdf: boolean; saved: boolean };

type Mode = 'save' | 'analyze';
/** The file that was just saved, kept in memory so the user can ask for AI insights on it. */
type SavedFile = { fileName: string; data: ArrayBuffer; isPdf: boolean };

/** A product found in a report, with the user's choices for it. */
type ReviewItem = PlannedProduct & { accountChoice: string; owner: string; newName: string };

export default function UploadScreen() {
  const { household, members, userId } = useHousehold();
  const [accounts, setAccounts] = useState<Account[]>([]);
  // The latest accounts, for choosing defaults right after loading (state isn't updated yet then).
  const accountsRef = useRef<Account[]>([]);
  // The details (which account, whose) are open: after "no, fix it", or when there's nothing to confirm.
  const [fixing, setFixing] = useState(false);
  /** Which apartment a mortgage in the report belongs to (a property id, or NEW_HOME). */
  const [home, setHome] = useState<string | null>(null);
  const [imports, setImports] = useState<ImportRow[]>([]);
  const [step, setStep] = useState<Step>({ kind: 'idle' });
  const [modeChoice, setMode] = useState<Mode>('save');
  const lastFile = useRef<SavedFile | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Review choices
  const [accountChoice, setAccountChoice] = useState<string>(NEW);
  const [owner, setOwner] = useState<string>(JOINT);
  const [newName, setNewName] = useState('');
  const { refresh: refreshDue } = useDueReports();

  // Opened from a product heading ("+" → upload a report) or from an account ("update from a new report").
  // propertyId: uploading a mortgage from a property's page; it's linked to that property.
  const params = useLocalSearchParams<{ kind?: string; accountId?: string; owner?: string; propertyId?: string }>();
  /** Whose, as chosen in the "+" sheet (a member's id, or JOINT). */
  const chosenOwner = params.owner || null;
  const targetAccount = params.accountId ? accounts.find((a) => a.id === params.accountId) : undefined;
  const expected: AccountKind | null = targetAccount?.kind ?? (params.kind && params.kind in KINDS ? (params.kind as AccountKind) : null);
  const clearTarget = () => router.setParams({ kind: '', accountId: '' });
  // Uploading for a specific product or account always saves.
  const mode: Mode = expected ? 'save' : modeChoice;

  const reload = useCallback(async () => {
    const [a, i] = await Promise.all([fetchAccounts(household.id), fetchImports(household.id)]);
    accountsRef.current = a;
    setAccounts(a);
    setImports(i);
  }, [household.id]);

  // A file picked in the "+" sheet is read as soon as the accounts are loaded.
  useEffect(() => {
    const file = takePendingUpload();
    reload()
      .then(() => (file ? read(file) : undefined))
      .catch((e) => setError((e as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on opening
  }, []);

  // --- picking & analyzing ----------------------------------------------------

  async function pick() {
    setError(null);
    let file: Awaited<ReturnType<typeof pickFile>>;
    try {
      file = await pickFile();
    } catch (e) {
      return setError((e as Error).message);
    }
    if (file) await read(file);
  }

  async function read({ fileName, data, isPdf }: { fileName: string; data: ArrayBuffer; isPdf: boolean }) {
    setFixing(false);
    try {
      setStep({ kind: 'working', message: 'קורא את הקובץ…' });
      lastFile.current = mode === 'save' ? { fileName, data, isPdf } : null;
      if (mode === 'analyze') await analyzeOnly(fileName, data, isPdf);
      else if (isPdf) await handlePdf(fileName, data);
      else await handleSheet(fileName, data);
    } catch (e) {
      setStep({ kind: 'idle' });
      if (e instanceof IsInsuranceFile) {
        setPendingInsuranceFile(e.fileName, e.rows);
        router.push('/insurance/import');
        return;
      }
      setError((e as Error).message);
    }
  }

  /** Insights only: nothing is written to the database, the file is not linked to anyone. */
  async function analyzeOnly(fileName: string, data: ArrayBuffer, isPdf: boolean, saved = false) {
    if (isPdf) {
      if (data.byteLength > MAX_PDF_BYTES) throw new Error('הקובץ גדול מדי (מעל 3MB). נסו להוריד דוח של תקופה קצרה יותר.');
      setStep({ kind: 'working', message: 'מנתח את הדוח ומכין תובנות… (עד דקה)' });
      const advice = await adviseDocument(fileName, toBase64(data));
      setStep({ kind: 'advice', fileName, advice, digest: null, data, isPdf, saved });
      return;
    }
    // A report exported as Excel (uploaded from a report product, or detected as holdings).
    const sheetReport = async () => {
      const sheets = await readSpreadsheet(data);
      if (sheets.length === 0) throw new Error('לא נמצאו נתונים בקובץ');
      setStep({ kind: 'working', message: 'מנתח את הדוח ומכין תובנות… (עד דקה)' });
      const advice = await adviseSheetReport(fileName, sheets);
      setStep({ kind: 'advice', fileName, advice, digest: null, data, isPdf, saved });
    };
    if (expected && expected !== 'bank' && expected !== 'credit_card') return sheetReport();
    let read: Awaited<ReturnType<typeof readTransactions>>;
    try {
      read = await readTransactions(fileName, data);
    } catch (e) {
      if (e instanceof SheetIsReport) return sheetReport();
      throw e;
    }
    const { mapping, transactions } = read;
    setStep({ kind: 'working', message: 'מסווג את התנועות…' });
    const source = mapping.source_type === 'credit_card' ? 'credit_card' : 'bank';
    const cats = await categorizeOnly(
      transactions.map((t) => t.description),
      source === 'credit_card' ? 'card' : 'bank',
    );
    const digest = spendingDigest(transactions, (d) => cats.get(d), source);
    setStep({ kind: 'working', message: 'מכין תובנות והמלצות…' });
    const advice = await adviseSpending(fileName, digest);
    setStep({ kind: 'advice', fileName, advice, digest, data, isPdf, saved });
  }

  /** Changed my mind: save the analyzed file to the accounts after all (the regular flow). */
  async function saveAfterAll() {
    if (step.kind !== 'advice') return;
    const { fileName, data, isPdf } = step;
    lastFile.current = { fileName, data, isPdf };
    setError(null);
    try {
      if (isPdf) await handlePdf(fileName, data);
      else await handleSheet(fileName, data);
    } catch (e) {
      setStep(step);
      setError((e as Error).message);
    }
  }

  async function handlePdf(fileName: string, data: ArrayBuffer) {
    if (data.byteLength > MAX_PDF_BYTES) throw new Error('הקובץ גדול מדי (מעל 3MB). נסו להוריד דוח של תקופה קצרה יותר.');
    setStep({ kind: 'working', message: 'מנתח את הדוח… (עד דקה)' });
    const products = await analyzeDocument(fileName, toBase64(data), expected);
    reviewReport(fileName, products);
  }

  /** A report exported as Excel (e.g. portfolio holdings): the same analysis as a PDF, sent as tables. */
  async function handleSheetReport(fileName: string, data: ArrayBuffer) {
    const sheets = await readSpreadsheet(data);
    if (sheets.length === 0) throw new Error('לא נמצאו נתונים בקובץ');
    setStep({ kind: 'working', message: 'מנתח את הדוח… (עד דקה)' });
    reviewReport(fileName, await analyzeSheetReport(fileName, sheets, expected));
  }

  function reviewReport(fileName: string, products: Awaited<ReturnType<typeof analyzeDocument>>) {
    if (products.length === 0) throw new Error('לא נמצאו נתונים בדוח');
    const plan = planReport(products, expected);
    const taken = new Set<string>();
    const items = plan.items.map((p): ReviewItem => {
      const d = defaultsFor(p.kind, p.report.institution, p.report.account_hint, p.report.owner_name, taken);
      if (d.accountChoice !== NEW) taken.add(d.accountChoice);
      return { ...p, ...d, newName: [REPORT_LABELS[p.report.report_type], p.report.institution].filter(Boolean).join(' – ') };
    });
    // The apartment: the one it was uploaded from, the one this mortgage is already on,
    // or the only one without a mortgage. Otherwise it's chosen in the confirm card.
    const mortgage = items.find((i) => i.kind === 'mortgage');
    if (mortgage) {
      const all = accountsRef.current;
      const current = mortgage.accountChoice !== NEW ? propertyOfMortgage(all, mortgage.accountChoice) : null;
      const free = freeHomes(all, mortgage.accountChoice);
      setHome(params.propertyId && free.some((h) => h.id === params.propertyId) ? params.propertyId : current?.id ?? (free.length === 1 ? free[0].id : free.length === 0 ? NEW_HOME : null));
    } else setHome(null);
    setStep({ kind: 'report', fileName, items, expectedFound: plan.expectedFound });
  }

  async function handleSheet(fileName: string, data: ArrayBuffer) {
    // Uploaded from a report product (portfolio, pension, mortgage …): it's a report, not transactions.
    if (expected && expected !== 'bank' && expected !== 'credit_card') return handleSheetReport(fileName, data);
    let read: Awaited<ReturnType<typeof readTransactions>>;
    try {
      read = await readTransactions(fileName, data);
    } catch (e) {
      // Not transactions but a holdings report: analyze it as a report.
      if (e instanceof SheetIsReport) return handleSheetReport(fileName, data);
      throw e;
    }
    const { mapping, transactions, skipped, balance } = read;
    const kind: AccountKind = mapping.source_type === 'credit_card' ? 'credit_card' : 'bank';
    prepareReview(kind, mapping.institution, mapping.account_hint, mapping.owner_name);
    setNewName([institutionLabel(mapping.institution) ?? KINDS[kind].label, mapping.account_hint].filter(Boolean).join(' '));
    setStep({ kind: 'table', fileName, mapping, transactions, balance, skipped });
  }

  /** Reads the transactions out of a bank / card export (the AI only sees the masked header rows). */
  async function readTransactions(fileName: string, data: ArrayBuffer) {
    const sheets = await readSpreadsheet(data);
    if (sheets.length === 0) throw new Error('לא נמצאו נתונים בקובץ');
    // A "הר הביטוח" export: recognized here, so it never goes to the AI. On to the insurance import.
    const har = sheets.find((s) => isHarHabituach(s.rows));
    if (har) throw new IsInsuranceFile(fileName, har.rows);
    setStep({ kind: 'working', message: 'מזהה את מבנה הקובץ…' });

    // Each sheet is mapped separately (e.g. Max: domestic and foreign transactions).
    const analyzed = await Promise.all(
      sheets.slice(0, 4).map(async (s) => {
        try {
          const mapping = await analyzeTable(fileName, s.rows);
          if (mapping.source_type !== 'bank' && mapping.source_type !== 'credit_card') return { mapping, result: null };
          if (validateMapping(mapping, s.rows)) return { mapping, result: null };
          return { mapping, result: applyMapping(s.rows, mapping) };
        } catch (e) {
          return { mapping: null, result: null, error: (e as Error).message };
        }
      }),
    );
    const usable = analyzed.filter((a) => a.result && a.result.transactions.length > 0);
    if (usable.length === 0) {
      const err = analyzed.find((a) => 'error' in a && a.error);
      if (err && 'error' in err) throw new Error(err.error);
      const type = analyzed[0]?.mapping?.source_type;
      if (type === 'investments') throw new SheetIsReport();
      if (type === 'insurance_list') throw new Error('זה נראה כמו קובץ ביטוחים. ביטוחים מעלים בטאב ביטוחים.');
      throw new Error('לא הצלחתי לזהות תנועות בקובץ. אם זה ייצוא מהבנק או מחברת האשראי, שלחו לי דוגמה ואוסיף תמיכה.');
    }

    const mapping = usable[0].mapping!;
    const transactions = usable.flatMap((u) => u.result!.transactions);
    const skipped = usable.reduce((s, u) => s + u.result!.skipped, 0);
    const balance =
      mapping.source_type === 'credit_card'
        ? mapping.closing_balance != null
          ? Math.abs(mapping.closing_balance)
          : upcomingCardCharges(transactions, todayISO())
        : (mapping.closing_balance ?? usable[0].result!.lastRunningBalance);
    return { mapping, transactions, skipped, balance };
  }

  /**
   * The most likely existing account (or "new") and owner. The account the upload was started
   * from wins; accounts already chosen for another product in the same report are skipped.
   */
  function defaultsFor(
    kind: AccountKind | null,
    institution: string | null,
    hint: string | null,
    ownerName: string | null,
    taken: Set<string> = new Set(),
  ): { accountChoice: string; owner: string } {
    const all = accountsRef.current;
    const target = params.accountId ? all.find((a) => a.id === params.accountId) : undefined;
    // Chosen in the "+" sheet: that person's accounts (or joint ones), never the other person's.
    const ownerId = chosenOwner === JOINT ? null : chosenOwner;
    const candidates = kind
      ? all.filter(
          (a) =>
            a.kind === kind &&
            !taken.has(a.id) &&
            (!chosenOwner || a.owner_user_id === ownerId || a.owner_user_id == null) &&
            // From a property's page: never another property's mortgage.
            !(params.propertyId && kind === 'mortgage' && (propertyOfMortgage(all, a.id)?.id ?? params.propertyId) !== params.propertyId),
        )
      : [];
    const inst = normalizeInstitution(institution);
    const best =
      (target && target.kind === kind && !taken.has(target.id) ? target : undefined) ??
      candidates.find((a) => inst && a.institution === inst && hint && (a.name.includes(hint) || a.external_id === hint)) ??
      candidates.find((a) => inst && a.institution === inst && a.owner_user_id === ownerId) ??
      candidates.find((a) => inst && a.institution === inst) ??
      (candidates.length === 1 ? candidates[0] : undefined);
    const m = ownerName ? members.find((x) => ownerName.includes(x.display_name)) : undefined;
    const personal = kind === 'credit_card' || (kind != null && KINDS[kind].perPerson);
    return { accountChoice: best?.id ?? NEW, owner: chosenOwner ?? m?.user_id ?? (personal ? userId : JOINT) };
  }

  function prepareReview(kind: AccountKind | null, institution: string | null, hint: string | null, ownerName: string | null) {
    const d = defaultsFor(kind, institution, hint, ownerName);
    setAccountChoice(d.accountChoice);
    setOwner(d.owner);
  }

  // --- saving -------------------------------------------------------------------

  async function ensureAccount(
    kind: AccountKind,
    institution: string | null,
    hint: string | null,
    choice = { accountChoice, owner, newName },
  ): Promise<string> {
    if (choice.accountChoice !== NEW) return choice.accountChoice;
    return createAccount({
      householdId: household.id,
      kind,
      name: choice.newName.trim() || KINDS[kind].label,
      institution: normalizeInstitution(institution),
      ownerUserId: choice.owner === JOINT ? null : choice.owner,
      balance: null,
      externalId: hint,
    });
  }

  async function confirmTable() {
    if (step.kind !== 'table') return;
    setError(null);
    const { mapping, transactions, balance, fileName } = step;
    try {
      setStep({ kind: 'working', message: 'שומר…' });
      const kind: AccountKind = mapping.source_type === 'credit_card' ? 'credit_card' : 'bank';
      const accountId = await ensureAccount(kind, mapping.institution, mapping.account_hint);
      const lastDate = transactions.reduce((m, t) => (t.date > m ? t.date : m), '');
      const res = await saveTransactions({
        accountId,
        fileName,
        reportType: mapping.source_type,
        transactions,
        balance,
        balanceAsOf: kind === 'credit_card' ? todayISO() : lastDate || null,
      });
      setStep({ kind: 'working', message: 'מסווג תנועות…' });
      let classified = 0;
      let note = '';
      try {
        classified = await categorizePending(household.id);
      } catch (e) {
        note = ` הסיווג האוטומטי נכשל (${(e as Error).message}). אפשר לנסות שוב מאוחר יותר.`;
      }
      clearTarget();
      refreshDue();
      await reload();
      const dup = res.rows - res.new_rows;
      setStep({
        kind: 'done',
        message:
          `נוספו ${res.new_rows} תנועות חדשות` +
          (dup ? ` (${dup} כבר היו ודולגו)` : '') +
          (classified ? `, ${classified} סווגו.` : '.') +
          note,
      });
    } catch (e) {
      setError((e as Error).message);
      setStep(step);
    }
  }

  async function confirmReport() {
    if (step.kind !== 'report') return;
    setError(null);
    const { items, fileName } = step;
    const chosen = items.filter((i) => i.include);
    if (chosen.some((i) => i.kind === 'mortgage') && !home) return setError('בחרו לאיזו דירה המשכנתא');
    try {
      setStep({ kind: 'working', message: 'שומר…' });
      let mortgageToLink: string | null = null;
      for (const item of chosen) {
        const accountId = item.kind ? await ensureAccount(item.kind, item.report.institution, item.report.account_hint, item) : null;
        await saveReport({ householdId: household.id, accountId, fileName, report: item.report });
        if (item.kind === 'mortgage' && accountId) mortgageToLink = accountId;
      }
      const saved = chosen.length === 1 ? 'הדוח נשמר' : `נשמרו ${chosen.length} מוצרים מהדוח`;
      const skipped = items.length - chosen.length;
      const message = saved + (skipped ? `, ${skipped === 1 ? 'מוצר אחד דולג' : `${skipped} דולגו`}.` : '.');
      clearTarget();
      refreshDue();
      if (mortgageToLink && home && home !== NEW_HOME) {
        const all = await fetchAccounts(household.id);
        const property = all.find((a) => a.id === home && a.kind === 'real_estate');
        const before = propertyOfMortgage(all, mortgageToLink);
        // One mortgage per apartment, one apartment per mortgage.
        const ok = !!property && freeHomes(all, mortgageToLink).some((h) => h.id === property.id);
        if (ok && before?.id !== property!.id) {
          if (before) {
            await updateAccount(before.id, {
              details: { ...(before.details ?? {}), mortgage_account_ids: (before.details?.mortgage_account_ids ?? []).filter((x) => x !== mortgageToLink) },
            });
          }
          await updateAccount(property!.id, {
            details: { ...(property!.details ?? {}), mortgage_account_ids: [mortgageToLink] },
          });
        }
        if (ok && property) {
          dismissPropertyPrompt(mortgageToLink);
          setStep({ kind: 'done', message });
          if (params.propertyId === property.id) router.replace({ pathname: '/account/[id]', params: { id: property.id } });
          else {
            await reload();
            router.push({ pathname: '/account/[id]', params: { id: property.id } });
          }
          return;
        }
      }
      if (mortgageToLink && unlinkedMortgages(await fetchAccounts(household.id)).includes(mortgageToLink)) {
        await reload();
        setStep({ kind: 'done', message });
        router.push({ pathname: '/property', params: { mortgageId: mortgageToLink } });
        return;
      }
      await reload();
      setStep({ kind: 'done', message });
    } catch (e) {
      setError((e as Error).message);
      setStep(step);
    }
  }

  function updateItem(index: number, change: Partial<ReviewItem>) {
    if (step.kind !== 'report') return;
    setStep({ ...step, items: step.items.map((it, i) => (i === index ? { ...it, ...change } : it)) });
  }

  // --- render ---------------------------------------------------------------------

  if (step.kind === 'working') {
    return (
      <Screen scroll={false}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 }}>
          <ActivityIndicator color={colors.primary} size="large" />
          <Text style={{ textAlign: 'center' }}>{step.message}</Text>
        </View>
      </Screen>
    );
  }

  if (step.kind === 'advice') {
    return (
      <Screen>
        <AdviceView
          advice={step.advice}
          digest={step.digest}
          note={step.saved ? { icon: 'checkmark-done-outline', text: `נשמר בחשבונות: ${step.fileName}` } : { icon: 'eye-off-outline', text: `לא נשמר באפליקציה: ${step.fileName}` }}
        />
        <ErrorText>{error}</ErrorText>
        <Button title="סיום" onPress={() => setStep({ kind: 'idle' })} />
        {step.saved ? null : <Button title="בעצם כן לשמור בחשבונות" variant="secondary" onPress={saveAfterAll} />}
      </Screen>
    );
  }

  /** Whose, in words. */
  const ownerName = (id: string) => (id === JOINT ? 'משותף' : (members.find((m) => m.user_id === id)?.display_name ?? ''));
  /** Where it goes, in words: an existing account, or a new one of someone. */
  const target = (c: Choice) =>
    c.accountChoice === NEW ? `חשבון חדש${c.owner === JOINT ? ' משותף' : ` של ${ownerName(c.owner)}`}` : `לחשבון "${accounts.find((a) => a.id === c.accountChoice)?.name ?? ''}"`;
  /** For a report: new (not in the app yet, whose) or an update of one already there. */
  const reportTarget = (c: Choice & { kind: AccountKind | null }) => {
    if (c.accountChoice !== NEW) return `נעדכן את "${accounts.find((a) => a.id === c.accountChoice)?.name ?? ''}" שכבר באפליקציה`;
    const whose = c.owner === JOINT ? 'משותף/ת' : `של ${ownerName(c.owner)}`;
    return c.kind === 'mortgage' ? `עוד אין אותה באפליקציה, אז נוסיף אותה כמשכנתא חדשה ${c.owner === JOINT ? 'משותפת' : whose}` : `עוד אין אותו באפליקציה, אז נוסיף אותו כמוצר חדש ${c.owner === JOINT ? 'משותף' : whose}`;
  };
  /** The file names someone else than the person chosen in the "+" sheet. */
  const otherName = (detected: string | null) => {
    if (!chosenOwner || chosenOwner === JOINT || !detected) return null;
    const m = members.find((x) => detected.includes(x.display_name));
    return m && m.user_id !== chosenOwner ? m.display_name : null;
  };

  if (step.kind === 'table') {
    const kind: AccountKind = step.mapping.source_type === 'credit_card' ? 'credit_card' : 'bank';
    const from = institutionLabel(step.mapping.institution);
    const other = otherName(step.mapping.owner_name);
    return (
      <Screen>
        {expected && expected !== kind ? <Notice tone="warning">{`ביקשת ${KINDS[expected].label}, אבל זה נראה כמו ${KINDS[kind].label}. כדאי לבדוק שזה הקובץ הנכון.`}</Notice> : null}
        <ConfirmCard
          sentence={`נראה כמו ${kind === 'credit_card' ? 'פירוט כרטיס אשראי' : 'תנועות עו"ש'}${from ? ` מ${from}` : ''}, ${step.transactions.length} תנועות. נשמור ${target({ accountChoice, owner, newName })}. נכון?`}
          warning={other ? `בקובץ מופיע השם ${other}. אם זה שלו או שלה, לחצו "לא, לתקן".` : null}
          fixing={fixing}
          onYes={confirmTable}
          onFix={() => setFixing(true)}
        />
        <TableSummary step={step} />
        {fixing ? (
          <>
            <AccountPicker
              kind={kind}
              accounts={accounts}
              members={members}
              value={{ accountChoice, owner, newName }}
              onChange={(c) => {
                if (c.accountChoice !== undefined) setAccountChoice(c.accountChoice);
                if (c.owner !== undefined) setOwner(c.owner);
                if (c.newName !== undefined) setNewName(c.newName);
              }}
            />
            <Button title="אישור ושמירה" onPress={confirmTable} />
          </>
        ) : null}
        <ErrorText>{error}</ErrorText>
        <Button title="ביטול" variant="secondary" onPress={() => setStep({ kind: 'idle' })} />
      </Screen>
    );
  }

  if (step.kind === 'report') {
    const expectedLabel = expected ? KINDS[expected].label : null;
    const count = step.items.filter((i) => i.include).length;
    const chosen = step.items.filter((i) => i.include);
    const sentence =
      chosen.length === 0
        ? null
        : `נראה כמו ${chosen
            .map((i) => `${REPORT_LABELS[i.report.report_type]}${i.report.institution ? ` מ${i.report.institution}` : ''}${i.kind ? `. ${reportTarget(i)}` : ''}`)
            .join('; ')}. נכון?`;
    const mortgage = chosen.find((i) => i.kind === 'mortgage');
    const homes = mortgage ? freeHomes(accounts, mortgage.accountChoice) : [];
    const homeName = homes.find((h) => h.id === home)?.name;
    const other = chosen.map((i) => otherName(i.report.owner_name)).find(Boolean) ?? null;
    return (
      <Screen>
        {sentence ? (
          <ConfirmCard
            sentence={sentence}
            warning={
              other
                ? `בדוח מופיע השם ${other}. אם הדוח שלו או שלה, לחצו "לא, לתקן".`
                : mortgage && !home
                  ? 'בחרו לאיזו דירה המשכנתא, ואז "כן, לשמור".'
                  : null
            }
            fixing={fixing}
            onYes={() => (mortgage && !home ? setError('בחרו לאיזו דירה המשכנתא') : confirmReport())}
            onFix={() => setFixing(true)}
          >
            {mortgage ? (
              <View style={{ gap: 6 }}>
                <Text style={{ fontWeight: '600' }}>על איזו דירה המשכנתא?</Text>
                <Chips
                  options={[...homes.map((h) => ({ id: h.id, label: h.name })), { id: NEW_HOME, label: homes.length ? 'דירה אחרת (נוסיף אותה)' : 'הדירה (נוסיף את פרטיה אחרי השמירה)' }]}
                  value={home}
                  onChange={(v) => {
                    setHome(v);
                    setError(null);
                  }}
                />
                <Text style={[styles.muted, { fontSize: 13 }]}>
                  {home === NEW_HOME ? 'אחרי השמירה נפתח טופס קצר לפרטי הדירה.' : homeName ? `המשכנתא תקושר ל${homeName}.` : 'מוצגות רק דירות שעוד אין להן משכנתא.'}
                </Text>
              </View>
            ) : null}
          </ConfirmCard>
        ) : null}
        {expectedLabel && !step.expectedFound ? (
          <Notice tone="warning">{`ביקשת להעלות ${expectedLabel}, אבל לא מצאנו ${expectedLabel} בדוח. אולי זה דוח אחר?`}</Notice>
        ) : null}
        {step.items.length > 1 ? <SectionTitle>{`נמצאו ${step.items.length} מוצרים בדוח`}</SectionTitle> : null}
        {step.items.map((item, i) => (
          <View key={i} style={{ gap: 10, opacity: item.include ? 1 : 0.75 }}>
            {item.unexpected ? (
              <Card style={{ borderColor: colors.warnBorder, backgroundColor: colors.warnBg, gap: 10 }}>
                <View style={[styles.row, { justifyContent: 'flex-start', gap: 8 }]}>
                  <Ionicons name="help-circle" size={20} color={colors.warning} />
                  <Text style={{ flex: 1, fontWeight: '600' }}>
                    {step.expectedFound
                      ? `ביקשת להעלות ${expectedLabel}, אבל בדוח יש גם ${REPORT_LABELS[item.report.report_type]}. לעדכן גם אותו?`
                      : `בדוח נמצא ${REPORT_LABELS[item.report.report_type]}. לזה התכוונת?`}
                  </Text>
                </View>
                <Chips
                  options={[
                    { id: 'yes', label: item.kind ? 'כן, לעדכן' : 'כן, לשמור' },
                    { id: 'no', label: 'לא, לדלג' },
                  ]}
                  value={item.include ? 'yes' : 'no'}
                  onChange={(v) => updateItem(i, { include: v === 'yes' })}
                />
              </Card>
            ) : null}
            <ReportSummary report={item.report} />
            {fixing && item.include && item.kind ? (
              <AccountPicker
                kind={item.kind}
                accounts={accounts}
                members={members}
                value={item}
                onChange={(c) => updateItem(i, c)}
              />
            ) : null}
          </View>
        ))}
        <ErrorText>{error}</ErrorText>
        {fixing || count === 0 ? (
          <Button
            title={count === 0 ? 'לא נבחר מה לשמור' : count === 1 ? 'אישור ושמירה' : `שמירת ${count} מוצרים`}
            onPress={confirmReport}
            disabled={count === 0}
          />
        ) : null}
        <Button title="ביטול" variant="secondary" onPress={() => setStep({ kind: 'idle' })} />
      </Screen>
    );
  }

  return (
    <Screen>
      {step.kind === 'done' ? (
        <Card style={{ backgroundColor: colors.goodBg, borderColor: colors.goodBorder }}>
          <Text style={{ color: colors.positive, fontWeight: '600' }}>{step.message}</Text>
          {lastFile.current ? (
            <Button
              title="תובנות על הקובץ"
              variant="secondary"
              onPress={async () => {
                const f = lastFile.current;
                if (!f) return;
                setError(null);
                try {
                  await analyzeOnly(f.fileName, f.data, f.isPdf, true);
                } catch (e) {
                  setStep({ kind: 'done', message: step.message });
                  setError((e as Error).message);
                }
              }}
            />
          ) : null}
          <Button title="סיום" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        </Card>
      ) : null}
      <Stack.Screen options={{ title: expected ? `העלאת ${KINDS[expected].label}` : 'העלאת קובץ' }} />

      {expected ? (
        <Card style={[styles.row, { gap: 10, backgroundColor: colors.primarySoft, borderColor: colors.primarySoft }] as never}>
          <Ionicons name="document-text-outline" size={22} color={colors.primary} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontWeight: '700' }}>{targetAccount ? `עדכון: ${targetAccount.name}` : `דוח ל${KINDS[expected].heading}`}</Text>
            <Text style={[styles.muted, { fontSize: 13 }]}>{KINDS[expected].hint}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="העלאה כללית" onPress={clearTarget} hitSlop={10}>
            <Ionicons name="close" size={20} color={colors.muted} />
          </Pressable>
        </Card>
      ) : null}

      {expected ? null : <ModePicker mode={mode} onChange={setMode} />}

      <Pressable
        accessibilityRole="button"
        onPress={pick}
        style={({ pressed }) => [
          {
            borderWidth: 2,
            borderStyle: 'dashed',
            borderColor: colors.primary,
            borderRadius: 16,
            padding: 24,
            alignItems: 'center',
            gap: 8,
            backgroundColor: pressed ? colors.primarySoft : colors.card,
          },
        ]}
      >
        <Ionicons name={mode === 'analyze' ? 'bulb-outline' : 'cloud-upload-outline'} size={36} color={colors.primary} />
        <Text style={{ fontSize: 18, fontWeight: '700', color: colors.primary, textAlign: 'center' }}>
          {expected ? `העלאת דוח ${KINDS[expected].label}` : mode === 'analyze' ? 'העלאת קובץ לתובנות' : 'העלאת קובץ'}
        </Text>
        <Text style={[styles.muted, { textAlign: 'center' }]}>
          {expected === 'bank' || expected === 'credit_card'
            ? 'קובץ Excel מהאתר'
            : expected
              ? 'קובץ PDF או Excel של הדוח'
              : 'Excel מהבנק או מכרטיס האשראי, או PDF של דוח פנסיה, השתלמות, גמל או משכנתא'}
        </Text>
      </Pressable>
      <ErrorText>{error}</ErrorText>


      {imports.length > 0 ? (
        <>
          <SectionTitle>העלאות אחרונות</SectionTitle>
          <Card style={{ gap: 0, paddingVertical: 4 }}>
            {imports.slice(0, 10).map((i, idx) => (
              <View
                key={i.id}
                style={[styles.row, { paddingVertical: 10 }, idx > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text numberOfLines={1}>{accounts.find((a) => a.id === i.account_id)?.name ?? i.file_name}</Text>
                  <Text style={[styles.muted, { fontSize: 12 }]}>
                    {i.kind === 'transactions'
                      ? `${i.new_rows} תנועות חדשות, ${formatDate(i.period_start)}–${formatDate(i.period_end)}`
                      : (REPORT_LABELS[i.report_type as DocumentReport['report_type']] ?? 'דוח')}
                  </Text>
                </View>
                <Text style={[styles.muted, { fontSize: 12 }]}>{formatDate(i.created_at)}</Text>
              </View>
            ))}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

function normalizeInstitution(raw: string | null): string | null {
  if (!raw) return null;
  const s = raw.trim();
  const match = INSTITUTIONS.find((i) => i.id.toLowerCase() === s.toLowerCase() || s.includes(i.label));
  return match?.id ?? s;
}

function TableSummary({ step }: { step: Extract<Step, { kind: 'table' }> }) {
  const { mapping, transactions, balance, skipped } = step;
  const dates = transactions.map((t) => t.date).sort();
  const income = transactions.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0);
  const spent = -transactions.filter((t) => t.amount < 0).reduce((s, t) => s + t.amount, 0);
  const card = mapping.source_type === 'credit_card';
  return (
    <>
      <Card>
        <Text style={styles.muted}>{card ? 'פירוט כרטיס אשראי' : 'תנועות עו"ש'}</Text>
        <Text style={{ fontSize: 22, fontWeight: '800' }}>
          {[institutionLabel(mapping.institution), mapping.account_hint].filter(Boolean).join(' ') || step.fileName}
        </Text>
        <Text>
          {transactions.length} תנועות, {formatDate(dates[0])}–{formatDate(dates[dates.length - 1])}
        </Text>
        <View style={styles.row}>
          <Text style={styles.muted}>{card ? 'זיכויים' : 'נכנס'}</Text>
          <PrivateText style={{ color: colors.positive, fontWeight: '600' }}>{formatMoney(income)}</PrivateText>
        </View>
        <View style={styles.row}>
          <Text style={styles.muted}>{card ? 'חיובים' : 'יצא'}</Text>
          <PrivateText style={{ fontWeight: '600' }}>{formatMoney(spent)}</PrivateText>
        </View>
        {balance != null ? (
          <View style={styles.row}>
            <Text style={styles.muted}>{card ? 'חיוב קרוב' : 'יתרה'}</Text>
            <PrivateText style={{ fontWeight: '600' }}>{formatMoney(card ? -balance : balance)}</PrivateText>
          </View>
        ) : null}
        {skipped ? <Text style={[styles.muted, { fontSize: 12 }]}>{skipped} שורות סיכום/כותרת דולגו.</Text> : null}
        {mapping.notes ? <Text style={[styles.muted, { fontSize: 13 }]}>{mapping.notes}</Text> : null}
      </Card>
      <SectionTitle>דוגמה מהתנועות</SectionTitle>
      <Card style={{ gap: 0, paddingVertical: 4 }}>
        {transactions.slice(0, 5).map((t, i) => (
          <View key={t.external_id} style={[styles.row, { paddingVertical: 8 }, i > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}>
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1}>{t.description}</Text>
              <Text style={[styles.muted, { fontSize: 12 }]}>{formatDate(t.date)}</Text>
            </View>
            <PrivateText style={{ fontWeight: '600', color: t.amount > 0 ? colors.positive : colors.text }}>
              {formatMoney(t.amount, 'ILS', true)}
            </PrivateText>
          </View>
        ))}
      </Card>
    </>
  );
}

function ReportSummary({ report }: { report: DocumentReport }) {
  const line = (label: string, value: string | null) =>
    value ? (
      <View style={styles.row} key={label}>
        <Text style={styles.muted}>{label}</Text>
        <PrivateText style={{ fontWeight: '600' }}>{value}</PrivateText>
      </View>
    ) : null;
  const pct = (n: number | null) => (n == null ? null : `${n}%`);
  const money = (n: number | null) => (n == null ? null : formatMoney(n));
  return (
    <Card>
      <Text style={styles.muted}>{REPORT_LABELS[report.report_type]}</Text>
      <Text style={{ fontSize: 22, fontWeight: '800' }}>
        {[report.institution, report.product_name].filter(Boolean).join(', ') || 'דוח'}
      </Text>
      {line('נכון ל', report.as_of ? formatDate(report.as_of) : null)}
      {line(report.report_type === 'mortgage' || report.report_type === 'loan' ? 'יתרה לסילוק' : 'צבירה', money(report.balance))}
      {line('הפקדה חודשית', money(report.monthly_deposit))}
      {line('תשואה מתחילת השנה', pct(report.return_ytd_pct))}
      {line('תשואה 12 חודשים', pct(report.return_12m_pct))}
      {line('דמי ניהול מצבירה', pct(report.fee_balance_pct))}
      {line('דמי ניהול מהפקדה', pct(report.fee_deposit_pct))}
      {line('מועד נזילות', report.liquidity_date ? formatDate(report.liquidity_date) : null)}
      {line('החזר חודשי', money(report.monthly_payment))}
      {report.tracks.map((t) =>
        line(t.name, [money(t.balance), t.interest_rate_pct != null ? `${t.interest_rate_pct}%` : null, t.indexation].filter(Boolean).join(', ')),
      )}
      {report.highlights.map((h) => (
        <Text key={h} style={[styles.muted, { fontSize: 13 }]}>
          • {h}
        </Text>
      ))}
    </Card>
  );
}

type Choice = { accountChoice: string; owner: string; newName: string };

/** Apartments a mortgage can go on: those without one, and the one it's already on. */
function freeHomes(all: Account[], mortgageId: string) {
  return all.filter(
    (a) =>
      a.kind === 'real_estate' &&
      !a.archived &&
      (a.details?.mortgage_account_ids ?? []).filter((m) => m !== mortgageId && all.some((x) => x.id === m && !x.archived)).length === 0,
  );
}

/** Which account the upload goes to: an existing one of this kind, or a new one (name + whose). */
function AccountPicker({
  kind,
  accounts,
  members,
  value,
  onChange,
}: {
  kind: AccountKind;
  accounts: Account[];
  members: { user_id: string; display_name: string }[];
  value: Choice;
  onChange: (c: Partial<Choice>) => void;
}) {
  const candidates = accounts.filter((a) => a.kind === kind);
  return (
    <>
      <Text style={styles.label}>{`לאיזה חשבון ${KINDS[kind].label} לשייך?`}</Text>
      <Chips
        options={[...candidates.map((a) => ({ id: a.id, label: a.name })), { id: NEW, label: '+ חשבון חדש' }]}
        value={value.accountChoice}
        onChange={(id) => onChange({ accountChoice: id })}
      />
      {value.accountChoice === NEW ? (
        <Card>
          <Field label="שם החשבון" value={value.newName} onChangeText={(t) => onChange({ newName: t })} />
          <Text style={styles.label}>של מי</Text>
          <Chips
            options={[{ id: JOINT, label: 'משותף' }, ...members.map((m) => ({ id: m.user_id, label: m.display_name }))]}
            value={value.owner}
            onChange={(id) => onChange({ owner: id })}
          />
        </Card>
      ) : null}
    </>
  );
}

/** What the AI found, in one sentence, with "yes" and "no, fix it". Nothing is saved before "yes". */
function ConfirmCard({
  sentence,
  warning,
  fixing,
  onYes,
  onFix,
  children,
}: {
  sentence: string;
  warning: string | null;
  fixing: boolean;
  onYes: () => void;
  onFix: () => void;
  /** A question to answer before "yes" (a mortgage's apartment). */
  children?: React.ReactNode;
}) {
  return (
    <Card style={{ gap: 12, backgroundColor: colors.primarySoft, borderColor: colors.primarySoft }}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
        <Ionicons name="scan-outline" size={22} color={colors.primary} style={{ marginTop: 2 }} />
        <PrivateText style={{ flex: 1, fontSize: 17, lineHeight: 25, fontWeight: '600' }}>{sentence}</PrivateText>
      </View>
      {warning ? <Text style={{ color: colors.warning, fontSize: 14 }}>{warning}</Text> : null}
      {children}
      {fixing ? null : (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Button title="כן, לשמור" onPress={onYes} />
          </View>
          <View style={{ flex: 1 }}>
            <Button title="לא, לתקן" variant="secondary" onPress={onFix} />
          </View>
        </View>
      )}
    </Card>
  );
}

function Notice({ tone, children }: { tone: 'warning'; children: string }) {
  return (
    <Card style={[styles.row, { gap: 8, justifyContent: 'flex-start', borderColor: colors.warnBorder, backgroundColor: colors.warnBg }] as never}>
      <Ionicons name={tone} size={20} color={colors.warning} />
      <Text style={{ flex: 1 }}>{children}</Text>
    </Card>
  );
}


const MODES: { id: Mode; label: string; hint: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'save', label: 'לשמור בחשבונות', hint: 'הנתונים נכנסים לחשבון ומתעדכנים באפליקציה', icon: 'cloud-upload-outline' },
  { id: 'analyze', label: 'רק לתובנות', hint: 'ניתוח AI על הקובץ, בלי לשמור כלום', icon: 'bulb-outline' },
];

/** What happens to the uploaded file: a dropdown, with an explanation of "insights only" behind the "!" icon. */
function ModePicker({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState(false);
  const current = MODES.find((m) => m.id === mode)!;

  const infoButton = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="מה זה רק לתובנות?"
      onPress={() => setInfo(true)}
      hitSlop={10}
      style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}
    >
      <Ionicons name="alert-circle-outline" size={18} color={colors.warning} />
    </Pressable>
  );

  return (
    <View style={{ gap: 6 }}>
      <Text style={[styles.label, { color: colors.muted }]}>מה לעשות עם הקובץ?</Text>
      <View style={{ borderWidth: 1, borderColor: open ? colors.primary : colors.border, borderRadius: 12, backgroundColor: colors.card, overflow: 'hidden' }}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={`מה לעשות עם הקובץ: ${current.label}`}
          onPress={() => setOpen(!open)}
          style={({ pressed }) => [styles.row, { paddingHorizontal: 14, paddingVertical: 12, gap: 10, backgroundColor: pressed ? colors.subtle : colors.card }]}
        >
          <Ionicons name={current.icon} size={20} color={colors.primary} />
          <Text style={{ fontWeight: '700' }}>{current.label}</Text>
          {current.id === 'analyze' ? infoButton : null}
          <View style={{ flex: 1 }} />
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} />
        </Pressable>
        {open
          ? MODES.map((m) => {
              const selected = m.id === mode;
              return (
                <Pressable
                  key={m.id}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  onPress={() => {
                    onChange(m.id);
                    setOpen(false);
                  }}
                  style={({ pressed }) => [
                    styles.row,
                    { paddingHorizontal: 14, paddingVertical: 11, gap: 10, borderTopWidth: 1, borderTopColor: colors.border },
                    { backgroundColor: pressed ? colors.subtle : selected ? colors.primarySoft : colors.card },
                  ]}
                >
                  <Ionicons name={m.icon} size={20} color={selected ? colors.primary : colors.muted} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={{ fontWeight: selected ? '700' : '500' }}>{m.label}</Text>
                      {m.id === 'analyze' ? infoButton : null}
                    </View>
                    <Text style={{ fontSize: 12, color: colors.muted }}>{m.hint}</Text>
                  </View>
                  {selected ? <Ionicons name="checkmark" size={18} color={colors.primary} /> : null}
                </Pressable>
              );
            })
          : null}
      </View>

      <AppModal visible={info} transparent animationType="fade" onRequestClose={() => setInfo(false)}>
        <Pressable
          accessibilityLabel="סגירה"
          onPress={() => setInfo(false)}
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 }}
        >
          {/* Tapping inside the card doesn't close it. */}
          <Pressable onPress={() => {}} style={{ backgroundColor: colors.card, borderRadius: 16, padding: 18, gap: 12, maxWidth: 420, width: '100%', alignSelf: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="bulb-outline" size={20} color={colors.primary} />
              <Text style={{ fontSize: 17, fontWeight: '800', flex: 1 }}>מה זה "רק לתובנות"?</Text>
            </View>
            {[
              ['eye-off-outline', 'הקובץ לא נשמר באפליקציה ולא משויך לאף אחד.'],
              ['wallet-outline', 'החשבונות, היתרות והשווי הנקי לא משתנים.'],
              ['bulb-outline', 'מקבלים תובנות והמלצות על הקובץ: מה טוב ומה כדאי לשפר.'],
              ['shield-checkmark-outline', 'ב-Excel התנועות נשארות בטלפון. ל-AI נשלח רק סיכום, ומספרים ארוכים מוסתרים.'],
              ['swap-horizontal-outline', 'אהבתם? אפשר לשמור את הקובץ בחשבונות מתוך מסך התובנות.'],
            ].map(([icon, text]) => (
              <View key={text} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                <Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={18} color={colors.muted} style={{ marginTop: 1 }} />
                <Text style={{ flex: 1, fontSize: 14, lineHeight: 20, color: colors.secondaryText }}>{text}</Text>
              </View>
            ))}
            <Button title="הבנתי" onPress={() => setInfo(false)} />
          </Pressable>
        </Pressable>
      </AppModal>
    </View>
  );
}

/** The spreadsheet holds a report (e.g. investment holdings), not bank / card transactions. */
/** A "הר הביטוח" file: handled by the insurance import (app/insurance/import.tsx). */
class IsInsuranceFile extends Error {
  constructor(
    readonly fileName: string,
    readonly rows: string[][],
  ) {
    super('זה קובץ מהר הביטוח.');
  }
}

class SheetIsReport extends Error {
  constructor() {
    super('זה דוח אחזקות ולא קובץ תנועות.');
  }
}
