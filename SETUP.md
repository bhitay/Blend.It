# הקמה, שלב אחרי שלב

זמן כולל: כ-30 דקות. סמנו ✅ על כל צעד שבוצע.

## א. מסד הנתונים: Supabase (כ-10 דקות)

1. נרשמים: https://supabase.com/dashboard/sign-up (הכי פשוט: **Continue with GitHub**).
2. יוצרים פרויקט: https://supabase.com/dashboard/new
   - **Name:** `blendit`
   - **Database Password:** לוחצים Generate ושומרים במקום בטוח. לא צריך לשלוח אותה לאף אחד.
   - **Region:** `Central EU (Frankfurt)`
   - **Create new project**, ומחכים כדקה עד שהפרויקט מוכן.
3. מריצים את סכמת הנתונים:
   - פותחים את הקובץ: https://github.com/bhitay/Blend.It/blob/main/supabase/migrations/0001_init.sql, לוחצים על כפתור ה**העתקה** (Copy raw file) שבצד ימין למעלה.
   - ב-Supabase: בתפריט הצד **SQL Editor**, ואז **New query**. מדביקים ולוחצים **Run**.
   - צריך להופיע: `Success. No rows returned`.
4. מבטלים אימות במייל (רק שניכם משתמשים):
   **Authentication → Sign In / Providers → Email**, מכבים את **Confirm email**, ולוחצים **Save**.
5. מעתיקים שני ערכים לפתק, נשתמש בהם בצעד ג:
   - **Project URL**: ב-**Project Settings → Data API**. מעתיקים רק עד `.supabase.co`, בלי `/rest/v1/` בסוף (נראה כמו `https://abcd1234.supabase.co`).
   - **Publishable key**: ב-**Project Settings → API Keys** (מתחיל ב-`sb_publishable_`)

## ב. העברת הקוד לענף הראשי (main)

Vercel מפרסם את הענף `main` כאתר הקבוע. הקוד נמצא כרגע בענף עבודה.

1. כותבים לי בצ'אט **"תפתח PR"**, ואני שולח קישור.
2. בקישור לוחצים **Merge pull request**, ואז **Confirm merge**.

## ג. פרסום האפליקציה: Vercel (כ-10 דקות)

1. נרשמים: https://vercel.com/signup. בוחרים **Hobby** (חינם), ואז **Continue with GitHub**.
2. מייבאים את הפרויקט: https://vercel.com/new
   - ליד **Blend.It** לוחצים **Import**.
   - אם הפרויקט לא מופיע: **Adjust GitHub App Permissions**, ומאשרים גישה לפרויקט `Blend.It`.
3. בהגדרות שלפני הפרסום:
   - **Root Directory:** לוחצים **Edit**, בוחרים את התיקייה `app`, ואז **Continue**.
   - **Framework Preset:** `Other`. שאר ההגדרות כבר בקובץ `app/vercel.json`.
   - **Environment Variables:** מוסיפים שני משתנים, עם הערכים מצעד א.5:

     | Key | Value |
     |---|---|
     | `EXPO_PUBLIC_SUPABASE_URL` | ה-Project URL |
     | `EXPO_PUBLIC_SUPABASE_KEY` | ה-Publishable key |

4. לוחצים **Deploy** ומחכים 2–3 דקות. בסוף מקבלים כתובת, למשל `https://blend-it.vercel.app`.

## ד. התקנה באייפון (שניכם)

1. פותחים את הכתובת מצעד ג.4 **בספארי**. בכרום זה לא עובד.
2. לוחצים על כפתור השיתוף (ריבוע עם חץ למעלה), ואז **הוספה למסך הבית**, ואז **הוספה**.
3. פותחים את BlendIt ממסך הבית.
4. **אתה:** **הרשמה**, ואז **יצירת משק בית**. ב**תפריט ← הגדרות ← הוספת חבר**, לוחצים **יצירת קוד הזמנה**, ואז **שליחת הקוד** לאשתך. הקוד תקף ל-15 דקות ועובד פעם אחת.
5. **אשתך:** מתקינה באותה דרך (צעדים 1–3), נרשמת, בוחרת **הצטרפות עם קוד** ומזינה את הקוד.
6. **אתה:** הבקשה שלה מופיעה במסך הסקירה. בודקים שהאימייל שלה, ומאשרים.
7. מוסיפים חשבונות ויתרות דרך **חשבונות**, ואז **+**.

