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
    "team.rest": "הצוות, כל האנשים",
    "team.person": "אדם אחד בצוות",
    "console.business": "הדף של העסק בקונסולה",
    "documents.send": "שליחת מסמך",
    clock: "השעון, אצל עובד",
    "clock.team": "השעות של הצוות, אצל אחראי משמרת",
    "clock.team.rest": "השעות של הצוות, כל מה שמחכה, אצל אחראי משמרת",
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
    "lists.one": "רשימה שנשלחה לכל העובדים",
    "documents.office": "רשימת המסמכים, אצל הבעלים",
    "console.home": "הדף הראשי של הקונסולה",
    swaps: "אישור החלפות",
    insights: "הנתונים של החודש שעבר, אצל הבעלים",
  },
  interactions: {
    payPerson: "פתיחת החודש של האדם האחרון, ברשימה או בטבלה",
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
    rest: "הצגת כל הרישומים שמחכים לאישור",
    nextWeek: "מעבר לשבוע הבא",
    olderPage: "הדף הקודם",
    department: "פתיחת האנשים של המחלקה הגדולה",
    answers: "הצגת כל התשובות",
    teamRest: "הצגת כל האנשים בצוות",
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
    flightDecoded: "מזה הנתונים, עם ההודעות, פתוחים",
    markupDecoded: "מזה העמוד בלי הנתונים, פתוח",
    messagesBrotli: "ההודעות (brotli)",
    messagesDecoded: "ההודעות, פתוחות",
    messagesSpans: "כמה פעמים ההודעות בעמוד",
    flightScripts: "הסקריפטים של הנתונים",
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
    clockConfirm: "השעות שמחכות לאישור, בשורה של השעון ב'היום'",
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
    lists: "הרשימות",
    nothing: "שום דבר",
  },
  viewers: {
    owner: "הבעלים",
    scheduler: "מנהל שבונה את הסידור",
    lead: "אחראי משמרת",
    worker: "עובד",
    accountant: "מנהלת החשבונות",
    admin: "צוות ConceptApp",
    neighbourOwner: "הבעלים של העסק השכן",
  },
  writes: {
    closeMonth: "סגירת {month} ממסך שעות לשכר",
    pairStation: "נעילת מכשיר כעמדת שעון",
    payslipsDb: "30 תלושי שכר במסד, אחד אחרי השני, כמו שמסך השליחה שולח אותם",
    confirm: "אישור שעות שמחכות, אחד אחד, כאחראי משמרת",
    saveDraft: "שמירת הטיוטה של השבוע הבא",
    publishDb: "החלק של המסד בפרסום הראשון, בלי לשמור",
    publish: "פרסום השבוע הבא לכל הצוות",
    publishChanges: "פרסום שינויים ב-10 משמרות",
    publishChanges40: "פרסום שינויים ב-10 משמרות אחרות, ב-40ms לכל בקשה",
    messageAlone: "הודעה בקבוצת הצוות, 10 פעמים מאותו אדם",
    messagesAtOnce: "5 אנשים שולחים בבת אחת לקבוצת הצוות, 5 פעמים",
    messageUi: "הודעה בקבוצת הצוות, מהמסך שלה",
    chatSync: "הסנכרון של הצ'אט אצל מנהל, אחרי שהגיעה הודעה",
    list: "רשימה של 20 פריטים לכל העובדים",
    import: "הזמנה מרשימה של 300",
    importUndo: "מחיקת ההזמנות של הרשימה",
    import40: "הזמנה מרשימה של 300, ב-40ms לכל בקשה",
    payExport: "הקובץ לשכר של {month}, כמנהלת החשבונות",
    documentEveryone: "מסמך לכל הצוות",
    documentEveryone40: "מסמך לכל הצוות, ב-40ms לכל בקשה",
    upload: "הקבצים של {month} עולים ל-Storage, 150KB כל אחד",
    zip: "כל המסמכים של {month} בקובץ ZIP אחד, כבעלים",
    zip40: "כל המסמכים של {month} בקובץ ZIP אחד, ב-40ms לכל בקשה",
    punchOne: "החתמה אחת בטלפון המואט, מהלחיצה על העיגול עד האישור",
    punchRow: "החתמות ברצף בעמדה אחת, כל אחד מהטלפון שלו",
    rushScan: "החתמות בבת אחת במסד, עם הקוד של העמדה",
    rushOut: "יציאות בבת אחת במסד, עם הקוד של העמדה",
    rushNone: "החתמות בבת אחת במסד, בלי קוד",
    burstSchedule: "עובדים פותחים את הסידור בתוך 10 שניות, כמו אחרי פרסום",
    burstChat:
      "אנשים בקבוצה של הצוות שואלים אם יש בה חדש 4 שניות אחרי כל תשובה, כמו המסך, במשך 2 דקות",
    burstToday:
      "אנשים, קודם מי שאין להם משמרת היום, פותחים את „היום” בתוך 30 שניות, כמו בתחילת משמרת",
  },
  writeTests: {
    payslipsDb: "30 תלושי שכר במסד, והשלושים ואחד בתוך הדקה",
    confirm: "אישור שעות ב„שעות הצוות”",
    saveDraft: "שמירת הטיוטה של השבוע הבא",
    building: "בניית שבוע בהעתקה ובמילוי",
    publish: "פרסום השבוע הבא",
    publishChanges: "פרסום שינויים ב-10 משמרות",
    publishChanges40: "פרסום שינויים ב-10 משמרות, ב-40ms לכל בקשה",
    messages: "הודעות בקבוצת הצוות",
    list: "רשימה לכל העובדים",
    import: "הזמנה מרשימה של 300",
    departments: "שיבוץ אנשים במחלקה",
    payExport: "הקובץ לשכר",
    documentEveryone: "מסמך לכל הצוות",
    payslipsUi: "תלושי שכר ממסך השליחה",
    zip: "הקבצים של החודש שעבר וה-ZIP שלהם",
    punchOne: "החתמה אחת בטלפון המואט",
    punchRow: "החתמות ברצף בעמדה אחת",
    rush: "החתמות בבת אחת במסד",
    burstSchedule: "הסידור בבת אחת",
    burstChat: "הצ'אט בבת אחת",
    burstToday: "„היום” בבת אחת",
    database: "המסד לבד",
  },
  work: {
    payslips: { name: "תלושי שכר, אחד לכל אדם, ממסך השליחה", unit: "תלושים" },
    approvals: { name: "אישור שעות ב„שעות הצוות”", unit: "אישורים" },
    building: {
      name: "בניית שבוע: העתקה מהשבוע שעבר ומילוי מהזמינות",
      unit: "שבועות",
    },
    departments: {
      name: "שיבוץ אנשים במחלקות, מתג לכל אחד",
      unit: "שיבוצים",
    },
    station: {
      name: "התור בעמדת השעון, בתחילת משמרת",
      unit: "אנשים בשער אחד",
    },
  },
  counts: {
    recipients: "נמענים",
    sent: "נשלחו",
    refused: "נדחו",
    confirmed: "אושרו",
    waiting: "הזמנות ממתינות",
    invites: "הזמנות חדשות",
    cancelled: "הזמנות שנמחקו",
    people: "אנשים ברשימה",
    files: "קבצים",
    documents: "מסמכים",
    changed: "אנשים שהשבוע שלהם השתנה",
    told: "קיבלו שורה",
    mismatched: "שורות עם מספר משמרות לא נכון",
    unfilledBefore: "שורות „חסר עובד” לפני",
    unfilledAfter: "שורות „חסר עובד” אחרי",
    shifts: "משמרות",
    assignments: "שיבוצים",
    status: "קוד התשובה",
    succeeded: "הצליחו",
    failed: "נכשלו",
    errors: "לא נענו כמו שצריך",
    punched: "נרשמו",
    peopleAtOnce: "אנשים",
    connections: "חיבורים למסד",
    holders: "עורכי השעון שמקבלים שורה על כל החתמה בלי קוד",
    peakConnections: "חיבורים למסד בשיא",
    peakActive: "פקודות שרצו במסד בבת אחת בשיא",
    peakWaiting: "פקודות שחיכו בשיא",
    peakLocks: "חיכו לנעילה בשיא",
    medianActive: "פקודות שרצו בחציון של השניות",
  },
  checks: {
    payslipsSent: "30 התלושים יצאו, עם שורה אחת לכל אחד",
    payslipsRefused: "התלוש ה-31 באותה דקה נדחה, כי אפשר רק 30 בדקה",
    confirmed: "כל אישור של שעות עבר",
    saved: "הטיוטה נשמרה",
    publishDbLines: "בכל דגימה במסד הפרסום כתב את אותן שורות, ואז בוטל",
    publishedLines:
      "הפרסום כתב שורה לכל אחד בצוות חוץ ממי שפרסם, כל אחת עם המשמרות שלו בשבוע",
    changedLines: "פרסום השינויים כתב שורה רק למי שהשבוע שלו השתנה",
    messageLines: "כל הודעה בקבוצת הצוות כתבה שורה לכל אחד חוץ מהשולח",
    noDeadlock: "בלי נעילה הדדית כשחמישה שולחים בבת אחת",
    documentRecipients:
      "המסמך לכל הצוות הגיע לכל אחד חוץ מהשולח, עם שורה לכל אחד",
    listPeople: "הרשימה הגיעה לכל העובדים",
    imported: "הייבוא עשה 300 הזמנות, ואף אחת לא נשלחה",
    importUndone: "מחיקת ההזמנות סגרה את כל ה-300 לפני הייבוא השני",
    exportFile: "הקובץ לשכר ירד",
    uploaded: "כל הקבצים של החודש עלו",
    zipComplete: "ב-ZIP כל המסמכים של החודש",
    untouched: "עסק הבדיקה כמו שהוא נבנה: אף פעולה של הרצה קודמת לא שינתה אותו",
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
    punched: "כל החתמה של התור נרשמה, סרוקה בעמדה של ההרצה",
    rushScanAll: "כל ההחתמות בבת אחת עם הקוד של העמדה הצליחו",
    rushOutAll: "כל היציאות בבת אחת הצליחו",
    rushNoneAll: "כל ההחתמות בבת אחת בלי קוד הצליחו",
    rushScanLines: "החתמות עם הקוד לא כתבו אף שורה של שעות שמחכות לאישור",
    rushNoneLines: "כל החתמה בלי קוד כתבה שורה לכל מי שעורך את השעון",
    rushNoDeadlock: "בלי נעילה הדדית כשמחתימים בבת אחת",
    burstScheduleAnswered: "כל מי שפתח את הסידור בבת אחת קיבל אותו",
    burstChatAnswered: "כל שאלה של הצ'אט בבת אחת נענתה",
    burstTodayAnswered: "כל מי שפתח את „היום” בבת אחת קיבל אותו",
    neighbourIsolated: "הבעלים של העסק השכן לא קוראים אף שורה של עסק הבדיקה",
    plansShape:
      "כל קריאה שנמדדה במסד היא בצורה ש-PostgREST הריץ, ו-PostgREST ענה עליה",
  },
  /** Why a check could not be made this run: it neither passed nor failed. */
  untested: {
    notInsideMinute: "30 התלושים לקחו יותר מדקה, אז ה-31 לא היה בתוך הדקה",
    noneWaiting: "אף רישום של החודש לא חיכה לאישור, אז אף אישור לא נלחץ",
    noStatements:
      "אי אפשר לאפס ולקרוא את pg_stat_statements בהרצה הזאת, אז הצורה לא הושוותה",
    nobody: "בעסק בגודל הזה אף אחד לא היה פנוי לזה",
    notKept:
      "הפקודה ש-PostgREST הריץ לקריאה הזאת לא נמצאה ב-pg_stat_statements",
    noSession: "לא הייתה כניסה של מי שקורא את זה, אז PostgREST לא נשאל",
    timedOut:
      "המסד עצר את הקריאה כשנגמר הזמן של התפקיד, ו-pg_stat_statements לא שומר פקודה שנכשלה",
  },
  /** A write's notes on the page (WriteNote's keys); their English twins go to result.json too. */
  notes: {
    notQuiet:
      "Supabase לא נרגע לפני הפעולה, אז אולי נספרו בה גם בקשות של משהו שרץ לפניה",
    notQuietSync: "Supabase לא נרגע לפני הסנכרון",
    background:
      "בזמן הפעולה הדף טען מראש {prefetches} קישורים וסנכרן את הצ'אט {syncs} פעמים, והבקשות שלהם ל-Supabase נספרו בבקשות שלה",
    notInsideMinute: "30 התלושים לקחו יותר מדקה, אז ה-31 לא היה בתוך הדקה",
    fewWaiting: "רק {n} רישומים של החודש חיכו לאישור במסך",
    perApproval: "הבקשות הן של כל אישור לבד, בממוצע",
    rolledBack: "כל דגימה בעסקה שבוטלה: שום דבר ממנה לא נשאר",
    replaced:
      "המסד דחה את השבוע כפי שנקרא ({why}), אז הוא נשלח כהחלפה, בלי המזהים ובלי מה שנראה ממנו",
    shownFirst:
      "ההודעה הופיעה על המסך אחרי {ms}ms, והזמן הוא עד שגם הפעולה נענתה",
    noVersion: "הסנכרון הראשון של המנהל לא החזיר גרסה",
    sameShifts:
      "המשמרות של הפרסום הקודם לא היו ידועות, אז ייתכן שאלה אותן משמרות",
    fileType: "סוג הקובץ: {type}",
    fromPress:
      "מהלחיצה עד הדף של המסמך: קודם הקובץ עולה, ואז המסמך, כמו שהמסך שולח אותם",
    uploads:
      "{n} בבת אחת, ישר ל-Storage עם המפתח הסודי של המסד המקומי: השורות של המסמכים נשארו בגודל של הדוגמה, כך שמקום המסמכים של העסק נשאר כמו שהבנייה השאירה אותו",
    noPid: "לא נרשם מספר התהליך של השרת, אז הזיכרון שלו לא נמדד",
    zipEntries:
      "הקבצים נספרו מהרשומה האחרונה של ה-ZIP: כל קובץ של החודש, ועוד הרשימה שלהם",
    other: "הערה מהבדיקה: {text}",
    late: "חלק מהבקשות יצאו עד {ms}ms אחרי הזמן שלהן, כי המחשב של ההרצה היה עסוק",
    fewer: "רק {n} אנשים היו פנויים לזה, ולא {wanted}",
    hidden:
      "pg_stat_activity לא הראה להרצה את המצב של עד {n} חיבורים, אז מה שרץ ומה שחיכה במסד נספרו בפחות",
    noChatVersion:
      "ל-{n} אנשים לא חזרו הגרסה של הצ'אט וההודעה האחרונה בקבוצה של הצוות, אז הם לא שאלו",
    backedOff:
      "כמו במסך, אחרי תשובה שלא הייתה תשובה אותו אדם חיכה פי 2 לפני השאלה הבאה, עד דקה, ולכן יצאו {sent} שאלות",
    stillRunning:
      "{n} בקשות ל-Supabase עוד רצו כשהבקשות של העומס נספרו, ולכן הן לא נספרו באף עומס: הבקשות ל-Supabase וה-500 שלו כאן נספרו בפחות",
    viaPostgres:
      "נשלח ישר למסד, ולא דרך PostgREST: הפונקציה רצה כמי שיצר אותה בכל מקרה, אבל העבודה של PostgREST על כל קריאה לא בפנים",
    throttledOne:
      "בטלפון המואט: מעבד איטי פי 4 ו-4G איטי, גם בפתיחת השעון וגם בהחתמה",
    unthrottledRow:
      "הטלפונים של התור בלי האטה, כדי שמאה ייכנסו בזמן: ההחתמה האחת בטלפון המואט כתובה לבד",
    rowStopped:
      "התור נעצר אחרי {n} מתוך {wanted}, כי ההחתמה הבאה לא הייתה נכנסת בזמן של הבדיקה: הזמנים, הבדיקה והתור בעמדה הם של מי שהגיע לעמדה",
  },
  /** The bell's kinds a write touches, as the page names them; any other by its key. */
  kinds: {
    "schedule.published": "הסידור פורסם",
    "schedule.changed": "הסידור השתנה",
    "schedule.unfilled": "חסר עובד",
    "chat.group": "הודעה בקבוצה",
    "chat.direct": "הודעה אישית",
    "chat.announcement": "הודעה מההנהלה",
    "documents.sent": "מסמך חדש",
    "documents.to_confirm": "מסמך שצריך לאשר",
    "documents.received": "מסמך שהגיע לעסק",
    "lists.sent": "רשימה חדשה",
    "clock.confirm": "שעות שמחכות לאישור",
  },
  /** The database's reads (./plans.ts, READS), as the page names them. */
  reads: {
    payFirst: "הדף הראשון של חלון השכר (4 חודשים של שעות)",
    payLast: "הדף האחרון של חלון השכר",
    open: "מי במשמרת עכשיו, ב„היום”",
    corrections: "התיקונים של 100 רישומים, מהיומן",
    chatVersionManager: "הגרסה של הצ'אט",
    chatVersionWorker: "הגרסה של הצ'אט",
    chatStampWorker: "החותמת של הקבוצה של הצוות, בסנכרון של הצ'אט",
    chatStampManager: "החותמת של הקבוצה של הצוות, בסנכרון של הצ'אט",
    chatPageWorker: "ההודעות החדשות בקבוצה של הצוות, מ-10 שניות לפני האחרונה",
    chatSyncWorker: "הסנכרון של הקבוצה של הצוות, בקריאה אחת",
    chatSyncManager: "הסנכרון של הקבוצה של הצוות, בקריאה אחת",
    weekShifts: "המשמרות של השבוע הבא, בבניית השבוע",
    adminBusiness: "הדף של העסק בקונסולה",
    liveSwaps: "בקשות ההחלפה החיות",
    feedFirst: "יומן הפעולות, הדף הראשון",
    feedFifth: "יומן הפעולות, הדף החמישי",
    toConfirmFirst: "שעות לאישור מתחילת החודש שעבר, הדף הראשון",
    toConfirmLast: "שעות לאישור מתחילת החודש שעבר, הדף האחרון",
    toConfirmCount: "שעות לאישור מתחילת החודש שעבר, נספרות במסד",
    readers: "מי קרא את ההודעה האחרונה מההנהלה",
    storage: "המקום של כל העסקים, בדף הראשי של הקונסולה",
    bell: "הפעמון: השורות שלא נקראו, נספרות במסד",
    neighbourFeed: "העסק השכן: יומן הפעולות",
    neighbourEntries: "העסק השכן: חלון השכר",
    neighbourToConfirm: "העסק השכן: שעות לאישור",
    neighbourBell: "העסק השכן: הפעמון",
  },
  /** Times a write says apart from its own (WriteMeasure's `apartMs`). */
  apart: {
    open: "פתיחת השעון",
    camera: "פתיחת המצלמה",
    decode: "הפענוח של המצלמה המדומה",
    send: "ההחתמה עצמה, מהשליחה עד האישור",
    alone: "אדם אחד לבד",
    head: "ה-p90 עד תחילת התשובה",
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
      "מה שהכי רחוק מהקו של שבור ראשון, מסך או פעולה: כך נקבע הסדר של ה-PR-ים שמתקנים.",
    brokenLine: "{screen}: {metrics}",
    brokenMetric: "{metric} {width}, {value} (שבור מעל {broken})",
    brokenNone: "אף מסך ואף פעולה לא שבורים.",
    checks: "בדיקות שחייבות לעבור",
    notTested: "לא נבדק ({why})",
    writes: "פעולות",
    writeLine: "{write}: {seconds}",
    writeSkipped: "{write}: כבר היה, לא נמדד",
    writesIntro:
      "הפעולות רצות אחרי כל הדגימות של המסכים, במחשב, כך ששום מסך לא קורא את התוצאה שלהן. לכל פעולה הזמן שלה: ברוב הפעולות מהלחיצה עד שהמסך אומר שזה נעשה; במה שנעשה במסד, הזמן של הקריאות למסד עצמן; בפעולה שמחכה ל„ביטול”, מהרגע שיצאה, וההמתנה כתובה לידה; ובקבצים שיורדים או עולים (הקובץ לשכר, ה-ZIP, הקבצים של החודש), מהבקשה הראשונה עד הבית האחרון. פעולה שנעשתה כמה פעמים אומרת כמה. בכל פעולה נבדק מה שנכתב: אף שורה לא יצאה לטלפון ואף קוד SMS לא נוצר. מייל לא יכול לצאת, כי לאפליקציה אין שולח מיילים. ב-40ms לכל בקשה רצות שוב הפעולות ששולחות הרבה בקשות זו אחרי זו, והן הערכה לאתר המתארח, לא מדידה שם.",
    writeDone: "{write}: {seconds}{band}.",
    writeOutOfTime:
      "{write}: לא נעשה, כי לא נשאר לו זמן בהרצה (לפעולות יש את החלק האחרון של הזמן, אחרי המסכים)",
    writeBand: " ({band}, תקין עד {fine})",
    writeMetric: "{metric}: {value} ({band}, תקין עד {fine})",
    writeMetrics: {
      ms: "הזמן",
      median: "החציון",
      p90: "ה-p90",
      bodyBytes: "גוף הפעולה",
      requests: "בקשות ל-Supabase",
      waves: "גלים של בקשות",
      lines: "שורות בפעמון",
      p90OverAlone: "ה-p90 מול אדם אחד לבד (פי)",
    },
    writeCalls: "{requests} בקשות ל-Supabase ב-{waves} גלים",
    writeRequests: "{requests} בקשות ל-Supabase",
    writeRowHead:
      "{write}: {seconds} לכל התור בהרצה, עם הדפדפן החדש של כל אחד והקריאה של הקוד מהעמדה.",
    writeRushHead:
      "{write}: 9 מתוך 10 נרשמו תוך {p90} מתחילת העומס, והאחרון אחרי {last}. זה רק החלק של המסד: בלי הטלפון, בלי השרת של האפליקציה ובלי PostgREST.",
    writeBurstHead:
      "{write}: 9 מתוך 10 קיבלו תשובה תוך {p90}, ואדם אחד לבד מקבל אותה תוך {alone}. כל העומס נמשך {seconds}.",
    writeBurstFewHead:
      "{write}: רק {answered} מתוך {sent} קיבלו תשובה כמו שצריך תוך {within} שניות, ואדם אחד לבד מקבל אותה תוך {alone}. כל העומס נמשך {seconds}.",
    writeBody: "גוף הפעולה {bytes}",
    writeAnswer: "התשובה {bytes}",
    writeSent: "עלו {bytes} בסך הכול",
    writeSamples: "{n} פעמים: חציון {median}, p90 {p90}",
    writeLines: "{n} שורות בפעמון ({kinds}), {pushing} מהן לטלפון",
    writeNoLines: "בלי שורות בפעמון",
    writeMemory: "הזיכרון של השרת בשיא {mb}",
    writeLocks: "עד {waits} חיכו לנעילה בבת אחת, {deadlocks} נעילות הדדיות",
    writeHeld: "חיכה {seconds} ל„ביטול” לפני שנשלח",
    writeNotes: "הערות: {notes}",
    work: "העבודה של האנשים בעסק של {people}",
    workIntro:
      "חלק קטן מכל משימה נעשה דרך המסכים של היום, נספר בלחיצות ובזמן, ומוכפל לכל העסק. זה חשבון מהחלק, לא מדידה של כל המשימה. הזמן הוא של האפליקציה: מהלחיצה עד שהיא ענתה, ובתלושים גם הטעינה של מסך השליחה לכל תלוש. הוא לא כולל לקרוא, לבחור או לחפש את האדם הנכון ברשימה, ולכן הלחיצות והדקות הן לפחות.",
    workLine:
      "{task}: {done} ב-{taps} לחיצות ו-{seconds}. בעסק הזה {whole} {unit}{period} הם לפחות {wholeTaps} לחיצות וכ-{minutes} דקות בקצב הזה.{cap}",
    workCap: " ובכל מקרה לא פחות מ-{capMinutes} דקות, כי אפשר רק {cap} בדקה.",
    workPeriod: " (כל מה שמחכה לאישור, מ-{days} הימים האחרונים)",
    workBuilding:
      "{task}: {taps} לחיצות ו-{seconds}. אחרי ההעתקה והמילוי עוד {short} משמרות חסרות עובד ({open} מקומות פנויים).",
    workNot: "{task}: לא נמדד ({why}).",
    workShiftChange:
      "תחילת משמרת, לשרת הכניסה: {server} חידושי כניסה מהשרת לכל מי שפותח את האפליקציה, כלומר {all} כשכל {staff} האנשים פותחים אותה תוך 5 דקות, מול {limit} לכל האתר.",
    cost: "המקום בחודש, בחשבון ולא במדידה",
    costStorage:
      "תלושים של {kb}KB לכל אחד מהצוות הם כ-{mb}MB בחודש: מקום של 50MB למסמכים מתמלא תוך כ-{m50} חודשים, ושל 200MB תוך כ-{m200}. אחרי זה העסק לא יכול לשלוח אף מסמך, גם לא תלוש או נוהל, ושום מסמך לא נמחק לבד כדי לפנות מקום.",
    costChat:
      "בצ'אט, ב-{pictures} תמונות ביום של {pkb}KB, מקום של 100MB לקבצים מחזיק כ-{d100} ימים, ושל 200MB כ-{d200}. אחר כך הקבצים הישנים נמחקים.",
    costUploaded:
      "בהרצה הזאת עלו בפועל {files} קבצים של {month}, {mb} בסך הכול. במסד הם נשארו בגודל של הדוגמה: אילו נספרו ב-150KB, מקום המסמכים היה מתמלא, וההרצה לא הייתה יכולה לשלוח אחריהם אף מסמך.",
    partClock:
      "בעבודה הזאת: השעון, המסד לבד והטעינות בבת אחת (חלק 3b). המסכים והפעולות הכבדות של אותו גודל נמדדים בעבודה השנייה שלו, על עסק בדיקה משלה.",
    partScreens:
      "בעבודה הזאת: המסכים והפעולות הכבדות. השעון, המסד לבד והטעינות בבת אחת של אותו גודל נמדדים בעבודה השנייה שלו (חלק 3b), על עסק בדיקה משלה.",
    loadsOutOfTime:
      "{write}: לא נעשה, כי לא נשאר לו זמן בהרצה (לכל חלק של העבודה יש חלק מהזמן, כדי שהיא תיגמר בתוך הזמן שלה)",
    loadsSignInWait:
      "{write}: לא נעשה, כי הכניסות של האנשים שלו היו מחכות {wait} למגבלה של שרת הכניסה, ואחרי זה לא היה נשאר לו זמן בהרצה",
    writeApart: "{name}: {seconds}",
    clock: "השעון",
    clockIntro:
      "החתמות כמו בשער: אחת בטלפון המואט, החתמות ברצף בעמדה אחת, כל אחד מהטלפון שלו, ומאה בבת אחת ישר במסד, עם הקוד של העמדה ובלי קוד. הזמן של החתמה הוא מהלחיצה על העיגול עד שהטלפון אומר שנרשמה כניסה, בלי הפענוח של המצלמה המדומה, שכתוב לידו: מצלמה של טלפון אמיתי מפענחת אחרת. העמדה היא מכשיר של העסק שננעל בהרצה הזאת. ההחתמות נשארות במסד עד שעסק הבדיקה נבנה מחדש.",
    bursts: "בבת אחת",
    burstsIntro:
      "בקשות רגילות עם הכניסות של האנשים, בלי דפדפן, כך שהמחשב של ההרצה פנוי לשרת. האנשים הם קודם מי שאין להם משמרת היום (ב-300 כולם), כך ש„היום” שלהם לא קורא משמרת שלהם ומי שעובד בה. מסך נחשב לתשובה רק כשהכותרת שלו בה: האפליקציה עונה 200 לפני שהמסך נבנה. לכל עומס: הזמן של השרת לכל בקשה, עד הבית האחרון של התשובה, מול אותה בקשה של אדם אחד לבד; מה שלא נענה, ובקשה שלא נענתה תוך 30 שניות נעצרת ונספרת ככזאת; ומה שהמסד עשה בכל שנייה. המאגר של החיבורים כאן הוא של המסד המקומי, ובאתר המתארח הוא לפי גודל המחשב שלו.",
    plans: "המסד לבד",
    plansIntro:
      "כל קריאה שגדלה עם העסק, בצורה ש-PostgREST שולח אותה, נמדדת במסד כמו שהאדם שלה קורא אותה, עם ההרשאות שלו (EXPLAIN ANALYZE): כמה שורות חזרו, כמה נבדקו, כמה בלוקים נמצאו בזיכרון וכמה נקראו מהדיסק, וכמה זמן. לידה, אותה קריאה ששאלו את PostgREST עצמו, כאותו אדם. אחרי הבנייה הכול במסד המקומי כבר בזיכרון: מה שנמצא כאן בזיכרון, מחשב קטן של אתר מתארח יכול לקרוא מהדיסק.",
    planLine:
      "{read}, {viewer}{page}: {rows}{ratio}, {ms} ({band}, תקין עד {fine}){timeout}; בזיכרון {hit} בלוקים ומהדיסק {disk}{helpers}.{rest}{shape}",
    planPage: " (דף {page} מתוך {pages})",
    planReturned: "{n} שורות חזרו",
    planReturnedOne: "שורה אחת חזרה",
    planEmbedded: " (ועוד {n} שמצורפות אליהן)",
    planExamined: " ו-{n} נבדקו",
    planExaminedAbout:
      " וכ-{n} נבדקו (פלוס מינוס {slack}: Postgres 17 נותן לסריקה שרצה כמה פעמים ממוצע מעוגל של שורות לכל פעם)",
    planExaminedInside:
      " (השורות שנבדקו הן בתוך פונקציה, ש-EXPLAIN לא רואה לתוכה, ולכן אי אפשר לספור אותן)",
    planRatio: ", {ratio} שנבדקו לכל אחת שחזרה ({band})",
    planBandOther: "{band}, ואולי {other} בגלל העיגול",
    planNeighbour:
      ", פי {ratio} מכל {own} השורות שיש לעסק השכן בטבלה ובמה שמצורף אליה, {verdict} ({band}, תקין עד פי 2)",
    planNeighbourOwn: "כלומר לא יותר ממה שיש לו",
    planNeighbourBeyond: "כלומר כ-{extra} שורות מעבר לשלו",
    planTimeout: ", {share}% מ-{limit} שהתפקיד מקבל לפני שהמסד עוצר את הפקודה",
    planHelpersExact: "; {calls} קריאות לפונקציות עזר, בדיוק",
    planHelpersEstimated: "; כ-{calls} קריאות לפונקציות עזר, בהערכה מהשורות",
    planRest: " דרך PostgREST: {status} אחרי {seconds}{code}.",
    planRestCode: ", קוד {code}",
    planRestTimeout:
      " דרך PostgREST: {status} אחרי {seconds}, כי המסד עצר את הפקודה כשנגמר הזמן של התפקיד.",
    planShapeDiffers:
      " הצורה שהועתקה שונה ממה ש-PostgREST הריץ: {differences}.",
    planShapeUnchecked: " הצורה לא הושוותה: {why}.",
    planTimeouts:
      "הזמן שכל תפקיד מקבל לפני שהמסד עוצר פקודה שלו (statement_timeout): {list}. באתר המתארח אותו זמן, על מחשב איטי יותר.",
    planNoTimeout: "בלי גבול",
    planMetrics: {
      statement: "הזמן של הפקודה",
      examined: "שורות שנבדקו לכל אחת שחזרה",
      neighbour: "שורות מול כל השורות של העסק השכן",
    },
    workStation:
      "{task}: {done} החתמות ברצף, מטלפונים בלי האטה: כ-{share} של האפליקציה לכל אחד, בלי הפענוח של המצלמה המדומה. ב-{whole} {unit}, אחד אחרי השני, זה כ-{minutes} דקות של האפליקציה.{slowed} כל התור לפי ההערכה, 7 עד 10 שניות לאדם, הוא {low} עד {high} דקות.",
    workStationSlowed:
      " בטלפון המואט כ-{share} לכל אחד, כלומר כ-{minutes} דקות.",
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
    requests: "הבקשות של כל טעינה, אחת אחת (היום ושעות לשכר)",
    requestsIntro:
      "לכל מסך של היום ושל שעות לשכר, בכל רוחב, הטעינה הרגילה הראשונה: הבקשות ל-Supabase לפי סוג, השורות לפי סוג (הכי הרבה), השרשרת הארוכה ביותר של בקשות שכל אחת מתחילה אחרי שהקודמת נגמרה (ממנה עשויים הגלים; קריאה של כמה דפים זה אחר זה מקופלת לאחת, עם הזמן של כולם, ובסוגריים כמה זמן השרת עבד בין קישור לקישור), והבקשות האיטיות ביותר.",
    requestsLine:
      "{screen}, {width}: {count} בקשות, {waves} גלים, {rows} שורות.",
    requestsKinds: "לפי סוג: {list}.",
    requestsRows: "השורות לפי סוג: {list}.",
    requestsChain: "השרשרת הארוכה ({n}): {list}.",
    requestsSlowest: "האיטיות ביותר: {list}.",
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
    "team.rest": "the team, everyone",
    "team.person": "one person of the team",
    "console.business": "the business's page in the console",
    "documents.send": "sending a document",
    clock: "the clock, a worker's",
    "clock.team": "the team's hours, a shift lead's",
    "clock.team.rest": "the team's hours, every entry waiting, a shift lead's",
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
    "lists.one": "a list sent to every worker",
    "documents.office": "the documents list, the owner's",
    "console.home": "the console's home",
    swaps: "approving swaps",
    insights: "last month's analytics, the owner's",
  },
  interactions: {
    payPerson: "opening the last person's month, in the list or the table",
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
    rest: "showing every entry waiting for approval",
    nextWeek: "going to next week",
    olderPage: "the page before",
    department: "opening the biggest department's people",
    answers: "showing every answer",
    teamRest: "showing everyone on the team",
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
    flightDecoded: "of it, the data, the messages in it, decoded",
    markupDecoded: "of it, the page without the data, decoded",
    messagesBrotli: "the messages (brotli)",
    messagesDecoded: "the messages, decoded",
    messagesSpans: "how many times the messages are in the page",
    flightScripts: "the data's scripts",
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
    clockConfirm: "the hours waiting for approval, in Today's clock row",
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
    lists: "the lists",
    nothing: "nothing",
  },
  viewers: {
    owner: "the owner",
    scheduler: "a scheduling manager",
    lead: "a shift lead",
    worker: "a worker",
    accountant: "the accountant",
    admin: "the ConceptApp team",
    neighbourOwner: "the neighbour's owner",
  },
  writes: {
    closeMonth: "closing {month} from the pay screen",
    pairStation: "locking a device as the clock station",
    payslipsDb:
      "30 payslips in the database, one after another, as the send screen sends them",
    confirm: "approving waiting hours one by one, as a shift lead",
    saveDraft: "saving next week's draft",
    publishDb: "the database's part of the first publish, rolled back",
    publish: "publishing next week to the whole staff",
    publishChanges: "publishing changes to 10 shifts",
    publishChanges40:
      "publishing changes to 10 other shifts, at 40 ms a request",
    messageAlone: "a message in the team group, 10 times from one person",
    messagesAtOnce: "5 people sending to the team group at once, 5 times",
    messageUi: "a message in the team group, from its screen",
    chatSync: "a manager's chat sync, after a message came",
    list: "a list of 20 items to every worker",
    import: "inviting a list of 300",
    importUndo: "removing the list's invites",
    import40: "inviting a list of 300, at 40 ms a request",
    payExport: "the payroll file for {month}, as the accountant",
    documentEveryone: "a document to the whole staff",
    documentEveryone40: "a document to the whole staff, at 40 ms a request",
    upload: "the files of {month} put up to Storage, 150 KB each",
    zip: "every document of {month} in one ZIP, as the owner",
    zip40: "every document of {month} in one ZIP, at 40 ms a request",
    punchOne:
      "one punch on the slowed phone, from the tap on the circle to the confirmation",
    punchRow: "punches in a row at one station, each from their own phone",
    rushScan: "punches at once in the database, with the station's code",
    rushOut: "clock-outs at once in the database, with the station's code",
    rushNone: "punches at once in the database, without a code",
    burstSchedule: "workers open the schedule within 10 s, as after a publish",
    burstChat:
      "people in the team group ask whether it has news 4 s after each answer, as the screen does, for 2 minutes",
    burstToday:
      "people, first those with no shift today, open Today within 30 s, as at a shift change",
  },
  writeTests: {
    payslipsDb: "30 payslips in the database, and the 31st inside the minute",
    confirm: "approving hours on the team's hours",
    saveDraft: "saving next week's draft",
    building: "building a week by a copy and a fill",
    publish: "publishing next week",
    publishChanges: "publishing changes to 10 shifts",
    publishChanges40: "publishing changes to 10 shifts, at 40 ms a request",
    messages: "messages in the team group",
    list: "a list to every worker",
    import: "inviting a list of 300",
    departments: "placing people in a department",
    payExport: "the payroll file",
    documentEveryone: "a document to the whole staff",
    payslipsUi: "payslips from the send screen",
    zip: "last month's files and their ZIP",
    punchOne: "one punch on the slowed phone",
    punchRow: "punches in a row at one station",
    rush: "punches at once in the database",
    burstSchedule: "the schedule at once",
    burstChat: "the chat at once",
    burstToday: "Today at once",
    database: "the database alone",
  },
  work: {
    payslips: {
      name: "payslips, one person each, from the send screen",
      unit: "payslips",
    },
    approvals: {
      name: "approving hours on the team's hours",
      unit: "approvals",
    },
    building: {
      name: "building a week: a copy of last week and a fill from availability",
      unit: "weeks",
    },
    departments: {
      name: "placing people in departments, a switch each",
      unit: "placements",
    },
    station: {
      name: "the queue at the clock's station, at a shift's start",
      unit: "people at one gate",
    },
  },
  counts: {
    recipients: "recipients",
    sent: "sent",
    refused: "refused",
    confirmed: "approved",
    waiting: "invites waiting",
    invites: "new invites",
    cancelled: "invites removed",
    people: "people on the list",
    files: "files",
    documents: "documents",
    changed: "people whose week changed",
    told: "given a line",
    mismatched: "lines with a wrong count of shifts",
    unfilledBefore: "“short of people” lines before",
    unfilledAfter: "“short of people” lines after",
    shifts: "shifts",
    assignments: "placements",
    status: "the answer's status",
    succeeded: "succeeded",
    failed: "failed",
    errors: "not answered as they should be",
    punched: "recorded",
    peopleAtOnce: "people",
    connections: "connections to the database",
    holders: "clock editors told of each punch without a code",
    peakConnections: "connections to the database at the peak",
    peakActive: "statements running at once at the peak",
    peakWaiting: "statements waiting at the peak",
    peakLocks: "waiting on a lock at the peak",
    medianActive: "statements running at the median second",
  },
  checks: {
    payslipsSent: "the 30 payslips went, a line each",
    payslipsRefused:
      "the 31st payslip inside the same minute was refused: 30 a minute at most",
    confirmed: "every approval of hours went through",
    saved: "the draft was saved",
    publishDbLines:
      "each database sample of the publish wrote the same lines, then rolled back",
    publishedLines:
      "the publish wrote a line to everyone on the staff but whoever published, each with their own shifts in the week",
    changedLines:
      "publishing the changes wrote a line only to those whose week changed",
    messageLines:
      "every message in the team group wrote a line to everyone but its sender",
    noDeadlock: "no deadlock with five sending at once",
    documentRecipients:
      "the document to the whole staff reached everyone but its sender, a line each",
    listPeople: "the list reached every worker",
    imported: "the import made 300 invites, none of them sent",
    importUndone:
      "taking the import back closed all 300 before the second import",
    exportFile: "the payroll file came",
    uploaded: "every file of the month went up",
    zipComplete: "the ZIP held every document of the month",
    untouched:
      "the test business as it was made: no earlier run's writes changed it",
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
    punched:
      "every punch of the queue was recorded, scanned at the run's station",
    rushScanAll: "every punch at once with the station's code succeeded",
    rushOutAll: "every clock-out at once succeeded",
    rushNoneAll: "every punch at once without a code succeeded",
    rushScanLines:
      "the punches with the code wrote no line of hours waiting for approval",
    rushNoneLines:
      "each punch without a code wrote a line for everyone who edits the clock",
    rushNoDeadlock: "no deadlock when people punch at once",
    burstScheduleAnswered: "everyone who opened the schedule at once got it",
    burstChatAnswered: "every ask of the chat at once was answered",
    burstTodayAnswered: "everyone who opened Today at once got it",
    neighbourIsolated:
      "the neighbour's owner reads no row of the test business",
    plansShape:
      "every read measured in the database is in the shape PostgREST ran, and PostgREST answered it",
  },
  untested: {
    notInsideMinute:
      "the 30 payslips took more than a minute, so the 31st was not inside the minute",
    noneWaiting:
      "no entry of this month was waiting for approval, so no approval was pressed",
    noStatements:
      "pg_stat_statements can't be reset and read in this run, so the shape was not compared",
    nobody: "nobody in a business of this size was free for it",
    notKept:
      "the statement PostgREST ran for this read was not among pg_stat_statements'",
    noSession: "there was no sign-in of its reader, so PostgREST was not asked",
    timedOut:
      "the database stopped the read when its role's time ran out, and pg_stat_statements keeps no statement that failed",
  },
  notes: {
    notQuiet:
      "Supabase was never quiet before the write, so requests of something before it may be counted in it",
    notQuietSync: "Supabase was never quiet before the sync",
    background:
      "during the write the page prefetched {prefetches} links and synced the chat {syncs} times, and their Supabase requests are counted in its requests",
    notInsideMinute:
      "the 30 payslips took more than a minute, so the 31st was not inside the minute",
    fewWaiting: "only {n} entries of this month were waiting on the screen",
    perApproval: "the requests are each approval's own, on average",
    rolledBack: "each sample in a transaction rolled back: nothing of it stays",
    replaced:
      "the database refused the week as read ({why}), so it was sent as a replace, without ids or what was seen of it",
    shownFirst:
      "the message showed on the screen after {ms} ms, and the time is until the action was answered too",
    noVersion: "the manager's first sync brought no version",
    sameShifts:
      "the shifts of the publish before were not known, so these may be the same shifts",
    fileType: "the file's type: {type}",
    fromPress:
      "from the press to the document's page: the file goes up, then the document, as the screen sends them",
    uploads:
      "{n} at a time, straight to Storage with the local stack's secret key: the documents' rows kept the sample's size, so the business's document space is as the seed left it",
    noPid: "no pid of the server was recorded, so its memory was not measured",
    zipEntries:
      "the files counted from the ZIP's last record: every file of the month, and their list",
    other: "a note of the run: {text}",
    late: "some requests went up to {ms} ms after their time, the run's machine being busy",
    fewer: "only {n} people were free for it, not {wanted}",
    hidden:
      "pg_stat_activity hid the state of up to {n} connections from the run, so what ran and what waited read low",
    noChatVersion:
      "{n} people got no chat version or newest team message back, so they did not ask",
    backedOff:
      "as on the screen, after an answer that wasn't one the same person waited twice as long before the next ask, up to a minute, so {sent} asks went",
    stillRunning:
      "{n} Supabase requests were still running when the burst's were counted, so they are counted in no burst: its Supabase requests and their 500s read low",
    viaPostgres:
      "sent straight to the database, not through PostgREST: the function runs as its owner either way, but PostgREST's own work for each call is not in it",
    throttledOne:
      "on the slowed phone: a 4× slower CPU and slow 4G, for opening the clock and for the punch",
    unthrottledRow:
      "the queue's phones without a slowdown, so a hundred fit in time: the one punch on the slowed phone is said apart",
    rowStopped:
      "the queue stopped after {n} of {wanted}, the next punch not fitting in the test's time: the times, the check and the station's queue are of those who reached the station",
  },
  kinds: {
    "schedule.published": "schedule published",
    "schedule.changed": "schedule changed",
    "schedule.unfilled": "short of people",
    "chat.group": "group message",
    "chat.direct": "direct message",
    "chat.announcement": "announcement",
    "documents.sent": "new document",
    "documents.to_confirm": "document to confirm",
    "documents.received": "document for the business",
    "lists.sent": "new list",
    "clock.confirm": "hours waiting for approval",
  },
  reads: {
    payFirst: "the pay window's first page (4 months of hours)",
    payLast: "the pay window's last page",
    open: "who is on the clock now, on Today",
    corrections: "the corrections of 100 entries, from the log",
    chatVersionManager: "the chat's version",
    chatVersionWorker: "the chat's version",
    chatStampWorker: "the team group's stamp, in the chat's sync",
    chatStampManager: "the team group's stamp, in the chat's sync",
    chatPageWorker:
      "the team group's new messages, from 10 seconds before the newest",
    chatSyncWorker: "the team group's sync, in one read",
    chatSyncManager: "the team group's sync, in one read",
    weekShifts: "next week's shifts, on the builder",
    adminBusiness: "the business's page in the console",
    liveSwaps: "the live swap requests",
    feedFirst: "the activity log, its first page",
    feedFifth: "the activity log, its fifth page",
    toConfirmFirst:
      "hours to approve since the start of last month, the first page",
    toConfirmLast:
      "hours to approve since the start of last month, the last page",
    toConfirmCount:
      "hours to approve since the start of last month, counted in the database",
    readers: "who read the newest announcement",
    storage: "every business's space, on the console's home",
    bell: "the bell: the lines not read, counted in the database",
    neighbourFeed: "the neighbour: the activity log",
    neighbourEntries: "the neighbour: the pay window",
    neighbourToConfirm: "the neighbour: hours to approve",
    neighbourBell: "the neighbour: the bell",
  },
  apart: {
    open: "opening the clock",
    camera: "opening the camera",
    decode: "the stand-in camera's decode",
    send: "the punch itself, from sending to the confirmation",
    alone: "one person alone",
    head: "the p90 to the answer's head",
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
      "What is farthest past its broken line first, a screen or a write: the order the fixing PRs take.",
    brokenLine: "{screen}: {metrics}",
    brokenMetric: "{metric} {width}, {value} (broken past {broken})",
    brokenNone: "No screen and no write is broken.",
    checks: "Checks that must pass",
    notTested: "not tested ({why})",
    writes: "Actions",
    writeLine: "{write}: {seconds}",
    writeSkipped: "{write}: already done, not measured",
    writesIntro:
      "The writes run after every screen's samples, on the desktop, so no screen reads their results. Each write's time is its own: for most, from the press until the screen says it is done; for what is done in the database, its calls to the database themselves; for a write held for its undo, from when it left, its wait beside it; for files coming down or going up (the payroll file, the ZIP, the month's files), from the first request to the last byte. A write made several times says how many. What each write wrote is checked: no line went to a phone and no SMS code was made. No email can go out, since the app has no mail sender. The writes that send many requests one after another run again at 40 ms a request, an estimate for the hosted site, not a measurement there.",
    writeDone: "{write}: {seconds}{band}.",
    writeOutOfTime:
      "{write}: not done, since the run had no time left for it (the writes have the last part of its time, after the screens)",
    writeBand: " ({band}, fine up to {fine})",
    writeMetric: "{metric}: {value} ({band}, fine up to {fine})",
    writeMetrics: {
      ms: "the time",
      median: "the median",
      p90: "the p90",
      bodyBytes: "the action's body",
      requests: "Supabase requests",
      waves: "waves of requests",
      lines: "lines in the bell",
      p90OverAlone: "the p90 against one person alone (times)",
    },
    writeCalls: "{requests} Supabase requests in {waves} waves",
    writeRequests: "{requests} Supabase requests",
    writeRowHead:
      "{write}: {seconds} for the whole queue in the run, each one's new browser and the station's code read included.",
    writeRushHead:
      "{write}: 9 in 10 were recorded within {p90} of the load's start, the last after {last}. That is the database's part alone: no phone, no app server and no PostgREST.",
    writeBurstHead:
      "{write}: 9 in 10 were answered within {p90}, and one person alone is answered within {alone}. The whole load lasted {seconds}.",
    writeBurstFewHead:
      "{write}: only {answered} of {sent} were answered as they should be within {within} s, and one person alone is answered within {alone}. The whole load lasted {seconds}.",
    writeBody: "the action's body {bytes}",
    writeAnswer: "the answer {bytes}",
    writeSent: "{bytes} put up in all",
    writeSamples: "{n} times: median {median}, p90 {p90}",
    writeLines:
      "{n} lines in the bell ({kinds}), {pushing} of them for a phone",
    writeNoLines: "no line in the bell",
    writeMemory: "the server's peak memory {mb}",
    writeLocks: "up to {waits} waited on a lock at once, {deadlocks} deadlocks",
    writeHeld: "held {seconds} for its undo before it went",
    writeNotes: "notes: {notes}",
    work: "The people's own work in a business of {people}",
    workIntro:
      "A small slice of each task is done through today's screens, counted in taps and time, and multiplied for the whole business. It is arithmetic from the slice, not a measurement of the whole task. The time is the app's: from the press until it answered, and for payslips the send screen's load for each one too. It leaves out reading, choosing or finding the right person in the list, so the taps and minutes are at least these.",
    workLine:
      "{task}: {done} in {taps} taps and {seconds}. In this business {whole} {unit}{period} are at least {wholeTaps} taps and about {minutes} minutes at this pace.{cap}",
    workCap:
      " And never under {capMinutes} minutes, since only {cap} a minute may go.",
    workPeriod: " (all that waits for approval, from the last {days} days)",
    workBuilding:
      "{task}: {taps} taps and {seconds}. After the copy and the fill {short} shifts are still short ({open} places open).",
    workNot: "{task}: not measured ({why}).",
    workShiftChange:
      "A shift change, for the auth server: {server} session refreshes from the server for each person opening the app, so {all} when all {staff} people open it within 5 minutes, against {limit} for the whole site.",
    cost: "Storage a month, by arithmetic, not measured",
    costStorage:
      "Payslips of {kb} KB for each of the staff are about {mb} MB a month: 50 MB of document space fills in about {m50} months, 200 MB in about {m200}. Then the business can send no document at all, no payslip or procedure either, and no document is removed by itself to make room.",
    costChat:
      "In the chat, at {pictures} pictures a day of {pkb} KB, 100 MB of file space keeps about {d100} days, 200 MB about {d200}. Then the oldest files go.",
    costUploaded:
      "This run put up {files} files of {month} in fact, {mb} in all. In the database they kept the sample's size: counted at 150 KB, the document space would have filled, and the run could have sent no document after them.",
    partClock:
      "This job: the clock, the database alone and the loads at once (part 3b). The same size's screens and heavy writes are measured in its other job, on a test business of its own.",
    partScreens:
      "This job: the screens and the heavy writes. The same size's clock, database alone and loads at once are measured in its other job (part 3b), on a test business of its own.",
    loadsOutOfTime:
      "{write}: not done, the run had no time left for it (each part of the job has its share of the time, so the job ends inside its own)",
    loadsSignInWait:
      "{write}: not done, its people's sign-ins would have waited {wait} for the auth server's limit, and after that the run had no time left for it",
    writeApart: "{name}: {seconds}",
    clock: "The clock",
    clockIntro:
      "Punches as at a gate: one on the slowed phone, punches in a row at one station, each from their own phone, and a hundred at once straight in the database, with the station's code and without a code. A punch's time is from the tap on the circle to the phone saying the entry is in, without the stand-in camera's decode, said beside it: a real phone's camera decodes otherwise. The station is a device of the business locked in this run. The punches stay in the database until the test business is made again.",
    bursts: "At once",
    burstsIntro:
      "Plain requests with the people's own sign-ins, no browser, so the run's machine is the server's. The people are first those with no shift today (at 300, all of them), so their Today reads no shift of their own and who works it. A screen counts as answered only when its title is in the answer: the app answers 200 before the screen is built. For each load: the server's time for each request, to the answer's last byte, against the same request by one person alone; what was not answered, a request with no answer within 30 s stopped and counted so; and what the database did each second. The connection pool here is the local stack's; a hosted project's follows its compute's size.",
    plans: "The database alone",
    plansIntro:
      "Each read that grows with the business, in the shape PostgREST sends it, is measured in the database as its person reads it, under their permissions (EXPLAIN ANALYZE): the rows returned and examined, the blocks found in memory and read from disk, and the time. Beside it, the same read asked of PostgREST itself as that person. After the seed everything of the local database is in memory: what is found in memory here, a small hosted compute may read from disk.",
    planLine:
      "{read}, {viewer}{page}: {rows}{ratio}, {ms} ({band}, fine up to {fine}){timeout}; {hit} blocks in memory and {disk} from disk{helpers}.{rest}{shape}",
    planPage: " (page {page} of {pages})",
    planReturned: "{n} rows returned",
    planReturnedOne: "one row returned",
    planEmbedded: " (and {n} embedded in them)",
    planExamined: " and {n} examined",
    planExaminedAbout:
      " and about {n} examined (give or take {slack}: Postgres 17 gives a scan that ran many times its rows each time as a rounded average)",
    planExaminedInside:
      " (the rows examined are inside a function, which EXPLAIN does not see into, so they can't be counted)",
    planRatio: ", {ratio} examined for each returned ({band})",
    planBandOther: "{band}, perhaps {other} given the rounding",
    planNeighbour:
      ", {ratio} times all {own} rows the neighbour has in the table and what is embedded in it, {verdict} ({band}, fine up to 2 times)",
    planNeighbourOwn: "so no more than it has",
    planNeighbourBeyond: "so about {extra} rows beyond its own",
    planTimeout:
      ", {share}% of the {limit} the role gets before the database stops the statement",
    planHelpersExact: "; {calls} calls to helper functions, exact",
    planHelpersEstimated:
      "; about {calls} calls to helper functions, estimated from the rows",
    planRest: " Through PostgREST: {status} after {seconds}{code}.",
    planRestCode: ", code {code}",
    planRestTimeout:
      " Through PostgREST: {status} after {seconds}, the database having stopped the statement when its role's time ran out.",
    planShapeDiffers:
      " The shape copied differs from what PostgREST ran: {differences}.",
    planShapeUnchecked: " The shape was not compared: {why}.",
    planTimeouts:
      "The time each role gets before the database stops a statement of its own (statement_timeout): {list}. A hosted project has the same, on a slower compute.",
    planNoTimeout: "no limit",
    planMetrics: {
      statement: "the statement's time",
      examined: "rows examined for each returned",
      neighbour: "rows against all the neighbour's own",
    },
    workStation:
      "{task}: {done} punches in a row, from phones without a slowdown: about {share} of the app's for each, without the stand-in camera's decode. For {whole} {unit}, one after another, that is about {minutes} minutes of the app's.{slowed} The whole queue by the review's estimate, 7 to 10 seconds a person, is {low} to {high} minutes.",
    workStationSlowed:
      " On the slowed phone about {share} for each, so about {minutes} minutes.",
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
    requests: "Each load's requests, one by one (Today and pay hours)",
    requestsIntro:
      "For each Today and pay hours screen at each width, its first plain load: the Supabase requests by kind, the rows by kind (the most), the longest chain of requests each starting after the one before ended (what the waves are made of; a read of several pages one after another is folded into one, with their time together, and in brackets how long the server worked between two links), and the slowest requests.",
    requestsLine:
      "{screen}, {width}: {count} requests, {waves} waves, {rows} rows.",
    requestsKinds: "By kind: {list}.",
    requestsRows: "Rows by kind: {list}.",
    requestsChain: "The longest chain ({n}): {list}.",
    requestsSlowest: "The slowest: {list}.",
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
