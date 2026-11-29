/**
 * The measuring report's words: Hebrew, as Orel decided on 27 November 2026
 * ("measurement results go on one Hebrew page"), with an English twin of the
 * same keys and `{placeholders}` (words.test.ts holds them equal). They stay
 * here, not in messages/he.json: the app sends all of he.json with every
 * page (the messages constant this run measures), and these words are the
 * report's, not the app's. The pay screen's own name is read from he.json;
 * the others are named here, by what the screen is and who opens it.
 */

const he = {
  screens: {
    pay: "{title}",
    "pay.this": "{title}, החודש",
    "pay.last": "{title}, החודש שעבר (סגור)",
    "pay.owner": "{title}, החודש, אצל הבעלים",
    build: "בניית השבוע הבא",
    "home.owner": "היום, אצל הבעלים",
    "home.scheduler": "היום, אצל מנהל שבונה את הסידור",
    "home.lead": "היום, אצל אחראי משמרת",
    "home.worker": "היום, אצל עובד",
    "home.accountant": "היום, אצל מנהלת החשבונות",
    "chat.list": "רשימת הצ'אטים, אצל עובד",
    "chat.team.worker": "קבוצת הצוות, אצל עובד",
    "chat.team.scheduler": "קבוצת הצוות, אצל מנהל",
    team: "הצוות",
    "team.person": "אדם אחד בצוות",
    "console.business": "הדף של העסק בקונסולה",
    "documents.send": "שליחת מסמך",
    clock: "השעון, אצל עובד",
    "clock.team": "השעות של הצוות, אצל אחראי משמרת",
    "clock.person": "החודש של אדם אחד, אצל אחראי משמרת",
    schedule: "הסידור, אצל עובד",
    notifications: "ההתראות, אצל מנהל",
    departments: "המחלקות",
    me: "הפרופיל, אצל עובד",
    "me.owner": "הפרופיל, אצל הבעלים",
    "me.scheduler": "הפרופיל, אצל מנהל",
    "me.lead": "הפרופיל, אצל אחראי משמרת",
    "me.accountant": "הפרופיל, אצל מנהלת החשבונות",
    "documents.procedure": "נוהל שנשלח לכל הצוות",
    "chat.info": "הפרטים של קבוצת הצוות",
    activity: "יומן הפעולות",
    roles: "תפקידים והרשאות, עם תפקיד העובדים פתוח",
    access: "מי רואה שכר",
    availability: "הזמינות של הצוות",
    "lists.send": "שליחת רשימה",
    "console.home": "הדף הראשי של הקונסולה",
    swaps: "אישור החלפות",
  },
  interactions: {
    payPerson: "פתיחת החודש של האדם האחרון בטבלה",
    bigShift: "פתיחת המשמרת הגדולה של היום הראשון",
    toSchedule: "מעבר לסידור",
    openTeam: "פתיחת קבוצת הצוות",
    older: "טעינת ההודעות הקודמות",
    readers: "מי קרא את ההודעה המוצמדת",
    person: "פתיחת אדם אחד",
    import: "פתיחת הייבוא של אנשים",
    everyone: "בחירת כל הצוות",
    scan: "פתיחת הסריקה",
    month: "פתיחת החודש של אדם שמחכה לאישור",
    nextWeek: "מעבר לשבוע הבא",
    olderPage: "הדף הקודם",
    department: "פתיחת האנשים של המחלקה הגדולה",
    workers: "בחירת תפקיד העובדים",
  },
  widths: { phone: "בטלפון", tablet: "בטאבלט", desktop: "במחשב" },
  throttledWidths: {
    phone: "בטלפון המואט",
    tablet: "בטאבלט המואט",
    desktop: "במחשב המואט",
  },
  widthNames: {
    phone: "טלפון, 390",
    tablet: "טאבלט, 820",
    desktop: "מחשב, 1440",
  },
  bands: { ok: "תקין", slow: "איטי", broken: "שבור" },
  and: "{rest} ו{last}",
  verdict: "{band} {widths}",
  line: "{screen}: {verdicts}. מוכן אחרי {seconds} בטלפון.",
  lineNoPhone: "{screen}: {verdicts}.",
  notMeasured: "{screen}: לא נמדד.",
  skipped: "לא נמדד {widths}, כי לא נשאר לו זמן בהרצה.",
  skippedLine: "{screen}: לא נמדד {widths}, כי לא נשאר לו זמן בהרצה.",
  everyWidth: "בכל מכשיר",
  farthest: "הכי רחוק מהיעד: {metric} {width}, {value} (תקין עד {fine}).",
  seconds: "{n} שניות",
  oneSecond: "שנייה אחת",
  ms: "{n}ms",
  kb: "{n}KB",
  mb: "{n}MB",
  stopped: "ההרצה נעצרה לפני הבדיקה הראשונה ({status}): {why}",
  endedFailed: "ההרצה נכשלה ({status}) בלי שבדיקה נכשלה: {why}",
  noReason: "Playwright לא אמר למה",
  metrics: {
    serverShell: "השרת עד הקטע הראשון",
    serverEnd: "השרת עד סוף התשובה",
    hostedEnd: "השרת עד סוף התשובה, בהערכה לאתר המתארח",
    sumHosted15: "בחשבון: השרת ועוד 15ms לכל גל",
    sumHosted40: "בחשבון: השרת ועוד 40ms לכל גל",
    wholeJson: "תשובות בחתיכה אחת (week_shifts, admin_business)",
    prefetchRequests: "הטעינה מראש: בקשות",
    prefetchMs: "הטעינה מראש: הבקשה האיטית ביותר",
    prefetchBytes: "הטעינה מראש: הנתונים, פתוחים",
    prefetchSupabase: "הטעינה מראש: בקשות ל-Supabase",
    syncPoll: "סנכרון הצ'אט, בלי שינוי",
    syncMoved: "סנכרון הצ'אט, אחרי שהגרסה זזה",
    syncMovedRequests: "סנכרון הצ'אט אחרי שהגרסה זזה: בקשות ל-Supabase",
    dbCalls: "במסד: פקודות לטעינה (pg_stat_statements)",
    dbMs: "במסד: זמן לטעינה (pg_stat_statements)",
    ready: "מוכן על המסך",
    lcp: "הציור הגדול ביותר (LCP)",
    cls: "תזוזות בעמוד (CLS)",
    longTasks: "משימות ארוכות ב-5 השניות שאחרי שהמסך מוכן",
    interaction: "הלחיצה, עד שהדף ענה לה (INP)",
    interactionShown: "הלחיצה, עד שהתוצאה על המסך",
    interactionRequests: "הלחיצה, בקשות ל-Supabase",
    navigationRsc: "הלחיצה, הנתונים של המסך הבא (brotli)",
    requests: "בקשות ל-Supabase",
    auth: "מהן לשרת הכניסה",
    waves: "גלים של בקשות זו אחר זו",
    afterMount: "בקשות אחרי שהמסך עלה (הפעולה שהוא שולח)",
    rows: "שורות שנקראו",
    slowest: "הבקשה האיטית ביותר",
    documentSent: "העמוד כפי שנשלח (gzip)",
    documentDecoded: "העמוד והנתונים, פתוחים",
    messagesBrotli: "קבוע ההודעות (brotli)",
    dataBrotli: "הנתונים בלי ההודעות (brotli)",
    dataBeyondMe: "הנתונים מעבר לפרופיל של אותו אדם (brotli)",
    jsSent: "JavaScript שנשלח",
    domNodes: "אלמנטים בעמוד",
    hiddenNodes: "מהם מוסתרים (הצורות של רוחבים אחרים)",
    cdpNodes: "צמתים בעמוד, גם טקסט (CDP)",
    heap: "הזיכרון של JavaScript אחרי שהמסך מוכן",
    scriptMs: "זמן JavaScript (CDP)",
    layoutMs: "זמן הפריסה של העמוד (CDP)",
    styleMs: "זמן חישוב העיצוב (CDP)",
  },
  from: {
    warm: "רגיל",
    throttled: "טלפון מואט",
    throttled6: "טלפון זול, פי 6",
    hosted15: "15ms לכל בקשה",
    hosted40: "40ms לכל בקשה",
    prefetch: "טעינה מראש",
  },
  agreements: {
    payRows: "השורות של השכר",
    buildShifts: "המשמרות של השבוע הבא",
    buildPlaced: "המשובצים בשבוע הבא",
    bell: "הפעמון ב'היום'",
    members: "האנשים בצוות",
    everyone: "כמה יקבלו מסמך ל'כל הצוות'",
    homeTab: "המספר בלשונית 'היום', מה שדורש טיפול",
    recipients: "מי קיבל את הנוהל",
    groupMembers: "מי בקבוצת הצוות",
    shiftPeople: "האנשים בכל משמרת, בשליחת רשימה",
  },
  quantities: {
    entries: "רשומות השעות",
    shifts: "המשמרות",
    memberships_active: "האנשים",
    memberships: "האנשים, גם מי שעזב",
    entries_waiting_none: "הרשומות שמחכות לאישור",
    lines: "ההתראות",
    department_members: "האנשים במחלקות",
    recipients: "מקבלי המסמכים",
    log: "יומן הפעולות",
    submissions: "תשובות הזמינות",
    documents: "המסמכים",
    swaps: "בקשות ההחלפה",
    nothing: "שום דבר",
  },
  viewers: {
    owner: "הבעלים",
    scheduler: "מנהל שבונה את הסידור",
    lead: "אחראי משמרת",
    worker: "עובד",
    accountant: "מנהלת החשבונות",
    admin: "צוות ConceptApp",
  },
  writes: {
    closeMonth: "סגירת {month} ממסך שעות לשכר",
    pairStation: "נעילת מכשיר כעמדת שעון",
  },
  checks: {
    guard:
      "המסד הוא המקומי, משימות ה-cron של האפליקציה כבויות, ואין בכספת כתובת של האפליקציה או סוד ה-cron",
    guardEnd:
      "המסד נבדק שוב בסוף ההרצה: עדיין המקומי, משימות ה-cron כבויות, ואין בכספת כתובת או סוד",
    counter: "האפליקציה מגיעה ל-Supabase דרך המונה",
    outboundSelfCheck: "המקליט של הבקשות היוצאות שמע בקשת בדיקה",
    months: "החודש לא התחלף מאז בניית עסק הבדיקה",
    snapshots: "החודשים הסגורים נשמרו עם תמונת מצב שנקראת",
    sms: "לא נוצר אף קוד SMS",
    push: "שום התראה לא יצאה לטלפון",
    outbound: "השרת לא פנה לשום כתובת מחוץ למחשב",
    loads:
      "כל טעינה עברה: בלי יציאה מהמחשב, בלי רענון של כניסה, בלי שגיאה, ומה שהמסך מראה כמו במסד",
  },
  done: "עבר",
  failed: "נכשל",
  summary: {
    title: "מדידה: עסק בדיקה של {people} איש",
    meta: "{date} · {commit} · {runner}",
    honest:
      "הטלפון כאן הוא Pixel 7 מדומה ב-Chromium, עם מעבד איטי פי 4 ו-4G איטי: לא אייפון ולא טלפון אמיתי. השרת וה-Supabase רצים על אותו מחשב של GitHub, אז מה שכתוב על האתר המתארח הוא הערכה, לא מדידה שם, והיא אופטימית: היא מניחה מסד מהיר כמו זה של GitHub, והמסד של האתר המתארח קטן ואיטי יותר. האנשים והמספרים בדיוניים.",
    samples:
      "כדי שההרצה תיגמר בזמן, כל מסך נמדד פעם אחת בכל רוחב, בטלפון עם ההאטה. היום אצל עובד והשעון נמדדו {key} פעמים, וגם פעם אחת בטלפון זול (פי 6). עשרה מסכים נמדדו במחשב עוד שלוש פעמים: ב-15 וב-40ms לכל בקשה ל-Supabase, ועם הטעינה מראש. כמה דגימות יש לכל מספר כתוב בטבלה המלאה.",
    bench:
      "מבחן המעבד של ההרצה: {desktop} במחשב, {phone} בטלפון פי 4 ו-{phone6} פי 6. זמנים של הטלפון משווים בין הרצות רק אחרי שמחלקים אותם במבחן הזה, כי האטה פי 4 של מחשב מהיר ושל מחשב איטי הם שני טלפונים שונים.",
    screens: "המסכים",
    shots: "צילומים: {links} (מספרים בדיוניים)",
    shotsApart: "צילומים: {widths}, בקישור לצילומים בסוף הדף (מספרים בדיוניים)",
    pressed: "הלחיצה שנמדדה: {interaction}",
    notPressed: "הלחיצה לא נמדדה {widths}: {interaction}, כי {stage}",
    notPressedStage: {
      press: "לא היה אפשר ללחוץ",
      shown: "התוצאה לא הופיעה על המסך",
    },
    noEventTiming:
      "ללחיצה אין מספר עד שהדף ענה לה (INP) {widths}: {interaction}, כי לא הגיע עליה דיווח מהדפדפן (הוא מדווח רק מ-16ms), ולכן המצב שם בלי המספר הזה",
    broken: "מה שבור, לפי הסדר של התיקונים",
    brokenIntro:
      "המסך שהכי רחוק מהקו של שבור ראשון: כך נקבע הסדר של ה-PR-ים שמתקנים.",
    brokenLine: "{screen}: {metrics}",
    brokenMetric: "{metric} {width}, {value} (שבור מעל {broken})",
    brokenNone: "אף מסך לא שבור.",
    checks: "בדיקות שחייבות לעבור",
    writes: "פעולות",
    writeLine: "{write}: {seconds}",
    writeSkipped: "{write}: כבר היה, לא נמדד",
    cold: "טעינה ראשונה מאז שהשרת עלה",
    coldLine: "{screen}, {viewer}, {month} לפני שנסגר: השרת {server}",
    table: "הטבלה המלאה",
    tableHead:
      "| מסך | מי | רוחב | מדד | דגימות | מתוך | חציון | p90 | תקין עד | שבור מעל | מצב |",
    seed: "עסק הבדיקה: {people} איש, {months} חודשים, נבנה ב-{seconds}, כ-{mb}MB בחודש במסד.",
    incomplete: "בדיקות שלא עברו או לא רצו: {tests}",
    outOfTime:
      "{screen}: לא נמדד {width}, כי לא נשאר לו זמן בהרצה (לכל רוחב יש חלק מהזמן, כדי שההרצה תיגמר בתוך הזמן שלה)",
    database: "מול המסד",
    databaseIntro:
      "מה שהמסך מראה, מול מה שיש במסד: במחשב, בדגימה הראשונה. כל הבדל, וכל מספר שלא היה אפשר לקרוא מהמסך, מכשילים את ההרצה.",
    agreementLine: "{screen}, {what}: במסך {shown}, במסד {database}. {verdict}",
    agreementItems:
      "{screen}, {what}: {differ} מתוך {items} שונים מהמסד ({shown} מול {database} בסך הכול{note}). {verdict}",
    agreementUnread:
      "{screen}, {what}: לא היה אפשר לקרוא את המספר מהמסך ({note}). נכשל.",
    more: "יותר מ-{n}",
    agreementNone: "אף בדיקה מול המסד לא נקראה בהרצה הזאת.",
    agreementMissing:
      "אלה לא נבדקו מול המסד, ולכן אין מהן תשובה, לא עבר ולא נכשל: {list}.",
    agreementOutOfTime: "המסך לא נמדד במחשב, כי לא נשאר לו זמן",
    agreementNotMeasured: "המסך לא נמדד במחשב בהרצה הזאת",
    agreementNotRead: "המסך נמדד במחשב, והבדיקה לא נקראה",
    cutsNone:
      "אין חיתוך שקט: כל תשובה של דף שלם (1,000 שורות) נקראה עם הדף שאחריה, בטעינות של המסכים, של תחילת משמרת ושל הטעינה הראשונה מאז שהשרת עלה, בלחיצות שנמדדו, בטעינה מראש ובסנכרון.",
    cuts: "חיתוך שקט, וזה מכשיל את ההרצה: {list}.",
    cut: "{screen}: {name} ענה על שורות {range}, והדף שאחריו לא נקרא",
    wholeJson: "תשובות בחתיכה אחת, שאף דף לא חותך (נמדדות בבתים): {list}.",
    embedded:
      "שורות מקוננות: בשליחת רשימה, {shifts} משמרות עם {people} אנשים בסך הכול. {settles}",
    embeddedSettles:
      "יותר מ-1,000 שורות מקוננות בקריאה אחת, וכל משמרת כמו במסד: max_rows לא חותך אותן.",
    embeddedNot:
      "פחות מ-1,000, אז זה עוד לא מכריע אם max_rows חותך אותן: ביום אחר בשבוע יש יותר משמרות לפנינו.",
    statementsOk:
      "pg_stat_statements: מאופס לפני כל טעינה רגילה (לא בטלפון המואט, בהערכה לאתר המתארח או בטעינה מראש) ונקרא מיד כשהמספרים שלה נלקחו, לפני הלחיצה, הסנכרון והטעינה מראש שאחריה. הפקודות והזמן במסד לכל טעינה בטבלה המלאה, והפקודות האיטיות ביותר ב-result.json. הפקודות כוללות את ה-set_config ש-PostgREST מריץ לפני כל בקשה, כך שהן בערך פי 2 מהבקשות, ואת הפעולה שהמסך שולח אחרי שעלה (ההערה של שעות לשכר), שהמונה סופר לחוד.",
    statementsNo:
      "pg_stat_statements לא זמין ({why}): המספרים של המונה עומדים לבד.",
    timeouts:
      "הזמן המרבי לפקודה במסד המקומי, לכל תפקיד: {list}. תשובה של 500 ומעלה מ-Supabase היא לפעמים פקודה שעברה אותו: כמה כאלה המסד כתב ביומן שלו בזמן המדידה, בסוף הדף.",
    timeoutNone: "בלי",
    logLevel:
      "המסד המקומי כותב ליומן שלו מרמה {level} ומעלה (log_min_messages): שגיאה של פקודה נכתבת בו רק כשהרמה היא error או נמוכה ממנה.",
    hosted: "הערכה לאתר המתארח",
    hostedIntro:
      "הערכה, לא מדידה: במחשב, כשהמונה מוסיף 40ms לכל בקשה ל-Supabase (ו-15ms לידו), ובחשבון: הזמן כאן ועוד הגלים כפול הסיבוב. מסך נבדק ב-40ms. כאן הכניסה נבדקת בשרת עצמו, בלי סיבוב לשרת הכניסה, כי המסד המקומי חותם אותה במפתח אסימטרי. אם האתר המתארח עדיין חותם ב-JWT secret מהסוג הישן, כל קריאה של הכניסה בשרת היא סיבוב לשרת הכניסה, וזה לא בהערכה (בלוח של Supabase: Project Settings, JWT Keys). ההערכה מניחה מסד מהיר כמו זה של GitHub. המסד של האתר המתארח קטן יותר, וכנראה איטי פי 2 עד 4 בפקודות שלו, וה-pooler, ההפעלה הראשונה של Vercel והזמן המרבי לפקודה שם לא נכללים בה: מסך כבד במסד יהיה שם איטי יותר ממה שכתוב כאן.",
    hostedLine:
      "{screen}: {hosted40} ב-40ms ו-{hosted15} ב-15ms. בחשבון: {sum40}.",
    hostedSum: "בשאר המסכים אין מעבר מדוד, רק החשבון (בטבלה המלאה). {pay}",
    hostedPay: "שעות לשכר, בחשבון: {list}.",
    prefetch: "הטעינה מראש, בנפרד",
    prefetchIntro:
      "הקישורים שהמסך טוען מראש נעצרים בזמן הטעינה, ואחריה משוחררים ונמדדים לבד, פעם אחת למסך, במחשב.",
    prefetchLine:
      "{screen}: {requests} בקשות, {bytes}, הארוכה {ms}, ו-{supabase} בקשות ל-Supabase",
    sync: "סנכרון הצ'אט",
    syncLine:
      "ברשימת הצ'אטים: בלי שינוי {poll}. אחרי שהגרסה זזה (בקשה בלי גרסה, בלי לכתוב כלום): {moved}, {bytes}, {requests} בקשות ל-Supabase.",
    syncPollHeld: "הבקשה של המסך עצמו, כפי שנעצרה בזמן הטעינה",
    syncPollMoved:
      "בקשה כמו של הרשימה, עם הגרסה שחזרה בבקשה בלי גרסה, כי הרשימה שואלת בפעם הראשונה רק אחרי 30 שניות",
    syncNoPoll:
      "לא נשמע: המסך לא שאל בזמן הטעינה, והבקשה בלי גרסה לא החזירה גרסה",
    refresh: "תחילת משמרת",
    refreshLine:
      'טעינה אחת של היום, אצל אחראי משמרת שהכניסה שלו צריכה להתחדש, שלחה {refreshes} בקשות חידוש, {server} מהן מהשרת. חידוש מהשרת יוצא מהכתובת של השרת, אז באתר המתארח המגבלה "לכל כתובת" היא מגבלה אחת לכל האתר: {limit} ב-5 דקות (docs/production.md). חידוש מהדפדפן יוצא מהכתובת של כל אחד, ולא נספר בה. כש-100 איש פותחים את האפליקציה בתחילת משמרת, מהשרת יוצאים {hundred}, וכשכל מי שבעסק, {staff} איש, פותח אותה תוך 5 דקות, {all}. {fits}',
    refreshFits: "זה בתוך המגבלה.",
    refreshAt:
      "זה בדיוק המגבלה, בלי מקום לשום חידוש אחר באותן 5 דקות: צריך להעלות אותה לפני עסק כזה.",
    refreshOver: "זה מעבר למגבלה: צריך להעלות אותה לפני עסק כזה.",
    refreshNone: "תחילת משמרת לא נמדדה: {note}.",
    refreshOutOfTime:
      "תחילת משמרת (היום אצל אחראי משמרת, כשהכניסה צריכה להתחדש): לא נמדדה, כי לא נשאר לה זמן בהרצה",
    comparison: "מול קו הבסיס",
    comparisonNone:
      'אין עדיין קו בסיס לגודל הזה ב-measure/baseline.json. ההרצה כתבה את שלה, baseline.json בקבצים שלה: כך מעדכנים אותו, ב-PR שמראה לפני ואחרי (docs/measure.md, "קו הבסיס").',
    comparisonHead:
      "מול {commit} מ-{date}: {compared} מספרים הושוו, ו-{changed} זזו מעבר לסף (ספירות וגדלים ב-5%, זמנים ב-20% וגם ב-50ms).",
    comparisonHistory:
      "מול {commit} מ-{date}: לא הושוו, כי עסק הבדיקה נבנה עם היסטוריה אחרת: בקו הבסיס {beforeMonths} חודשים (גרסת בנייה {beforeVersion}), ובהרצה הזאת {months} (גרסה {version}). כל מספר היה זז גם בגלל זה.",
    comparisonOtherRunner:
      "הזמנים לא הושוו: המחשב של ההרצה הזאת מסוג אחר מזה של קו הבסיס.",
    comparisonSame: "שום מספר לא זז מעבר לסף.",
    change:
      "{screen}, {metric} {width}{kind}: {direction}, היה {before}, עכשיו {now}{also}",
    changeWorse: "הורע",
    changeBetter: "השתפר",
    changeScaled: " (אחרי מבחן המעבד, צפוי {expected})",
    changeDated: " (יום אחר בחודש: השורות של החודש זזות איתו)",
    growth: "הצמיחה מ-{from} ל-{size} איש",
    growthFrom: "ה-{from} איש הם של קו הבסיס: {commit} מ-{date}.",
    growthOtherCommit:
      "זה commit אחר מזה של ההרצה הזאת ({commit}), אז הצמיחה כוללת גם את מה שהשתנה ביניהם.",
    growthNone:
      "אין עדיין בקו הבסיס גודל קטן יותר להשוות אליו, אז הצמיחה לא נקראה.",
    growthIntro:
      "כל מסך מול מה שהוא מראה: בקשות וגלים לבד (תקין עד פי 1.5, שבור מעל פי 3), ושורות, נתונים, אלמנטים וזמן המסד מול הצמיחה של מה שהמסך גדל איתו (תקין עד פי 1.2 ממנה, שבור מעל פי 2).",
    growthLine: "{screen}, {metric}: פי {ratio}, ו{what} פי {quantity}. {band}",
    growthFine: "כל מספר גדל כמו מה שהמסך מראה, או פחות.",
    growthShabbat: "לא הושוו, כי השבת סגורה בגודל אחד ופתוחה בשני: {screens}.",
    growthOtherRunner:
      "זמן המסד לא נקרא בצמיחה: ה-{from} איש של קו הבסיס נמדדו על מחשב מסוג אחר ({before}, וההרצה הזאת על {now}), וזמנים משווים רק בין מחשבים מאותו סוג, כי המהירות של המעבד הייתה נקראת כצמיחה.",
    firstGuesses: "הניחושים הראשונים, ב-30 איש",
    firstGuessLine:
      "{metric}: הכי גבוה {worst} ({screen}, {width}), תקין עד {fine}. {verdict}",
    firstGuessKept: "בתוך הסף בהרבה (עד חצי ממנו), אז הניחוש נשאר.",
    firstGuessCheck: "לא בתוך הסף בהרבה: צריך להחליט עליו.",
  },
};