## ה. ייבוא דוחות וניתוח עם AI (כ-10 דקות, פעם אחת)

האפליקציה משתמשת ב-Claude כדי לזהות את מבנה הקבצים, לקרוא דוחות PDF ולסווג הוצאות. בשביל זה צריך מפתח API של Anthropic.

1. **מפתח API:**
   - נרשמים ב-https://platform.claude.com.
   - ב-**Billing** מוסיפים קרדיט. 5$ יספיקו לחודשים רבים.
   - ב-**API Keys** לוחצים **Create Key** ומעתיקים את המפתח (מתחיל ב-`sk-ant-`).
2. **Vercel:** ב-**Settings ← Environment Variables** מוסיפים:

   | Key | Value |
   |---|---|
   | `ANTHROPIC_API_KEY` | המפתח מצעד 1 |

   - כאן **מותר ורצוי** לסמן **Sensitive**. המפתח נשמר רק בשרת ולא מגיע לטלפון.
   - אחר כך: **Deployments**, ליד הפרסום העליון **⋯**, ואז **Redeploy**.
3. **Supabase:** ב-**SQL Editor** מריצים את
   [`supabase/migrations/0002_imports.sql`](https://github.com/bhitay/Blend.It/blob/main/supabase/migrations/0002_imports.sql),
   באותה דרך כמו בצעד א.3.

### מה נשלח ל-Claude

| מה | מה נשלח |
|---|---|
| קובץ Excel | רק **40 השורות הראשונות**, כדי לזהות את העמודות. כל שאר השורות מעובדות בטלפון. |
| סיווג הוצאות | רק **שמות בתי העסק**, בלי סכומים ובלי מספרי חשבון. כל בית עסק נשלח פעם אחת בלבד. |
| דוח PDF | הדוח כולו, כי צריך לקרוא ממנו את המספרים. |
| דוח ב-Excel (למשל אחזקות בתיק השקעות) | הטבלה כולה (עד 400 שורות בכל גיליון), כמו דוח PDF. |
| תובנות AI על חשבון שמור | מה שנשמר באפליקציה: סוג החשבון והחברה, הנתונים מהדוח האחרון, היתרה בכל חודש, ובעו"ש ואשראי סיכום הוצאות של 6 חודשים (כמו ב"רק לתובנות"). **בלי שם החשבון ובלי מספרי חשבון.** |

הבקשות עוברות דרך השרת שלכם ב-Vercel. לפי המדיניות של Anthropic, נתונים שנשלחים דרך ה-API לא משמשים לאימון מודלים.

**עלות משוערת:** פחות מ-1–2$ בחודש.

## ו. אבטחה (כ-10 דקות, פעם אחת)

1. **Supabase:** ב-**SQL Editor** מריצים, לפי הסדר:
   - [`supabase/migrations/0003_security.sql`](https://github.com/bhitay/Blend.It/blob/main/supabase/migrations/0003_security.sql)
   - [`supabase/migrations/0004_join_requests.sql`](https://github.com/bhitay/Blend.It/blob/main/supabase/migrations/0004_join_requests.sql): הצטרפות למשק הבית רק באישור המנהל.
   - [`supabase/migrations/0005_one_time_invites.sql`](https://github.com/bhitay/Blend.It/blob/main/supabase/migrations/0005_one_time_invites.sql): קוד הזמנה חד-פעמי ל-15 דקות, במקום קוד קבוע.
   - [`supabase/migrations/0006_remove_member.sql`](https://github.com/bhitay/Blend.It/blob/main/supabase/migrations/0006_remove_member.sql): המנהל יכול להסיר חבר.
   - [`supabase/migrations/0007_member_colors.sql`](https://github.com/bhitay/Blend.It/blob/main/supabase/migrations/0007_member_colors.sql): צבע לכל בן משפחה, וחסימה של חבר שמנסה לשנות לעצמו תפקיד.
   - [`supabase/migrations/0008_product_catalog.sql`](https://github.com/bhitay/Blend.It/blob/main/supabase/migrations/0008_product_catalog.sql): כותרת לכל מוצר (ביטוח מנהלים, גמל להשקעה, חיסכון לכל ילד, RSU, קריפטו), והסתרת כותרות לא רלוונטיות.
   - [`supabase/migrations/0010_account_insights.sql`](https://github.com/bhitay/Blend.It/blob/main/supabase/migrations/0010_account_insights.sql): שמירת "תובנות AI" בדף של כל חשבון.
   - [`supabase/migrations/0011_hardening.sql`](https://github.com/bhitay/Blend.It/blob/main/supabase/migrations/0011_hardening.sql): תקרה יומית לכל האפליקציה על קריאות AI ומיילים לדוגמה, ובדיקה שרשומת העלאה מצביעה רק על חשבון של אותו משק בית.
   - [`supabase/migrations/0012_insurance.sql`](https://github.com/bhitay/Blend.It/blob/main/supabase/migrations/0012_insurance.sql): ביטוחים: טבלת הפוליסות של המשפחה (בלי מספרי זהות ופוליסה), ויומן תזכורות החידוש במייל.
   - [`supabase/migrations/0013_cashflow_and_plans.sql`](https://github.com/bhitay/Blend.It/blob/main/supabase/migrations/0013_cashflow_and_plans.sql): תזרים ותכניות לעתיד: הכנסות קבועות (משכורת, ביטוח לאומי, שכירות), חודש שהיה שונה או מהתלוש (רק נטו וברוטו), ותכניות לעתיד.
   - [`supabase/migrations/0014_close_helper_functions.sql`](https://github.com/bhitay/Blend.It/blob/main/supabase/migrations/0014_close_helper_functions.sql): אבטחה: שלוש פונקציות עזר שעוד היה אפשר לקרוא להן בלי להתחבר, נסגרות לגולשים לא מחוברים. גם פונקציות חדשות לא ייפתחו להם מעצמן.
   - [`supabase/migrations/0015_signup_notices.sql`](https://github.com/bhitay/Blend.It/blob/main/supabase/migrations/0015_signup_notices.sql): הרשמה פתוחה: רישום של המשתמשים החדשים שכבר נשלח עליהם מייל למנהל, כדי שיישלח מייל אחד בלבד לכל משתמש.
   - [`supabase/migrations/0016_household_merge.sql`](https://github.com/bhitay/Blend.It/blob/main/supabase/migrations/0016_household_merge.sql): מיזוג שני משקי בית, שלב 1 (השרת בלבד, עוד בלי מסכים). חוסם גם הצטרפות של מי שכבר יש לו משק בית עם נתונים.
   - [`supabase/migrations/0017_merge_notices.sql`](https://github.com/bhitay/Blend.It/blob/main/supabase/migrations/0017_merge_notices.sql): מיזוג משקי בית, שלב 2: המסכים והמיילים. כל מייל על מיזוג נשלח פעם אחת.
   - [`supabase/migrations/0018_merge_items.sql`](https://github.com/bhitay/Blend.It/blob/main/supabase/migrations/0018_merge_items.sql): מיזוג משקי בית: רשימה מפורטת של מה שעובר (סוג ושם, בלי סכומים).
   - [`supabase/migrations/0019_merge_undo.sql`](https://github.com/bhitay/Blend.It/blob/main/supabase/migrations/0019_merge_undo.sql): מיזוג משקי בית, שלב 3: ביטול בתוך 7 ימים, וניקוי הגיבויים אחרי 7 ימים (בעבודה היומית).
   - [`supabase/migrations/0020_personal_colors_reminder_lead.sql`](https://github.com/bhitay/Blend.It/blob/main/supabase/migrations/0020_personal_colors_reminder_lead.sql): צבעים אישיים לבני המשפחה (כל אחד רואה את מה שהוא בחר), ו"מתי להזכיר" לכל סוג דוח.
   - [`supabase/migrations/0021_function_search_path.sql`](https://github.com/bhitay/Blend.It/blob/main/supabase/migrations/0021_function_search_path.sql): נתיב חיפוש קבוע לפונקציה שמעדכנת את תאריך השינוי (אזהרה מיועץ האבטחה של Supabase). בלי שינוי בהתנהגות.
   - [`supabase/migrations/0022_admin_last_activity.sql`](https://github.com/bhitay/Blend.It/blob/main/supabase/migrations/0022_admin_last_activity.sql): "פעילות אחרונה" במסך הניהול. פונקציה שקוראת רק את זמן הפעילות האחרון של כל משתמש, ורק השרת יכול להפעיל אותה. בלעדיה המסך עובד, עם התאריך הפחות מדויק.
2. **הרשמה עם קוד אימות במייל** (פעם אחת, ב-Supabase):
   - **Authentication ← Sign In / Providers:** להדליק את **Allow new users to sign up**. ב-**Email** להדליק את **Confirm email**, לקבוע **Minimum password length** ל-8 ו-**Password Requirements** ל-No required characters, ו-**Email OTP Expiration** ל-600 (עשר דקות). ללחוץ **Save**.
   - **Authentication ← Emails ← Templates ← Confirm signup:** להחליף את הגוף בטקסט עם הקוד, למשל: `<p>קוד האימות שלך ל-BlendIt: <b>{{ .Token }}</b></p><p>הקוד תקף לעשר דקות. אם לא נרשמת, אפשר להתעלם מהמייל.</p>`. נושא: `קוד האימות שלך ל-BlendIt`.
   - **Authentication ← Emails ← SMTP Settings:** להדליק **Enable Custom SMTP**. בלי זה Supabase שולח רק לחברי הצוות, ורק כמה מיילים בשעה. Host `smtp.gmail.com`, Port `465`, Username כתובת ה-Gmail (כמו `GMAIL_USER`), Password סיסמת האפליקציה של Google (כמו `GMAIL_APP_PASSWORD`, מזינים רק שם), Sender name `BlendIt`.
   - **Authentication ← Rate Limits:** לבדוק שיש הגבלה, למשל 30 מיילים בשעה, וההגבלות של הרשמה ואימות לכל כתובת IP.
   - **Vercel ← Settings ← Environment Variables:** להוסיף `ADMIN_NOTIFY_MAIL` עם הכתובת שאליה יגיע מייל על כל משתמש חדש. אחר כך **Redeploy**.
   - משתמש חדש מקבל משק בית ריק משלו. הוא מצטרף למשפחה רק עם קוד הזמנה חד-פעמי, ובאישור המנהל.
3. **אימות דו-שלבי באפליקציה:** **תפריט (שלושת הפסים) ← הגדרות ← אבטחה ← אימות דו-שלבי ← הפעלה**. סורקים את הקוד באפליקציית אימות ומזינים את הקוד שמופיע. כל אחד מכם בנפרד.
4. **אימות דו-שלבי בחשבונות:** GitHub, Supabase, Vercel, Anthropic והמייל.

5. **כניסה עם Face ID (Passkeys):** ב-Supabase, **Authentication ← Passkeys** ← מפעילים. ב-**Relying Party ID** מזינים את הדומיין של האפליקציה (למשל `blend-it.vercel.app`), וב-**Origins** את הכתובת המלאה (`https://blend-it.vercel.app`). אחר כך באפליקציה: **תפריט ← הגדרות ← Face ID**.

הפירוט המלא: [SECURITY.md](SECURITY.md).

## ז. תזכורות במייל על דוחות חדשים (כ-15 דקות, פעם אחת, לא חובה)

כשמגיע זמן להעלות דוח (למשל דוח רבעוני של קרן הפנסיה), האפליקציה שולחת מייל עם שם החשבון, איזה דוח חסר וקישור ישיר להעלאה. מייל אחד ביום שהדוח זמין, ואחר כך תזכורת פעם בשבוע עד שמעלים. במייל אין סכומים.

1. **Supabase:** ב-**SQL Editor** מריצים את
   [`supabase/migrations/0009_email_reminders.sql`](https://github.com/bhitay/Blend.It/blob/main/supabase/migrations/0009_email_reminders.sql).
   אפשר להריץ אותו יותר מפעם אחת. בלעדיו גם הגדרת התדירות לפי סוג חשבון לא תישמר.
2. **סיסמת אפליקציה ב-Gmail** (המיילים יוצאים מחשבון ה-Gmail שלך, חינם, עד 500 ביום):
   - צריך שאימות דו-שלבי יהיה פעיל בחשבון Google.
   - נכנסים ל-https://myaccount.google.com/apppasswords (או: חשבון Google ← אבטחה ← "סיסמאות לאפליקציות").
   - בשם האפליקציה כותבים `BlendIt` ולוחצים **יצירה**. מופיעה סיסמה בת 16 אותיות. מעתיקים אותה ישר ל-Vercel (צעד 4). היא לא תוצג שוב.
   - זו **לא** הסיסמה של החשבון. היא מאפשרת רק שליחה וקריאה של מייל, ואפשר למחוק אותה בכל רגע באותו מסך (ואז המיילים פשוט מפסיקים).
3. **Supabase, מפתח השרת:** **Project Settings ← API Keys**, ומעתיקים את ה-**secret key** (או `service_role`). הוא נותן גישה מלאה למסד הנתונים, ולכן הוא נכנס **רק** ל-Vercel ומסומן Sensitive. לא שולחים אותו לאף אחד ולא מדביקים אותו בצ'אט.
4. **Vercel:** ב-**Settings ← Environment Variables** מוסיפים (כולם **Sensitive**):

   | Key | Value |
   |---|---|
   | `GMAIL_USER` | כתובת ה-Gmail שממנה יוצאים המיילים |
   | `GMAIL_APP_PASSWORD` | סיסמת האפליקציה מצעד 2 (אפשר עם הרווחים או בלי) |
   | `SUPABASE_SERVICE_ROLE_KEY` | מפתח השרת מצעד 3 |
   | `CRON_SECRET` | מחרוזת אקראית ארוכה (לפחות 32 תווים). Vercel שולח אותה כשהוא מפעיל את הבדיקה היומית, וכך אף אחד אחר לא יכול להפעיל אותה |
   | `APP_URL` (לא חובה) | כתובת האפליקציה לקישורים במייל, אם היא לא הכתובת הראשית של הפרויקט ב-Vercel |

   (אם בעתיד יהיה לכם דומיין: אפשר לשלוח דרך Resend במקום, עם `RESEND_API_KEY` ו-`EMAIL_FROM`, ולמחוק את שני משתני ה-Gmail.)

   - אחר כך: **Deployments ← ⋯ ← Redeploy**.
   - הבדיקה היומית רצה ב-05:00 UTC (בערך 7–8 בבוקר). רואים אותה ב-Vercel תחת **Settings ← Cron Jobs**.
5. **באפליקציה:** **הגדרות ← התראות במייל**, מדליקים, ולוחצים **שליחת מייל לדוגמה** כדי לוודא שזה עובד. כל אחד מכם מדליק לעצמו.

**תדירות לפי סוג חשבון:** ב**תפריט ← הגדרות ← תדירות דוחות לפי סוג חשבון** בוחרים לכל סוג חודשי / רבעוני / שנתי / בלי תזכורת. ההגדרה משותפת למשק הבית, וקובעת גם את ההתראה באפליקציה. הגדרה שנבחרה בעריכת חשבון מסוים גוברת עליה.

## ח. שימוש חודשי

ב-1 לכל חודש מגיעה תזכורת ביומן Google, ופעם ברבעון תזכורת לדוחות פנסיה והשתלמות.

1. מורידים מכל אתר "ייצוא לאקסל" של החודש הקודם, או PDF של דוח.
2. באפליקציה: לשונית **ייבוא ותובנות**, ואז **העלאת קובץ**.
3. מאשרים לאיזה חשבון לשייך. בפעם הראשונה האפליקציה מציעה ליצור חשבון חדש.
4. התוצאות מופיעות באותה לשונית, תחת **התובנות שלכם**.
   - אם הוצאה סווגה לא נכון: נכנסים לחשבון, לוחצים על התנועה ובוחרים קטגוריה.
   - האפליקציה זוכרת את התיקון לכל התנועות מאותו בית עסק.
5. רוצים רק לבדוק קובץ, בלי להכניס אותו? בוחרים **רק תובנות, בלי לשמור** לפני ההעלאה. מקבלים תובנות והמלצות AI, ושום דבר לא נשמר.
