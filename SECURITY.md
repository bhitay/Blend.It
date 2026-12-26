# אבטחת מידע ב-BlendIt

## מה קורה לקובץ שמעלים

**הקובץ עצמו לא נשמר בשום מקום.** הוא נקרא בזיכרון של הטלפון, מעובד, וזהו.

| | Excel מהבנק או מהאשראי | דוח (PDF או Excel) של פנסיה, השתלמות, תיק השקעות או משכנתא |
|---|---|---|
| **נשאר בטלפון** | **שורות הכותרת שמעל הטבלה** (שם, ת"ז, כתובת, טלפון, מספר חשבון). הטלפון מזהה לבד איפה מתחילה הטבלה, ושולף מהכותרת רק את 4 הספרות האחרונות של החשבון. | — |
| **נשלח ל-Claude** | עד 40 שורות מהטבלה עצמה, כדי לזהות את העמודות. **מספרים ארוכים מוסתרים** (ת"ז, חשבון, כרטיס, פוליסה, טלפון), ונשארות 4 ספרות אחרונות. | הקובץ כולו (ב-Excel: עד 400 שורות בכל גיליון), כי צריך לקרוא ממנו את המספרים. אם יש בו ת"ז או כתובת, גם הם נשלחים. |
| **לסיווג** | רק תיאורי התנועות, מוסתרים כמו למעלה, בלי סכומים. | — |
| **נשמר ב-Supabase** | תאריך, סכום ותיאור של כל תנועה. **התיאור נשמר מוסתר**, למשל "העברה לדנה כהן ח-ן •••8901". 4 ספרות אחרונות של החשבון. שם הקובץ. | המספרים מהדוח: צבירה, הפקדה, תשואה, דמי ניהול (גם הממוצע בקופה), מועד נזילות. עובדות על המוצר, למשל "לא נקבעו מוטבים". 4 ספרות אחרונות. |
| **לא נשמר** | הקובץ, שם, ת"ז, כתובת, מספר חשבון מלא | הקובץ, שם, ת"ז, מספר חשבון מלא, מעסיק, שכר, פרטי סוכן |

**איך זה נאכף בדוחות (PDF או Excel):**
- **הוראה מפורשת ל-Claude:** לא להעתיק פרטים אישיים לשום שדה.
- **רשת ביטחון בשרת:** אם Claude לא ציית, השרת מסתיר מספרים ארוכים ומוחק כל משפט שמזכיר שכר, מעסיק, סוכן, ת"ז או טלפון. זה קורה לפני שהתשובה מגיעה לטלפון או נשמרת.
- **נבדק על דוח אמיתי** של קרן השתלמות: אחרי השמירה, חיפוש של כל הפרטים המזהים בכל טבלאות מסד הנתונים החזיר 0 תוצאות.

**מה כן נשמר:** שמות של אנשים שמופיעים בתיאור של העברה (למשל "העברה לדנה כהן"), כמו שהם מופיעים בדף הבנק.

### קובץ מהר הביטוח

**לא נשלח לשום מקום.** הטלפון מזהה את הקובץ לבד (גם כשמעלים אותו בלשונית הייבוא), וקורא אותו בעצמו, בלי Claude.
- **נשמר ב-Supabase:** סוג הביטוח, החברה, שם המוצר, הפרמיה, תאריך התחלה ותאריך חידוש, ושל מי הביטוח (בן משפחה או שם שהקלדתם).
- **לא נשמר ולא נשלח:** תעודת זהות ומספר פוליסה. בזמן הייבוא מוצגות רק 3 הספרות האחרונות של ת"ז, כדי שתגידו של מי כל ביטוח.
- **התובנות** (כפל ביטוח, פרמיה שעלתה, חידוש קרוב) מחושבות בטלפון, בלי AI.
- **מייל חידוש:** סוג הביטוח, החברה ותאריך החידוש. בלי סכומים.

### "רק תובנות, בלי לשמור"

בלשונית **ייבוא ותובנות** אפשר להעלות קובץ רק כדי לקבל תובנות והמלצות. **שום דבר מהקובץ לא נכתב למסד הנתונים**, והקובץ לא משויך לאף אחד:
- **Excel:** התנועות נקראות בטלפון ונשארות בו. ל-Claude נשלחים רק שורות הטבלה לזיהוי העמודות ותיאורי בתי העסק לסיווג, מוסתרים כמו למעלה. לתובנות נשלח **סיכום** שהטלפון חישב: סכומים לפי קטגוריה, בתי העסק הגדולים, החיובים הגדולים והחוזרים. התנועות עצמן לא נשלחות.
- **PDF:** הקובץ נשלח ל-Claude כמו בייבוא רגיל. התשובה מוצגת פעם אחת על המסך, ולא נשמרת בשום מקום.
- בסיווג אין שמירת כללים לבית העסק (בייבוא רגיל הסיווג נשמר כדי ללמוד מתיקונים).

לפי המדיניות של Anthropic, נתונים שנשלחים דרך ה-API לא משמשים לאימון, ונשמרים לתקופה מוגבלת. כדאי לוודא את זה במדיניות העדכנית שלהם.

## איך הנתונים מוגנים

- **הצפנה:** Supabase מצפינים את הנתונים בשמירה, והתעבורה עוברת ב-HTTPS.
- **הרשאות בכל טבלה (Row Level Security):** משתמש רואה רק את משק הבית שלו. האכיפה במסד הנתונים עצמו, לא באפליקציה.
- **אימות דו-שלבי:** מי שמפעיל אותו לא יקבל שום נתון, עד שההתחברות עוברת את הקוד. גם זה נאכף במסד הנתונים, כך שאי אפשר לעקוף אותו דרך האפליקציה.
- **הוספת חבר בשלוש שכבות:**
  1. **קוד חד-פעמי:** אין קוד קבוע. מנהל משק הבית לוחץ **הוספת חבר**, ונוצר קוד אקראי בן 12 תווים שתקף ל-**15 דקות**. אפשר לבטל אותו בכל רגע.
  2. **שימוש אחד:** ברגע שמישהו מזין את הקוד, הוא נשרף. מי שראה אותו אחר כך לא יכול להשתמש בו.
  3. **אישור המנהל:** הזנת הקוד יוצרת רק בקשה. המנהל רואה את השם והאימייל, ומאשר או דוחה. עד האישור המבקש לא רואה שום נתון.
  - הכל נאכף במסד הנתונים.
- **משק בית סגור:** עד 2 חברים. כשמשק הבית מלא אי אפשר ליצור קוד, ובקשות פתוחות נדחות.
- **הסרת חבר:** רק המנהל יכול, ב**תפריט ← הגדרות ← משק הבית ← הסרה**. הגישה נחסמת מיד, כי כל שאילתה בודקת חברות במשק הבית. החשבונות וההיסטוריה של מי שהוסר נשארים במשק הבית. את המנהל עצמו אי אפשר להסיר.
- **תפקידים:** חבר לא יכול להפוך את עצמו למנהל. ברשומת החבר אפשר לעדכן רק את השם והצבע. הצבע של חבר אחר משתנה רק בידי המנהל.
- **השרת שמדבר עם Claude:**
  - משרת רק חברי משק בית, עד 100 קריאות ליום למשתמש, ועד 300 ביום לכל האפליקציה יחד. גם אם זר הצליח להירשם, הכי הרבה שהוא יכול זה לנצל את המכסה של יום אחד. הוא לא יכול להגדיל את החשבון ב-Anthropic, ולא לשלוח הרבה מיילים דרך ה-Gmail שלכם.
  - מפתח ה-API נשמר רק בשרת.
  - תוכן הקבצים לא נכתב ללוגים.
  - בשגיאה הדפדפן מקבל הודעה קצרה. הפרטים הטכניים נשמרים רק בלוג של השרת.
- **תזכורות במייל:**
  - במייל יש רק שמות חשבונות, איזה דוח חסר וקישור לאפליקציה. **אין סכומים** ואין מספרי חשבון. כדי לראות משהו צריך להתחבר כרגיל.
  - כל אחד מדליק ומכבה רק לעצמו. גם המנהל לא יכול להדליק מיילים לחבר אחר.
  - הבדיקה היומית רצה בשרת ב-Vercel עם מפתח השרת של Supabase, שנשמר רק שם. אפשר להפעיל אותה רק עם `CRON_SECRET`. בתגובה ובלוגים יש רק מספרים (כמה נשלחו), בלי כתובות ושמות.
  - הטבלה שזוכרת אילו תזכורות נשלחו (`reminder_log`) סגורה לגמרי למשתמשי האפליקציה.
  - המיילים יוצאים מ-Gmail עם **סיסמת אפליקציה**, לא עם הסיסמה של החשבון. היא שמורה רק ב-Vercel, ואפשר לבטל אותה בכל רגע ב-myaccount.google.com/apppasswords.
  - "מייל לדוגמה" נשלח רק לכתובת של מי שלחץ, ונספר במכסה היומית.
- **תובנות AI על חשבון:** התובנות האחרונות נשמרות (טבלת `account_insights`), כדי שלא יימחקו ביציאה מהאפליקציה. רק בני משק הבית רואים אותן, באותם כללים כמו החשבונות עצמם (כולל אימות דו-שלבי). מחיקת חשבון מוחקת גם את התובנות שלו.
- **כותרות אבטחה באתר** (`vercel.json`):
  - **Content-Security-Policy:** הדפדפן מריץ רק קוד מהאתר עצמו, ומתחבר רק לאתר ול-Supabase. גם אם מישהו יצליח להחדיר טקסט זדוני, הוא לא ירוץ ולא יוכל לשלוח נתונים החוצה.
  - **אסור להטמיע את האתר בתוך אתר אחר** (מונע הטעיית לחיצות).
  - **בלי Referrer:** כתובות מתוך האפליקציה לא נשלחות לאתרים אחרים.
  - **בלי גישה למצלמה, מיקרופון ומיקום.**
  - **HTTPS בלבד.**
  - **תשובות השרת לא נשמרות במטמון.**
- **אין סיסמאות לבנקים** בשום מקום.

## Face ID

שתי אפשרויות, ב**תפריט ← הגדרות ← Face ID**:

| אפשרות | מה עושה | איפה נבדק |
|---|---|---|
| **כניסה עם Face ID** (Passkey) | מתחברים עם Face ID במקום אימייל וסיסמה. iOS מציע אותה גם מעל המקלדת בשדה האימייל | **בשרת של Supabase** |
| **נעילת האפליקציה** | Face ID בכל פתיחה ובכל חזרה לאפליקציה. הבקשה עולה לבד, בלי ללחוץ על כפתור | במכשיר |

- **הנעילה מגינה על המסך,** למשל כשמישהו מחזיק את הטלפון הפתוח. היא מקבלת רק תשובה שאומרת שהמשתמש **זוהה** (Face ID או קוד הנעילה של הטלפון), ולא רק שמישהו לחץ. כדי לכבות אותה צריך Face ID.
- **כפתור העין** מציג ומסתיר סכומים בלי Face ID. סכום מוסתר מוצג כ-`*****`.
- **החלון עם "המשך":** את החלון של iOS לפני Face ID אי אפשר לעקוף מאתר. רק אפליקציה מה-App Store מקבלת Face ID ישיר.
- **התחברות עם סיסמה או עם Passkey** פותחת את הנעילה בלי לבקש Face ID שוב. שחזור התחברות שמורה בפתיחת האפליקציה **לא** פותח אותה.

### הגדרה חד-פעמית ב-Supabase (נדרש לכניסה עם Face ID)
1. **Authentication ← Passkeys**: מפעילים.
2. **Relying Party ID**: הדומיין של האפליקציה בלבד, בלי `https://` ובלי `/`. למשל `blend-it.vercel.app`.
3. **Relying Party Origins**: הכתובת המלאה, למשל `https://blend-it.vercel.app`.
4. שומרים. שינוי של ה-RP ID בעתיד מבטל Passkeys קיימים, וצריך לרשום אותם מחדש.

התכונה מסומנת אצל Supabase כ-Beta. אם הכניסה עם Face ID ניתנת כהתחברות שעוד לא עברה אימות דו-שלבי, האפליקציה תבקש את הקוד כרגיל. מסד הנתונים ממשיך לאכוף את זה.

## מה באחריותכם

1. **הרשמה פתוחה, עם הגנות:** ההרשמה דורשת קוד אימות שנשלח למייל. כל משתמש חדש מקבל משק בית ריק משלו, ונכנס למשפחה רק עם קוד הזמנה חד-פעמי ובאישור המנהל. על כל משתמש חדש נשלח מייל ל-`ADMIN_NOTIFY_MAIL`. ב-Supabase צריכות להיות פעילות הגבלות קצב (Authentication ← Rate Limits). מכסת ה-AI היומית חלה גם על משתמשים חדשים, לכל משתמש ולכל האפליקציה. משתמש לא מוכר מוחקים ב-Supabase ← Authentication ← Users. ההגדרות המלאות: SETUP.md, סעיף ו', שלב 2. כדי לסגור את ההרשמה שוב, מכבים את **Allow new users to sign up**.
2. **אימות דו-שלבי** בחשבונות GitHub, Supabase, Vercel, Anthropic ובמייל. מי שנכנס לאחד מהם יכול לעקוף את כל ההגנות.
3. **אימות דו-שלבי באפליקציה עצמה:** תפריט ← הגדרות ← אבטחה ← אימות דו-שלבי. לכל אחד מכם בנפרד.
4. **נעילת הטלפון** בקוד או ב-Face ID. האפליקציה זוכרת את ההתחברות.
5. **תקרת הוצאה ב-Anthropic:** Settings ← Limits.

## מדריך: אימות דו-שלבי בחשבונות

**למה זה חשוב:** מי שנכנס לאחד החשבונות האלה עוקף את כל ההגנות של האפליקציה. בגוגל אפשר לאפס סיסמאות של כל השאר. ב-GitHub אפשר לשנות את הקוד. ב-Supabase יש גישה ישירה לנתונים.

**לפני שמתחילים: לבחור אפליקציית אימות אחת ולהשתמש בה בכל החשבונות.**
- **"סיסמאות" (Passwords) המובנית באייפון:** הקודים מגובים ב-iCloud, ולכן לא הולכים לאיבוד אם מחליפים טלפון. **מומלץ.**
- **Google Authenticator:** להפעיל בה גיבוי לחשבון Google.

**בכל חשבון מקבלים קודי שחזור (Recovery codes).** לשמור אותם במקום בטוח מחוץ לטלפון: מנהל סיסמאות או דף מודפס במגירה. בלעדיהם, טלפון שאבד = חשבון נעול.

### 1. Gmail / Google (ראשון, כי שאר החשבונות מתאפסים דרכו)
1. https://myaccount.google.com/signinoptions/twosv ← **התחלה** (Get started).
2. מאמתים מספר טלפון ומפעילים.
3. באותו מסך מוסיפים **אפליקציית אימות** (Authenticator app) או **מפתח גישה** (Passkey). SMS בלבד חלש יותר.
4. **קודים לגיבוי** (Backup codes): יוצרים ושומרים.

### 2. GitHub (שני, כי Supabase ו-Vercel נפתחו דרכו)
1. https://github.com/settings/security ← **Enable two-factor authentication**.
2. סורקים את קוד ה-QR באפליקציית האימות ומזינים את הקוד.
3. **מורידים את קודי השחזור** (Download). GitHub לא ממשיך בלי השלב הזה.
4. מומלץ להוסיף גם **Passkey**: כניסה עם Face ID.

### 3. Supabase
1. https://supabase.com/dashboard/account/security ← **Multi-factor authentication** ← **Add new app**.
2. סורקים ומאמתים.
3. אם נכנסים ל-Supabase דרך GitHub, ההגנה העיקרית היא של GitHub. כדאי להפעיל גם כאן.

### 4. Vercel
1. https://vercel.com/account ← **Settings** ← **Authentication**. מחפשים **Two-Factor Authentication** ומפעילים.
2. סורקים, מאמתים ושומרים את קודי השחזור.
3. גם כאן, אם הכניסה היא דרך GitHub, GitHub מגן על החשבון.

### 5. Anthropic (platform.claude.com)
- **אם הכניסה היא עם Google או עם קישור במייל:** החשבון מוגן על ידי האימות הדו-שלבי של Google משלב 1. אין צורך בצעד נוסף.
- **אם בהגדרות החשבון יש אפשרות לאימות דו-שלבי:** להפעיל גם אותה.
- בכל מקרה, לוודא שהוגדרה **תקרת הוצאה**: Settings ← Limits.

> הכפתורים והקישורים באתרים האלה משתנים מדי פעם. אם משהו לא נמצא במקום, מחפשים בהגדרות **Security**, **Two-factor** או **Authentication**.

## בדיקת הפרדה בין משפחות (למפתחים)

[`supabase/tests/cross_household.sql`](supabase/tests/cross_household.sql) יוצר שתי משפחות בדיקה, ובודק בשם כל אחת מהן שהיא לא רואה ולא משנה אף שורה של המשפחה השנייה. הבדיקה עוברת על כל טבלה שהאפליקציה ועוזר הצ'אט קוראים ממנה. מי שלא מחובר לא רואה כלום. בסוף הכול מבוטל (rollback).

**רק על מסד נתונים מקומי או של בדיקות, לא על Supabase של הפרודקשן:** `psql <db> -v ON_ERROR_STOP=1 -f supabase/tests/cross_household.sql`. אם משהו דולף, הבדיקה נכשלת עם הודעה שמתחילה ב-`LEAK:`.

**מיזוג משקי בית** (מיגרציה 0016) נבדק בקובץ נפרד:

```
psql <db> -v ON_ERROR_STOP=1 -f supabase/tests/household_merge.sql
```

**מה הבדיקה מוודאת:**
- רק המנהל שמזמין ורק המנהל שמצטרף יכולים להתקדם. כל אחד מהם צריך התחברות מלפני פחות מ-10 דקות.
- הקוד עובד פעם אחת ונשמר רק כ-hash.
- זר לא יכול לאשר, לבטל או לראות מיזוג.
- משתמשי האפליקציה לא יכולים לקרוא את טבלת הגיבוי.
- אחרי המיזוג אף שורה לא אבדה, וחשבון משותף לא נספר פעמיים.
- משפחות אחרות לא רואות את משק הבית הממוזג.
- מי שיש לו משק בית עם נתונים לא יכול להצטרף למשק בית נוסף בקוד הזמנה.

גם פונקציית המיזוג עצמה בודקת, לפני שהיא מסיימת, שכל התנועות והיתרות עברו. אם חסר משהו, שום דבר לא משתנה.

### Undoing a household merge (0019)
- `undo_merge` is allowed only for the two sides of the merge, within 7 days, after a fresh sign-in and with the word "ביטול".
- It restores B's household from the backup, including anything deleted since the merge.
- Before committing, it checks that every account, transaction, balance, policy and income in the backup is in B's household again. Otherwise nothing changes.
  - Mutation check: with the account restore removed, the undo fails and rolls back.
- `finish_old_merges` (service role only, called by the daily job) deletes backups and B's old empty household after 7 days. App users can't call it (tested).

### Personal member colors (0020)
- `member_colors` holds the color each user picked for each family member. A user reads only their own rows (RLS `viewer_id = auth.uid()`), and there's no direct write access.
- Writes go only through `set_member_color`. It saves the caller's own choice, and only for a member of the caller's household.
- Tested in `supabase/tests/member_colors.sql` (local database, everything rolled back):
  - Each of two members sees only their own picks.
  - A direct insert is refused.
  - Picking a color for someone outside the household, or in another household, is refused.
  - `cross_household.sql` and `household_merge.sql` still pass.
- `households.report_lead_days` is a plain JSON object of numbers, updatable by members like `report_frequencies`. The app and the daily job ignore any value that isn't a whole number from -1 to 365.

### Function access review (0021)
- Supabase's security advisor showed two warnings, and a list of SECURITY DEFINER functions that signed-in users can call.
- `touch_updated_at` (the updated_at trigger) had no fixed `search_path`. 0021 sets it to empty: it only calls `now()`, a built-in, so nothing changes.
- **Signed-in users can call 20 SECURITY DEFINER functions.** Each one was reviewed. Each is either called by the app, or used inside the row-level rules.
  - The rules run as the user, so `is_household_member`, `is_household_owner` and `mfa_satisfied` need the grant. Revoking it would break every table.
  - Each function checks `auth.uid()`, and membership or ownership, before doing anything.
  - Nothing was revoked, because none is unused.
  - The internal helpers and the daily job's functions (`merge_summary`, `merge_invite_for`, `finish_old_merges`, `claim_merge_notice`, …) were already closed to app users.
- **Leaked password protection** (checking new passwords against known leaks) is a setting in Supabase Auth, not code. The app signs in with a password, so it applies. It's available on the Pro plan and up. Left for the owner to decide; nothing was changed in the dashboard.
- **Tested** in `supabase/tests/function_access.sql`, on a local database from all migrations, with everything rolled back:
  - Every function in `public` has a fixed `search_path`.
  - Visitors can't call any SECURITY DEFINER function.
  - Signed-in users can call exactly the 20 listed functions.
  - The trigger still updates `updated_at`.
  - Mutation checks:
    - With the `search_path` reset, the test fails on `touch_updated_at`.
    - With `finish_old_merges` granted to signed-in users, it fails on that function.
  - `cross_household.sql`, `household_merge.sql` and `member_colors.sql` still pass.
  - 0021 is safe to run twice.

### Admin screen (1.70)
- **Where:** "ניהול" in the ☰ menu. It lists every user's email, sign-up date and last sign-in, plus how many accounts their household has and how many files they uploaded. It shows no amounts, account names, file names or anything from inside the files.
- **Who is the admin is decided on the server only** (`api/admin.ts`, logic in `src/lib/admin.ts`):
  - the caller's token is verified with Supabase (`getUser`);
  - their email must match `ADMIN_NOTIFY_MAIL`, case-insensitive, and be confirmed;
  - if they turned on two-step verification, the token must be `aal2`.
- **Anyone else:** `users` returns 403, and the service-role read never runs. The app only asks the server whether to show the row (`me`). Opening `/admin` directly shows "אין הרשאה".
- **The read:**
  - service role, ids and dates only: `listUsers`, `household_members(household_id, user_id)`, `accounts(household_id)`, `imports(created_by)`;
  - the response has exactly six fields per user (tested).
- **No migration.** If `ADMIN_NOTIFY_MAIL` isn't set, nobody is the admin.
- **Tested** in `test/admin.test.ts`:
  - a regular user (like the debug user) gets `admin: false` and 403 on `users`, and the overview is never loaded;
  - no token or a bad token gets 401;
  - an unconfirmed email, or 2FA not passed, isn't the admin;
  - a look-alike address (`owner@example.com.evil`) isn't the admin.
- **End to end:** the row is missing for a regular user, `/admin` shows "אין הרשאה", and the admin sees the list with no ₪.

### Admin screen: last activity (1.71, migration 0022)
- **The change:** "כניסה אחרונה" became "פעילות אחרונה". `auth.users.last_sign_in_at` changes only on a fresh sign-in, so a user who keeps a saved session looked inactive.
- **What counts as activity:** the latest of sign-in, session refresh (`auth.sessions`, `auth.refresh_tokens`) and file upload.
- **`public.admin_last_activity()`:**
  - SECURITY DEFINER with `search_path = ''`;
  - returns only `user_id` and one time per user;
  - execute is revoked from public, anon and authenticated, and granted to `service_role` only.
- **Without the migration:** the server falls back to sign-in and uploads.
- **Tested** in `supabase/tests/function_access.sql`, on a local Postgres with all migrations:
  - visitors and signed-in users have no execute right, and a signed-in user calling it gets `insufficient_privilege`;
  - the service role can call it;
  - it returns the latest refresh time.
  - Mutation: granting it to authenticated makes the test fail.
- **Unit test:** the newest of the three times wins.