export type Words = typeof he;

const en: Words = {
  screens: {
    pay: "{title}",
    "pay.this": "{title}, this month",
    "pay.last": "{title}, last month (closed)",
    "pay.owner": "{title}, this month, as the owner sees it",
    build: "building next week",
    "home.owner": "Today, the owner's",
    "home.scheduler": "Today, a scheduling manager's",
    "home.lead": "Today, a shift lead's",
    "home.worker": "Today, a worker's",
    "home.accountant": "Today, the accountant's",
    "chat.list": "the chat list, a worker's",
    "chat.team.worker": "the team's group, a worker's",
    "chat.team.scheduler": "the team's group, a manager's",
    team: "the team",
    "team.person": "one person of the team",
    "console.business": "the business's page in the console",
    "documents.send": "sending a document",
    clock: "the clock, a worker's",
    "clock.team": "the team's hours, a shift lead's",
    "clock.person": "one person's month, a shift lead's",
    schedule: "the schedule, a worker's",
    notifications: "the notifications, a manager's",
    departments: "the departments",
    me: "the profile, a worker's",
    "me.owner": "the profile, the owner's",
    "me.scheduler": "the profile, a manager's",
    "me.lead": "the profile, a shift lead's",
    "me.accountant": "the profile, the accountant's",
    "documents.procedure": "a procedure sent to the whole team",
    "chat.info": "the team group's details",
    activity: "the activity log",
    roles: "roles and permissions, the workers' role open",
    access: "who sees pay",
    availability: "the team's availability",
    "lists.send": "sending a list",
    "console.home": "the console's home",
    swaps: "approving swaps",
  },
  interactions: {
    payPerson: "opening the last person's month in the table",
    bigShift: "opening the first day's biggest shift",
    toSchedule: "going to the schedule",
    openTeam: "opening the team's group",
    older: "loading the older messages",
    readers: "who read the pinned announcement",
    person: "opening one person",
    import: "opening the people import",
    everyone: "choosing the whole team",
    scan: "opening the scan",
    month: "opening the month of someone waiting for approval",
    nextWeek: "going to next week",
    olderPage: "the page before",
    department: "opening the biggest department's people",
    workers: "choosing the workers' role",
  },
  widths: {
    phone: "on the phone",
    tablet: "on the tablet",
    desktop: "on the desktop",
  },
  throttledWidths: {
    phone: "on the throttled phone",
    tablet: "on the throttled tablet",
    desktop: "on the throttled desktop",
  },
  widthNames: {
    phone: "phone, 390",
    tablet: "tablet, 820",
    desktop: "desktop, 1440",
  },
  bands: { ok: "fine", slow: "slow", broken: "broken" },
  and: "{rest} and {last}",
  verdict: "{band} {widths}",
  line: "{screen}: {verdicts}. Ready after {seconds} on the phone.",
  lineNoPhone: "{screen}: {verdicts}.",
  notMeasured: "{screen}: not measured.",
  skipped: "Not measured {widths}: the run had no time left for it.",
  skippedLine:
    "{screen}: not measured {widths}, the run had no time left for it.",
  everyWidth: "on every device",
  farthest:
    "Farthest from its band: {metric} {width}, {value} (fine up to {fine}).",
  seconds: "{n} seconds",
  oneSecond: "1 second",
  ms: "{n} ms",
  kb: "{n} KB",
  mb: "{n} MB",
  stopped: "the run stopped before its first test ({status}): {why}",
  endedFailed: "the run failed ({status}) with no test failing: {why}",
  noReason: "Playwright gave no reason",
  metrics: {
    serverShell: "server to the first part",
    serverEnd: "server to the end of the answer",
    hostedEnd: "server to the end of the answer, estimated hosted",
    sumHosted15: "arithmetic: the server plus 15 ms a wave",
    sumHosted40: "arithmetic: the server plus 40 ms a wave",
    wholeJson: "answers in one piece (week_shifts, admin_business)",
    prefetchRequests: "prefetches: requests",
    prefetchMs: "prefetches: the slowest request",
    prefetchBytes: "prefetches: their data, decoded",
    prefetchSupabase: "prefetches: Supabase requests",
    syncPoll: "the chat's sync, nothing changed",
    syncMoved: "the chat's sync, after the version moved",
    syncMovedRequests:
      "the chat's sync after the version moved: Supabase requests",
    dbCalls: "in the database: statements a load (pg_stat_statements)",
    dbMs: "in the database: time a load (pg_stat_statements)",
    ready: "ready on screen",
    lcp: "the largest paint (LCP)",
    cls: "layout shifts (CLS)",
    longTasks: "long tasks in the 5 s after ready",
    interaction: "the press, until the page answered it (INP)",
    interactionShown: "the press, until its result was on screen",
    interactionRequests: "the press, Supabase requests",
    navigationRsc: "the press, the next screen's data (brotli)",
    requests: "Supabase requests",
    auth: "of them to the auth server",
    waves: "waves of requests one after another",
    afterMount: "requests once the screen was up (the action it sends)",
    rows: "rows read",
    slowest: "the slowest request",
    documentSent: "the page as sent (gzip)",
    documentDecoded: "the page and its data, decoded",
    messagesBrotli: "the messages constant (brotli)",
    dataBrotli: "the data without the messages (brotli)",
    dataBeyondMe: "the data beyond the same person's profile (brotli)",
    jsSent: "JavaScript sent",
    domNodes: "elements on the page",
    hiddenNodes: "of them hidden (other widths' shapes)",
    cdpNodes: "nodes on the page, text too (CDP)",
    heap: "JavaScript's memory once the screen was ready",
    scriptMs: "JavaScript time (CDP)",
    layoutMs: "the page's layout time (CDP)",
    styleMs: "style calculation time (CDP)",
  },
  from: {
    warm: "unthrottled",
    throttled: "throttled phone",
    throttled6: "cheaper phone, at 6×",
    hosted15: "15 ms a request",
    hosted40: "40 ms a request",
    prefetch: "prefetches",
  },
  agreements: {
    payRows: "the rows of pay",
    buildShifts: "next week's shifts",
    buildPlaced: "the people placed next week",
    bell: "the bell on Today",
    members: "the people of the team",
    everyone: "how many a document to the whole team reaches",
    homeTab: "the Home tab's count, what needs action",
    recipients: "who received the procedure",
    groupMembers: "who is in the team's group",
    shiftPeople: "each shift's people, when a list is sent",
  },
  quantities: {
    entries: "the hours' entries",
    shifts: "the shifts",
    memberships_active: "the people",
    memberships: "the people, those who left too",
    entries_waiting_none: "the entries waiting for approval",
    lines: "the notifications",
    department_members: "the people in departments",
    recipients: "the documents' recipients",
    log: "the activity log",
    submissions: "the availability answers",
    documents: "the documents",
    swaps: "the swap requests",
    nothing: "nothing",
  },
  viewers: {
    owner: "the owner",
    scheduler: "a scheduling manager",
    lead: "a shift lead",
    worker: "a worker",
    accountant: "the accountant",
    admin: "the ConceptApp team",
  },
  writes: {
    closeMonth: "closing {month} from the pay screen",
    pairStation: "locking a device as the clock station",
  },
  checks: {
    guard:
      "the database is the local one, the app's cron jobs off, and no address of the app or cron secret in its Vault",
    guardEnd:
      "the database checked again at the end of the run: still the local one, the cron jobs off, no address or secret in its Vault",
    counter: "the app reaches Supabase through the counter",
    outboundSelfCheck: "the outbound recorder heard a test request",
    months: "the month did not change since the test business was made",
    snapshots: "the closed months were kept with a snapshot that reads",
    sms: "no SMS code was made",
    push: "no notification went to a phone",
    outbound: "the server reached no address off this machine",
    loads:
      "every load passed: nothing off this machine, no session refresh, no error, and what the screen shows as in the database",
  },
  done: "passed",
  failed: "failed",
  summary: {
    title: "Measuring: a test business of {people} people",
    meta: "{date} · {commit} · {runner}",
    honest:
      "The phone here is a Pixel 7 emulated in Chromium, with a 4× slower CPU and slow 4G: not an iPhone and not a real phone. The server and Supabase run on the same GitHub runner, so what is said of the hosted site is an estimate, not a measurement there, and an optimistic one: it assumes a database as fast as the runner's, and the hosted one is smaller and slower. The people and numbers are fictional.",
    samples:
      "So that the run ends in time, each screen was measured once at each width, the phone's throttled. A worker's Today and the clock were measured {key} times, and once on a cheaper phone (6×) too. Ten screens were measured three more times on the desktop: at 15 and 40 ms a Supabase request, and with their prefetches. How many samples each number has is in the full table.",
    bench:
      "The run's CPU benchmark: {desktop} on the desktop, {phone} on the phone at 4× and {phone6} at 6×. Phone times are compared between runs only once divided by it, since 4× of a fast runner and of a slow one are two different phones.",
    screens: "Screens",
    shots: "Screenshots: {links} (fictional numbers)",
    shotsApart:
      "Screenshots: {widths}, in the screenshots' link at the end of the page (fictional numbers)",
    pressed: "The press measured: {interaction}",
    notPressed:
      "The press was not measured {widths}: {interaction}, because {stage}",
    notPressedStage: {
      press: "it could not be pressed",
      shown: "its result never showed on screen",
    },
    noEventTiming:
      "The press has no number until the page answered it (INP) {widths}: {interaction}, because no report of it came from the browser (it reports only from 16 ms), so the band there is without it",
    broken: "What is broken, in the order of the fixes",
    brokenIntro:
      "The screen farthest past its broken line first: the order the fixing PRs take.",
    brokenLine: "{screen}: {metrics}",
    brokenMetric: "{metric} {width}, {value} (broken past {broken})",
    brokenNone: "No screen is broken.",
    checks: "Checks that must pass",
    writes: "Actions",
    writeLine: "{write}: {seconds}",
    writeSkipped: "{write}: already done, not measured",
    cold: "First load since the server started",
    coldLine: "{screen}, {viewer}, {month} before it closed: server {server}",
    table: "The full table",
    tableHead:
      "| Screen | Who | Width | Metric | Samples | From | Median | p90 | Fine up to | Broken past | Band |",
    seed: "The test business: {people} people, {months} months, made in {seconds}, about {mb} MB a month in the database.",
    incomplete: "Tests that failed or did not run: {tests}",
    outOfTime:
      "{screen}: not measured {width}, the run had no time left for it (each width has its share of the time, so that the run ends within its own)",
    database: "Against the database",
    databaseIntro:
      "What the screen shows, against what the database holds: on the desktop, from the first sample. Any difference, and any number the screen could not be read for, fails the run.",
    agreementLine:
      "{screen}, {what}: {shown} on screen, {database} in the database. {verdict}",
    agreementItems:
      "{screen}, {what}: {differ} of {items} differ from the database ({shown} against {database} in all{note}). {verdict}",
    agreementUnread:
      "{screen}, {what}: the number could not be read from the screen ({note}). Failed.",
    more: "more than {n}",
    agreementMissing:
      "These were not checked against the database, so they have no answer, neither passed nor failed: {list}.",
    agreementOutOfTime:
      "the screen was not measured on the desktop: the run had no time left for it",
    agreementNotMeasured:
      "the screen was not measured on the desktop in this run",
    agreementNotRead:
      "the screen was measured on the desktop, the check not read",
    agreementNone: "No check against the database was read in this run.",
    cutsNone:
      "No silent cut: every answer of a whole page (1,000 rows) was read with the page after it, in the screens' loads, the shift change's and the first load since the server started, the presses measured, the prefetches and the syncs.",
    cuts: "A silent cut, which fails the run: {list}.",
    cut: "{screen}: {name} answered rows {range}, and the page after it was never read",
    wholeJson:
      "Answers in one piece, which no page cuts (measured in bytes): {list}.",
    embedded:
      "Embedded rows: when a list is sent, {shifts} shifts with {people} people in all. {settles}",
    embeddedSettles:
      "More than 1,000 embedded rows in one read, and every shift as in the database: max_rows does not cut them.",
    embeddedNot:
      "Fewer than 1,000, so it doesn't settle yet whether max_rows cuts them: another weekday has more shifts ahead.",
    statementsOk:
      "pg_stat_statements: reset before each unthrottled load (not the throttled phone's, the hosted passes or the prefetch measure) and read as soon as its numbers are taken, before the press, the sync and the prefetches after it. The database's statements and time a load are in the full table, the slowest statements in result.json. The statements include the set_config PostgREST runs before each request, so they are about twice the requests, and the action the screen sends once it is up (the pay screens' note), which the counter counts apart.",
    statementsNo:
      "pg_stat_statements is not available ({why}): the counter's numbers stand alone.",
    timeouts:
      "The longest a statement may run in the local database, each role's: {list}. An answer of 500 or more from Supabase is sometimes a statement past it: how many the database wrote in its log while measuring is at the end of the page.",
    timeoutNone: "none",
    logLevel:
      "The local database writes its log from {level} up (log_min_messages): a statement's error is written there only when that is error or lower.",
    hosted: "The hosted estimate",
    hostedIntro:
      "An estimate, not a measurement: on the desktop, the counter adding 40 ms to every Supabase request (and 15 ms beside it), and arithmetic: the time here plus the waves times the round trip. A screen is judged at 40 ms. Here the session is checked in the server itself, with no round trip to the auth server, since the local stack signs it with an asymmetric key. If the hosted site still signs with the old kind of JWT secret, every read of the session on the server is a round trip to the auth server, which the estimate leaves out (in Supabase's dashboard: Project Settings, JWT Keys). The estimate assumes a database as fast as the runner's. The hosted one is smaller, likely 2 to 4 times slower at its statements, and the pooler, Vercel's first start and the hosted statement timeouts are not in it: a screen heavy on the database will be slower there than said here.",
    hostedLine:
      "{screen}: {hosted40} at 40 ms and {hosted15} at 15 ms. Arithmetic: {sum40}.",
    hostedSum:
      "The other screens have no measured pass, only the arithmetic (in the full table). {pay}",
    hostedPay: "The pay screens, by arithmetic: {list}.",
    prefetch: "Prefetches, apart",
    prefetchIntro:
      "The links a screen prefetches are held during its load, then let go and measured on their own, once a screen, on the desktop.",
    prefetchLine:
      "{screen}: {requests} requests, {bytes}, the longest {ms}, and {supabase} Supabase requests",
    sync: "The chat's sync",
    syncLine:
      "On the chat list: nothing changed {poll}. After the version moved (a request with no version, nothing written): {moved}, {bytes}, {requests} Supabase requests.",
    syncPollHeld: "the screen's own request, as the load held it",
    syncPollMoved:
      "a request as the list sends it, with the version the request with no version brought back, since the list first asks only after 30 seconds",
    syncNoPoll:
      "not heard: the screen asked none during the load, and the request with no version brought no version back",
    refresh: "A shift change",
    refreshLine:
      "One load of Today, a shift lead's whose session was due for refresh, sent {refreshes} refresh requests, {server} of them from the server. A refresh from the server goes from the server's address, so on the hosted site the \"per address\" limit is one limit for the whole site: {limit} in 5 minutes (docs/production.md). A refresh from the browser goes from each person's own address and is not counted in it. When 100 people open the app at a shift change, {hundred} go from the server, and when everyone in the business, {staff} people, opens it within 5 minutes, {all}. {fits}",
    refreshFits: "That is within the limit.",
    refreshAt:
      "That is exactly the limit, with no room for any other refresh in those 5 minutes: it has to be raised before a business like this.",
    refreshOver:
      "That is past the limit: it has to be raised before a business like this.",
    refreshNone: "The shift change was not measured: {note}.",
    refreshOutOfTime:
      "A shift change (Today as a shift lead, the session due for refresh): not measured, the run had no time left for it",
    comparison: "Against the baseline",
    comparisonNone:
      'No baseline for this size in measure/baseline.json yet. The run wrote its own, baseline.json in its files: that is how it is updated, in a pull request that shows before and after (docs/measure.md, "קו הבסיס").',
    comparisonHead:
      "Against {commit} of {date}: {compared} numbers compared, and {changed} moved past their tolerance (counts and sizes by 5%, times by 20% and 50 ms).",
    comparisonHistory:
      "Against {commit} of {date}: not compared, since the test business was seeded with another history: {beforeMonths} months in the baseline (seed version {beforeVersion}), {months} in this run (version {version}). Every number would move with that too.",
    comparisonOtherRunner:
      "Times were not compared: this run's runner is of another kind than the baseline's.",
    comparisonSame: "No number moved past its tolerance.",
    change:
      "{screen}, {metric} {width}{kind}: {direction}, was {before}, now {now}{also}",
    changeWorse: "worse",
    changeBetter: "better",
    changeScaled: " (after the CPU benchmark, {expected} expected)",
    changeDated: " (another day of the month: this month's rows move with it)",
    growth: "Growth from {from} to {size} people",
    growthFrom: "The {from} people are the baseline's: {commit} of {date}.",
    growthOtherCommit:
      "That is another commit than this run's ({commit}), so the growth includes what changed between them too.",
    growthNone:
      "The baseline has no smaller size to compare with yet, so growth was not read.",
    growthIntro:
      "Each screen against what it shows: requests and waves by themselves (fine up to 1.5×, broken past 3×), rows, data, elements and the database's time against the growth of what the screen grows with (fine up to 1.2 times it, broken past twice).",
    growthLine:
      "{screen}, {metric}: {ratio}×, while {what} grew {quantity}×. {band}",
    growthFine: "Every number grew as what the screen shows, or less.",
    growthShabbat:
      "Not compared, since Shabbat is closed at one size and open at the other: {screens}.",
    growthOtherRunner:
      "The database's time was not read for growth: the baseline's {from} people were measured on another kind of runner ({before}, this run on {now}), and times are compared only between runners of one kind, since the CPU's speed would read as growth.",
    firstGuesses: "The first guesses, at 30 people",
    firstGuessLine:
      "{metric}: at most {worst} ({screen}, {width}), fine up to {fine}. {verdict}",
    firstGuessKept: "Well inside (half of it at most), so the guess stays.",
    firstGuessCheck: "Not well inside: it needs a decision.",
  },
};

export const WORDS = { he, en } as const;

export type Lang = keyof typeof WORDS;

/** A template with its `{placeholders}` filled. */
export function fill(
  template: string,
  values: Readonly<Record<string, string | number>>,
): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) =>
    key in values ? String(values[key]) : whole,
  );
}
