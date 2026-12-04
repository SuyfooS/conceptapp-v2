# סגירת הפיילוט: התוכנית (27.11.2026)

Baseline: origin/main at `ae6a8712` (#276), fetched 27.11.2026. Read only. The target: one real business of 20 to 40 people, one department, any kind of business, Hebrew, phones. Open PRs: #277 (draft, 50 people a shift in the database) and #57 (landing page, waiting on Orel). A second, critical pass on the same day checked the claims again against origin/main and changed what is marked "(בדיקה שנייה)".

---

## 0. בקצרה

1. כל מה שבהיקף הפיילוט בנוי ונבדק ב-CI. בקוד נשארו כ-27 PRs קטנים, בלי חשבון, בלי כסף ובלי חבילת npm חדשה. שניים נוספו בבדיקה השנייה: PR 26 (טלפון ישן מדי אומר את זה) ו-PR 27 (היום הראשון של עובד ב-WebKit וברוחב 320).
2. קודם ארבעה דברים שעוצרים אדם ביום הראשון: מסך שנשאר פתוח בזמן עדכון גרסה (ההחתמה נכשלת שוב ושוב), אדם מספר 21 שמצטרף מאותו Wi-Fi ומחכה לקוד שלא יגיע, טלפון ישן (אייפון שנתקע לפני iOS 16.4, או Chrome ישן באנדרואיד) שעליו האפליקציה לא נבדקה ולא אומרת כלום, ושבת שלא נשאלת בהקמה (אפשר כבר לקבוע אותה בהגדרות של העסק בקונסולה, אבל שום דבר לא שואל).
   - לפני כולם, שני PRs קטנים שפותחים צעדים שלך: PR 10 (הסביבה של migrate-dev) ו-PR 18 (בדיקת האתר בפקודה אחת).
   - #277 (50 למשמרת) נשאר טיוטה: הוא מהמדידה של מאות אנשים, ובעסק של 20 עד 40 הוא לא נוגע באף אחד.
3. אחר כך מה שמבלבל: הזמנה בוואטסאפ עם משפט שמסביר, כרטיס התראות לכולם (באייפון גם אחרי ההתקנה), מילים שעובד קורא, ודרך לבקש תיקון שעות בצ'אט.
4. אחר כך מה שהצוות צריך כדי להריץ פיילוט: בדיקת זמינות, יומן שגיאות במסד שלנו, "עזרה", כרטיס הקמה מלא, גיבוי לקבצים ותוכנית לאירוע. כפתור ליום ההצטרפות (PR 17) ועמוד "האתר הזה" (PR 19) לא חובה בעסק של 20 עד 40.
5. אצלך: עכשיו ובחינם 2FA, סביבות GitHub, Turnstile, VAPID, מספרי בדיקה, סבב בטלפונים אמיתיים (גם טלפון ישן אחד, מהמשפחה, ואנדרואיד עם הגופן הכי גדול), ולמצוא עורך דין ורואה חשבון. כשעסק אומר כן: Supabase Pro, Vercel Pro, Twilio ושלבים ב1 עד ב12.
6. בלי עורך דין אין `/privacy` ו-`/terms`, ואין נתונים אמיתיים. זה כנראה הנתיב הארוך, אז כדאי להתחיל בו עכשיו.

---

## 1. The code work, in order (small PRs)

Rules for every PR below: no new npm package, no account, no secret in the repo, every string in `messages/he.json` with its twin in `en.json`, nothing that assumes a restaurant, `pnpm check` (and `pnpm build` when routing or config changes), screens checked at 390, 820 and 1440 with axe in their e2e. A migration takes the next free timestamp after main's latest when its PR opens. Today the latest on main is `20261128000400_staff_elsewhere.sql`. #277 holds `20261128000500` as a draft, and a pilot PR may take that number too (PR 0). A migration reaches hosted only through Migrate. Two PRs with migrations are never built in parallel against the same timestamp. A PR that edits SQL keeps every `$$` (count them before and after).

**Order (בדיקה שנייה):** PR 10 and PR 18 first: each is small, has no migration, and unblocks one of Orel's free steps now (section 2, steps 4, 7 and 8). Then A (PR 1a, PR 26, PR 2, PR 1b, PR 27, PR 3), B, C, D. Within C, PR 17 and PR 19 are optional at 20 to 40 people (see there).

**PR 0 (housekeeping): leave #277 as a draft, and renumber it when it resumes (בדיקה שנייה).**
- Why: #277 (draft, open, 24 files, checked read-only with `gh pr view 277`) is the measuring track's, for a few hundred people. At 20 to 40 people the cap never bites, and the builder already refuses more than 50 in words (`app.build.editor.problems.needed`). Orel's decision of 27.11 puts the pilot first.
- Nothing waits for it: the next pilot PR with a migration may take `20261128000500` too, and #277 renumbers its `shift_cap.sql` past main's latest when someone picks it up again (Migrate runs `supabase db push` with no `--include-all`, `.github/workflows/migrate-dev.yml:77` and `migrate-prod.yml:113`, so a migration that sorts before one already applied is refused).
- Alternative: finish and merge it first. It is nearly done, but it is not pilot work.

### A. What stops a real person on day one

**PR 1. An open screen survives a release (in two parts, בדיקה שנייה).**
- PR 1a: `deploymentId`, `app/stale-build.ts` and the clock's two catch paths only. That is what a worker meets on day one.
- PR 1b, right after: the other catch paths (availability send, list item check, swap and give-away), the chat composer's button, and waiter mode's actions with the same helper (known issue 37, demo only, `docs/ROADMAP.md:204`), so 37 closes too.
- Gives: someone who left the clock open across a release presses "יציאה" and the app reloads once, with a toast: "האפליקציה עודכנה. אפשר ללחוץ שוב." Today every press says "לא הצלחנו לרשום את זה. בדקו את החיבור ונסו שוב." until the app is reopened, and an iPhone home-screen app resumes the old page. This hits a shift that starts before a release and ends after it, and a business with night shifts has no quiet hour.
- How:
  1. Read `node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/deploymentId.md` and the "Version Skew" part of `02-guides/self-hosting.md` first (AGENTS.md).
  2. Set `deploymentId` in `next.config.ts` from Vercel's per-deployment value (check which system variable Vercel exposes at build). A navigation that meets a newer deployment then does a full reload by itself.
  3. For server actions, add one client helper, `app/stale-build.ts`. It recognises the error with `unstable_isUnrecognizedActionError` from `next/navigation` (exported in the installed 16.4.x: `node_modules/next/dist/client/components/navigation.d.ts:126`), reloads once per minute at most (the guard sits in `sessionStorage` inside try/catch), and leaves a flag that shows the toast after the reload.
  4. Use the helper in the catch paths people press most: `app/(app)/clock/clock-panel.tsx:206-212` and `:260-262`, availability send, list item check, swap and give-away. In the chat composer, don't reload by itself: keep the typed text and show "האפליקציה עודכנה" with a "טעינה מחדש" button.
- Never retry the punch automatically after the reload. The time recorded has to be the press the person makes.
- Files: `next.config.ts`, `app/stale-build.ts` (+ test), the catch paths above, `tooling/stale-tab.test.ts` (each whole-page load in the app's code is listed there with its reason; add this one, same person, same session), he/en `app.updated.*`.
- Tests: unit tests for the helper (recognises the error, one reload per window, the flag shows the toast once); `tooling/stale-tab.test.ts` updated. An e2e would need two builds, so leave it out and say so in the PR.
- Migration: no.
- Demo: locally, `pnpm build` then `next start`, open `/clock` at 390, rebuild with one action renamed, press. The page reloads and the toast shows.
- Alternative (Orel, after Vercel Pro): Vercel Skew Protection (check its cost and limits). PR 1 is still worth having alongside it.

**PR 26. A phone too old for the app says so (בדיקה שנייה; numbered 26 so the numbers used in sections 2 and 4 stay).**
- Gives: on a phone whose browser is older than what the app needs, every page says at the top, in plain words, what to do. Proposal: "הדפדפן בטלפון הזה ישן מדי בשביל האפליקציה. באנדרואיד: מעדכנים את Chrome בחנות Play. באייפון: צריך iOS 16.4 ומעלה, בהגדרות, בכללי, בעדכון תוכנה. אם אי אפשר לעדכן, מספרים למי שמכין את הסידור." Today nothing says it.
- Why it is a day-one blocker:
  - Next 16 supports Chrome 111+ and Safari 16.4+ only (`node_modules/next/dist/docs/03-architecture/supported-browsers.md:8-11`).
  - The app's own CSS needs more: `:dir()` for every `rtl:`/`ltr:` (`app/globals.css:8-9`, Chrome 120), and `color-mix()` and relative colours for the accent tokens (`:239-255`).
  - The availability sheet calls `toSpliced` (`app/(app)/schedule/availability/availability-sheets.tsx:213`, Safari 16 and Chrome 110).
  - `docs/design/apple-rework-plan.md:881` already says the floor is near Safari 16.4 and Chrome 120, and that no browserslist exists. The push card says iOS 16.4 for notifications only (`notifications.iosVersion`, he.json:5404).
  - iPhones up to the 7 and the first SE stop at iOS 15, and old Android phones at an old Chrome or Samsung Internet (from memory, check). On such a phone the page may draw without its colours, or not answer a press, and nobody has looked.
- How: CSS only, with no script, so it shows even when the page's JavaScript never runs.
  - A notice in `app/layout.tsx`, hidden by default.
  - In `app/globals.css`, shown under `@supports not (selector(:dir(rtl)) and (color: rgb(from red r g b)))`. A browser too old to read `selector()` keeps it hidden, which is rare enough.
  - Tokens only, no raw hex. The component in `packages/ui` with a `/design` entry (shown there by a prop), words in he/en `app.oldBrowser.*`.
- Tests: a tooling test that the rule and the notice exist; the e2e at 390, 820 and 1440 asserts it stays hidden in Chromium; the `/design` entry with axe.
- Migration: no.
- Demo: `/design`, then on a real old phone in Orel's round (section 2, step 10).

**PR 27. A worker's first day in WebKit and at 320 px (בדיקה שנייה).**
- Gives: the screens a worker meets on day one run in a browser engine other than Chromium, and as narrow as a phone with a big font draws them.
  - The screens: `/join` from an invite, the code step, Today, `/clock` in and out, the worker's own shifts, `/me`.
  - Today every e2e is Chromium (Pixel 7) at 390, 820 and 1440 (`playwright.config.ts:27-41`).
  - Android with the system font at its largest zooms the page, so it is drawn about 300 to 320 px wide (from memory, check in Orel's round).
- How:
  - Two Playwright projects, WebKit at 390 and Chromium at 320, limited by `testMatch` to one new spec, `e2e/first-day.spec.ts`, with axe. CI grows by one spec, not the suite.
  - WebKit comes from `playwright install`, not from a new npm package.
  - It fixes what it finds when the fix is small, and lists the rest in the ROADMAP.
- Not a real iPhone: Linux WebKit has no iOS keyboard, home-screen app or push, so Orel's round still decides.
- A new CI job is a new check name: if PR 10 has already written the list of required checks in docs/production.md, this PR adds its name there, and Orel adds it to the ruleset.
- Migration: no.

**PR 2. An honest answer when one network sent too many codes.**
- Gives: the 21st person who joins on the shop's Wi-Fi within a quarter of an hour sees "נשלחו הרבה קודים מהרשת הזאת. אפשר לכבות את ה-Wi-Fi ולנסות מהסלולר, או לנסות שוב בעוד {minutes} דקות." Today `/join` shows the code step as if a code went (`app/(auth)/join/actions.ts:81-83`), and the person waits for an SMS that never comes.
- Why it stays private: the per-network count (`'send','caller',20,'15 minutes'` and `'verify','caller',40`, `20261108000300_sealed.sql:505-510`) is kept the same for every number. Saying it reveals nothing about whether a number has an account. The per-number limit stays as silent as today.
  - One exception to check and write down in the PR (בדיקה שנייה): a send the SMS provider or the project's SMS cap refused is given back for the number and the caller (`public.forget_auth_attempt`, `20261108000300_sealed.sql:605`; said in `20261127000200_sign_in_windows.sql:21-27`), and that happens only to a number with an account. So in that case alone the caller's count differs by account. The pgTAP says so; if it is not acceptable, the screen stays silent when the last send was given back.
  - The minutes go through `t.rich` with `<ltr>` (CLAUDE.md).
- Files:
  - a new migration: `public.note_auth_attempt` (latest in `20261127000200_sign_in_windows.sql:94`) also says which scope stopped it, phone or caller. Replace it in one migration, since only the server calls it, and keep its grants.
  - the wrapper in `packages/db`;
  - `app/(auth)/otp.ts` (`count`, `:57-68`), giving a `tooManyNetwork` answer;
  - `app/(auth)/join/actions.ts` (show it on the invite step);
  - the sign-in form;
  - he/en `auth.errors.tooManyNetwork` (ICU plural for minutes);
  - `pnpm db:types`;
  - docs/production.md ב12 (one line saying the screen now says it).
- Tests: pgTAP (the scope comes back right, the phone limit is unchanged), unit tests for otp.ts's mapping, the join action's test.
- Migration: yes.
- Demo: locally, set the caller send limit to 1 in SQL and join two invites from the same machine. The second one shows the line.

**PR 3. The setup asks about Shabbat.**
- Gives: a business open on Saturday (a shop, a hotel, a factory on shifts) lets its workers give Friday-evening and Saturday availability from day one, and the fill fills those shifts. Today `closedOnShabbat` defaults to true (`modules/scheduling/manifest.ts:57`), no template overrides it, and the console wizard never asks (`app/(admin)/admin/new/new-business-form.tsx:54`: template, details, accent, staff).
- Honest size (בדיקה שנייה): the setting can already be changed, by the team on the console's settings page (`app/(admin)/admin/businesses/[slug]/settings/`, drawn from the manifest) and by the owner on `/manage/scheduling`. What is missing is a question, so nobody forgets. PR 16's card lists it as well.
- How: one switch in the wizard's details step, "העסק פתוח בשבת", with the hint "אם כן, אפשר לתת זמינות לשבת, והסידור ממלא גם אותה. אפשר לשנות אחר כך בניהול הסידור." After the business is created, the action saves `scheduling.closedOnShabbat` through the settings engine's own save (the one `/manage/scheduling` uses), so the change has its audit line.
- Files: `new-business-form.tsx`, `app/(admin)/admin/new/actions.ts` (+ `actions.test.ts`), the steps schema in `@domain` (`NEW_BUSINESS_STEPS`), he/en `admin.new.details.shabbat.*`.
- Tests: the action test (the setting is saved both ways), the domain schema test, one assertion in the console wizard e2e.
- Migration: no.
- Demo: `/admin/new`, details, switch "פתוח בשבת" on, create. `/manage/scheduling` shows it, and a worker can give Saturday availability.

### B. What confuses a real person

**PR 4. Every invite goes out on WhatsApp, with a sentence that says what it is.**
- Gives: the owner's first link (from the console), a new hire's link and a renewed 14-day link arrive as a WhatsApp message to the person's own number, with a sentence. Today these three screens show only a bare URL to copy: `app/(app)/team/invite/invite-form.tsx:174`, `app/(app)/team/resend-link.tsx:108`, `app/(admin)/admin/businesses/[slug]/invite-link.tsx:87`. Only the from-a-list rows have WhatsApp (`app/(app)/team/send-links.tsx:505`, `whatsappToHref`).
- How: move the list rows' WhatsApp-to-the-number button and its message into one shared piece, `app/invite-share.tsx` (the console is in `app/` too). Use it on all four screens, with `CopyLink` kept as the second option. Keep "no WhatsApp on a twin" as it is (`send-links.tsx:131`).
  - It composes `Button`/`ShareSheet` with app data, as `app/copy-link.tsx` does, so `app/` is right. If it grows a look of its own, it moves to `packages/ui` with a `/design` entry in the same PR (CLAUDE.md, בדיקה שנייה).
- New words:
  - `team.pending.message`, he.json:1545. Today: "הוזמנת להצטרף לצוות של {business} באפליקציה. נכנסים מהקישור, עם המספר הזה:". Here the colon makes the link read as "the number", and nothing says a code comes by SMS. Proposal: "{business} מזמינים אותך לצוות באפליקציה ConceptApp. הקישור אישי ובתוקף 14 יום. פותחים אותו מהטלפון הזה ומקבלים קוד ב-SMS."
  - A console key of its own for the owner: "הקישור האישי שלך לניהול {business} באפליקציה ConceptApp. פותחים אותו מהטלפון הזה ומקבלים קוד ב-SMS."
- Files: the four screens, the new shared piece, he/en.
- Tests: the e2e of team invite, resend and the console business page assert a `https://wa.me/972…` href with the message; the message parity test.
- Migration: no.
- Demo: `/team/invite` at 390. Make a link, then "וואטסאפ" opens wa.me with the sentence and the link.

**PR 5. Words a worker reads.**
- What changes:
  - `auth.noCode.body`, he.json:1105. Today it tells an invited person who never joined that "the manager can add the number", but the manager already did. Proposal, the same for every number: "בפעם הראשונה נכנסים רק מהקישור האישי שקיבלת בהודעה. אין קישור, או שעברו 14 יום? מבקשים קישור חדש ממי שהזמין אותך. אפשר גם לבדוק שהמספר נכון, או לבקש קוד חדש בעוד דקה."
  - "המנהל" in the masculine, at he.json:1335, :2481 ("כדאי לדבר עם המנהל"), :2127 ("הערה למנהל"), :2108 ("והמנהל יראה מתי התשובה הגיעה", missed in the first pass) and :1291 (`app.noBusiness.body`, "המנהל בעסק יכול לשלוח הזמנה"). Use words with no gender, such as "מי שמכין את הסידור" or "מי שמנהל את העסק", rather than slash forms like "מנהל/ת", which read less plainly (CLAUDE.md: plain words).
  - Bar examples every business sees: he.json:4532 "למשל אחראי משמרת או אחראי בר" becomes "למשל אחראי משמרת או אחראי מחסן", and :4664 "למשל: בבוקר בקופה, בערב בבר" becomes "למשל: בבוקר בקבלה, אחר הצהריים במחסן".
  - The en twins.
- Check `tooling/template-wording.test.ts`: a template sentence written against a he.json sentence has to change with it.
- Tests: messages parity, the wording tests, and any e2e that quotes these strings (grep `e2e/`).
- Migration: no.
- Demo: `/sign-in`, then the code step, then "לא הגיע קוד?".

**PR 6. A notifications card on Today for everyone, and iPhone's one offer not used up.**
- Gives: workers, owners, managers and the accountant are asked on Today to turn on notifications, until this device has them. Today the offer comes only after sending availability or giving away a shift, once ever (`app/(app)/notifications/push-ask-offer.ts`, `askedAt`). On iPhone Safari the card's "install" state counts as asked (`push-ask.tsx:169-172`, `shown` includes "install", `:222-242` marks it seen), so after installing, the person is never asked again.
- How:
  - The card on `app/(app)/home` for every role. The accountant has a Today of its own (`app/(app)/home/accountant-home.tsx`), so the card goes there too (בדיקה שנייה).
  - In Safari on iPhone: the add-to-home-screen steps (the words exist, `notifications.iosHint.*`, he.json:5397-5402), without marking it asked.
  - Inside the installed app: the switch.
  - "לא עכשיו" marks it asked for that person.
  - Still nothing in demo businesses, while viewing as someone, with the module off, or with push not set up.
- Files: `push-ask.tsx`, `push-ask-offer.ts`, the Today view, he/en for the few new keys, the `/design` gallery story of the card's states.
- Tests: unit tests for the states ("install" is never counted as asked); e2e at 390/820/1440 in the seed's non-demo business (card shown, "לא עכשיו", gone after reload).
- Migration: no.
- Demo: `/design` (the card in each state). On a real iPhone after Orel's A3.

**PR 7. An install button on Android.**
- Gives: on Android Chrome, "התקנת האפליקציה" through `beforeinstallprompt` (not used anywhere today). There are fallback words for a browser without it ("בתפריט של Chrome: הוספה למסך הבית").
- Files: `app/(app)/notifications/install-button.tsx`, used in PR 6's card and in `/notifications/settings`; he/en; `/design` story.
- Tests: unit tests with a fake event.
- Migration: no.
- Demo: `/design`, then on a real Android.

**PR 8. "Write to {name}" from a shift that needs fixing.**
- Gives: a worker who forgot to clock out sees, beside "צריך תיקון" (`app/(app)/clock/shift-list.tsx:173`) and under the clock's failures ("אפשר לבקש תיקון ממי שמאשר שעות בעסק", he.json:2714, :2716), a button "כתיבה ל{name}". It opens `/chat/with/[person]` (`app/(app)/chat/(talk)/with/[person]/page.tsx`) with the person who corrects their hours. This bridges the gap until the hours-correction request (deferred, docs/ROADMAP.md:98).
- Who (corrected in the second pass): someone who may edit the clock in this business. The permission is `clock.edit` (`modules/time_clock/manifest.ts:26`), checked by `private.can_edit_clock`, today `private.holds_perm(business, person, 'clock.edit')` (`20261115001100_roles_clock.sql:76-83`: an active owner always, others by their role's rule or a grant of their own), for the whole business. `clock.correct` and `clock.confirm` are activity-log actions, not permissions (`packages/domain/activity.ts:280`, `:359`). There is no department manager in the app: every permission covers the whole business.
  - So: one person other than the owners who may edit the clock, then "כתיבה ל{name}". Two or more, the worker picks from them, those in the worker's department first. If only owners may, the owner.
  - With chat off, it only names them.
- Files: `shift-list.tsx`, `clock-panel.tsx`, the source `/chat` already uses to list people, filtered by the permission (`@domain/role-access`), he/en `app.clock.history.askFix`.
- Tests: unit tests for choosing the person; e2e at 390 for a worker with an overdue shift.
- Migration: no, unless no existing read gives members by permission (then one small security-definer read).
- Demo: in the seed, a worker with an open shift from yesterday.

**PR 9. The general template's lists don't go to everyone.**
- Gives: in a new business, sending "פתיחה" or "סגירה" no longer notifies all 30 workers. The sender chooses who each time. Today both go to role `worker` (`supabase/migrations/20261109000600_lists.sql:2882`, `:2893`).
- Also: the item "משהו שהמנהל צריך לדעת" becomes "משהו שחשוב לדעת למשמרת הבאה".
- How: a new version of the `general` template's lists, with no fixed recipient ("בכל פעם"). It affects only businesses created afterwards. There are no real ones yet.
- Tests: `pnpm test:db` template checks, pgTAP, `tooling/template-wording.test.ts`.
- Migration: yes.
- Demo: create a general business locally, then `/lists`, send "פתיחה". It asks to whom.

### C. What the team needs to run the pilot

**PR 10. migrate-dev in its environment, and the docs that Orel's A1 reads.**
- When (בדיקה שנייה): first of all, before PR 1. It is a few lines, has no migration, and Orel's step 4 in section 2, which is free and "now", waits for it.
- Gives: makes Orel's step A1 safe, so that only `main` reaches the dev database password.
- What:
  - `environment: conceptapp-dev` in `.github/workflows/migrate-dev.yml`, which has no environment line today. GitHub creates an environment on first use and falls back to repository secrets, as the comment in `migrate-prod.yml:56-57` says, so the line works before Orel makes it.
  - A tooling test like `tooling/migrate-prod.test.ts`.
  - docs/production.md: the required check names as CI has them now, and a ruleset for the `production` branch (no deletion, no force push). Count them from `ci.yml` rather than trusting "eight": it has `gate`, `check`, `database` and six e2e runs (`e2e (${{ matrix.project }} ${{ matrix.shard }}/2)`, 3 projects × 2 shards, `ci.yml:203-214`), and PR 27 adds more (בדיקה שנייה).
- Migration: no.
- Demo: the Migrate run on main goes green, and the run's page shows the environment.

**PR 11. A free uptime check, including the database.**
- Gives: Orel hears that the site is down before the workers call.
- What:
  - `app/health/db/route.ts`: one cheap call with the publishable key and no session, cached for 60 seconds, returning 200 or 503 and nothing else. Today `/health` doesn't ask the database (`app/health/route.ts:16-25`, known issue 91). Default: a tiny `public.ping()` granted to anon, in a migration. The no-migration alternative is Supabase Auth's own health.
  - `.github/workflows/uptime.yml`, which gives the repo its first `schedule:`.
    - `schedule` off the hour (`7,22,37,52 * * * *`), plus `workflow_dispatch`.
    - `permissions: contents: read, issues: write`, `GITHUB_TOKEN` only, and a `concurrency` group.
    - `curl -fsS --max-time 10 --retry 2` on `https://www.conceptapp.co.il/health` and `/health/db` (the demo's address after ב7).
    - On a failure it opens one issue labelled `uptime` (or comments on the open one), with only the address and the time. When the site answers again, it comments and closes the issue.
    - The label is not `urgent`, `orel` or `question`.
  - docs/AGENT.md: one line saying what the nightly agent does with an `uptime` issue (reads it, says it in the log, never closes it while the site still fails).
- Tests: `tooling/uptime.test.ts` reads the YAML (the schedule, the minimal permissions, no secrets, no untrusted `${{ }}` in `run:`), plus a unit test for the route.
- Migration: yes, small (the ping). Can split into two PRs.
- Demo: `workflow_dispatch` against a wrong address opens the issue, and a run against the right one closes it.
- Caveats: GitHub schedules can run late. A public repo's schedule is switched off after 60 days with no activity (the nightly commits keep it alive).

**PR 12. Error log in our own database, server side.**
- Gives: the team sees which screen fails, and how often, before a business complains. Today `app/error.tsx:18-20` and `app/global-error.tsx:18-20` only `console.error`, and there is no `instrumentation.ts`.
- How:
  - Read `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/instrumentation.md` first.
  - `instrumentation.ts` at the root with `onRequestError`, for the Node runtime only.
  - It writes through the secret key to a new `private.app_errors` via a `public.note_app_error` that only the service role may run.
  - Fields: time, kind, `context.routePath` (the route's pattern, never `request.path`), digest, message cut to 300 characters with digit runs, phones and emails stripped by a pure scrubber in `@domain`, release (short commit), and a count.
  - One row per fingerprint per hour, with the count raised, and a hard cap of new rows an hour.
  - Never a query string, a body, a header, a user or a business.
  - It never throws, and it times out.
  - A pg_cron job `app-errors` keeps 30 days.
- The new job means updating the list of eight in docs/production.md:99 and supabase/README.md (`tooling/cron-jobs.test.ts` keeps them full) and the seed's switch-off.
- Tests: unit tests for the scrubber; pgTAP (anon and authenticated can neither read nor write, the per-hour fingerprint, retention); the cron test.
- Migration: yes.
- Demo: locally, stop the database and open a screen. One row appears, with no personal detail.

**PR 13. Error log, from the phone.**
- What:
  - `app/error.tsx` and `app/global-error.tsx` send the digest, the message and the path with ids replaced (UUIDs and digit runs become `:id`) to `app/errors/route.ts` with `fetch(…, {keepalive: true})`.
  - The route checks the same origin, takes at most 2 KB, validates with Zod and writes through PR 12's function (the per-hour fingerprint and the cap bound abuse).
  - A small `window.onerror` / `unhandledrejection` listener in the `(app)` layout, at most 5 sends per page load.
- Tests: route tests (Zod refusal, size cap, origin), the id-stripping test.
- Migration: no.
- Demo: a thrown error in a local build shows up as one row.

**PR 14. The console card: errors and the database's jobs.**
- Gives: on `/admin`, "שגיאות" (the last 24 hours and 7 days by route, counts only) and "המשימות" (each pg_cron job's last success and last failure from `cron.job_run_details`, and the 401s that pg_net still keeps in `net._http_response`). Those catch a missing or mismatched `cron_secret`. Today a wrong secret makes the jobs do nothing, and no screen says so. `app/cron/notifications/route.ts:16-30` answers 401, or 202 with nothing sent when VAPID is missing.
- How: a platform-admin-only security-definer RPC. Rows in a `ListGroup`, not stat tiles.
- Tests: pgTAP (non-admins refused), unit tests for the view model, the console e2e at 3 widths with axe.
- Migration: yes.
- Demo: locally, set a wrong `cron_secret` in Vault and run a job. The card shows the 401.

**PR 15. "עזרה" on /me.**
- Gives:
  - A worker: "לשאול את {name}" opens the chat with someone who runs the business: the same choice as PR 8 (one who may edit the clock, else the owner), since the app has no department managers.
  - An owner, a manager or the accountant also sees "וואטסאפ לצוות של ConceptApp" and the hours.
- How:
  - The number comes from a deployment setting, `SUPPORT_WHATSAPP` (E.164), parsed with Zod in `packages/db/env.ts` like `demoDoorOpen`. It is never in the repo; `.env.example` gets the name only.
  - With no value, the row offers only the manager.
  - The wa.me link uses the existing ShareSheet/`whatsappToHref` pattern.
- Files: `app/(app)/me/me-view.tsx` / `profile-editor.tsx` (a `ListRow`), `app/(app)/me/help-sheet.tsx` (`Sheet`), `packages/db/env.ts`, `.env.example`, docs/production.md ב11 (where to set it), he/en `app.me.help.*`.
- Tests: unit tests for the env parsing; the `/me` e2e at 3 widths with axe (a worker sees the manager; ConceptApp's row only with the setting).
- Migration: no.
- Demo: `/me`, then "עזרה", as a worker and as the owner.

**PR 16. The console's setup card shows what is still missing.**
- Gives: the ConceptApp team sees on `/admin/businesses/<slug>`:
  - positions and shift patterns (the general template opens with none: `20261107000800_templates_for_every_business.sql:25-33`);
  - Shabbat answered;
  - the clock code (on or off, or a station);
  - the first week published;
  - who sees pay;
  - how many were invited, how many joined, and how many have no link yet.
- Today it checks four things (`packages/domain/setup.ts:15`: opened, owner, staff, address).
- How: reuse the facts `@domain/first-steps` already reads (`first-steps.ts:27-52`, `clockCode` at `:214`).
- Files: `setup.ts` (+ `setup.test.ts`), `app/(admin)/admin/businesses/[slug]/business-view.tsx:107-114`, `:274-299`, its loader, he/en.
- Tests: `setup.test.ts`, the console business e2e.
- Migration: no, if a platform admin can read the facts under RLS (check).
- Demo: a fresh general business shows each missing step with its link.

**PR 17. A "יום הצטרפות" button in the console (after PR 2; optional, בדיקה שנייה).**
- At 20 to 40 people, PR 2's words plus ב12's two SQL lines are enough, as long as Orel puts the limits back. Build it only if Orel would rather not run SQL on that day.
- Gives: on the day the staff join together, the team presses one button, the per-network limits rise for 24 hours, and they return by themselves. This replaces the two SQL snippets in docs/production.md ב12 and the risk of forgetting to put them back.
- How: `private.auth_limit_boosts` (until, factor) read by `note_auth_attempt`, and a platform-admin RPC. The app's limits are per network address, so the boost is site-wide, which is fine with one real business. Supabase's own limits stay as ב4 sets them.
- Tests: pgTAP (it expires by itself; non-admins refused).
- Migration: yes.
- Demo: press it, then join 25 times from one machine locally.

**PR 18. A script for Orel's steps: `tooling/check-site.mjs`.**
- When (בדיקה שנייה): early, right after PR 10, since Orel's free Turnstile step (section 2, step 7) uses it.
- Dropped in the second pass: the `tooling/prod-secrets.mjs` of the first draft. The secrets already have their commands: `tooling/vapid-keys.mjs` makes the VAPID pair (docs/production.md:237), and ב5 gives the one line for `cron_secret` (docs/production.md:147-154), each printed once.
- `tooling/check-site.mjs <url>`:
  - checks that `/health` and `/health/db` answer 200 (`/health/db` comes with PR 11, which lands later: until then the script says it is not there yet, without failing);
  - says whether `/enter` sends you to `/sign-in` (door closed) or is open;
  - checks that `data-sitekey` is not Cloudflare's test key `1x00000000000000000000AA`;
  - checks the security headers (`tooling/security-headers.test.ts` has the list).
  - It answers in Hebrew, needs no secret and runs on Node 20.
  - It replaces every "Ctrl+U" check in docs/production.md (Turnstile step 4, ב7).
  - The header names are written in the script, since a `.mjs` on Node 20 can't import the `.ts` list (`packages/domain/security-headers.ts`); its test reads both and keeps them the same.
- Tests: `tooling/check-site.test.ts` with a fake fetch.
- Migration: no.
- Demo: `node tooling/check-site.mjs https://www.conceptapp.co.il` today says the Turnstile key is still the test key.

**PR 19. The console's "האתר הזה" page: what is set, yes or no (optional, בדיקה שנייה).**
- For one business it is used a handful of times, during Orel's setup steps. PR 18 already checks from outside what can be seen from outside, and PR 14 already reads `cron.job_run_details`. Default: fold the checks that only the database can answer (Vault's `app_url` against the site, the cron jobs against the list, no policy on `documents`, the latest migration) into PR 14's card as rows, and build the full page only if Orel asks.
- Gives: Orel checks his steps on one screen, team only, with yes or no and never a value. Each row links to its section in docs/production.md.
- It shows:
  - the demo door;
  - whether the Turnstile key is real;
  - whether VAPID and `CRON_SECRET` are set;
  - whether Vault's `app_url` is this site's origin (compared in the database; only the boolean comes back);
  - the number of cron jobs against the list;
  - zero policies on `documents`;
  - the database's latest migration against the code's;
  - demo businesses in a database whose site has the door closed (the wrong project);
  - the number of platform admins.
- Tests: pgTAP, unit tests, the console e2e.
- Migration: yes (one RPC for the team).
- Demo: locally, change `app_url` and see the row turn to "לא".

**PR 20. A backup of the files, and a restore written step by step.**
- Gives: documents, chat files, list photos and profile pictures (buckets `documents`, `chat-files`, `list-photos`, `avatars`) can come back after a mistake. They are probably not in the database's backup (to verify in Supabase's docs).
- `tooling/backup-files.mjs`, with Node built-ins and the existing `@supabase/supabase-js` (package.json:28):
  - it downloads every object to a dated folder outside the repo and refuses a path inside it;
  - it writes a manifest with a SHA-256 for each file;
  - it encrypts everything into one file with AES-256-GCM and a scrypt passphrase, then deletes the plain folder;
  - it takes the secret key from the session's environment or a hidden prompt, never from a file.
- `tooling/restore-files.mjs` restores into a scratch project, and asks for the project ref to be typed twice.
  - The scratch project is Orel's step, not code (בדיקה שנייה): making it is an account action, and on a Pro organisation each project may cost by the hour (check). Never `conceptapp-dev`, which is the public demo's.
- Both scripts run on Orel's Node 20 (this machine has 20.11, below the repo's `engines`), like PR 18.
- docs/production.md ב8, step by step:
  - check the daily backup in the dashboard;
  - a restore drill to a temporary project;
  - a counts query to compare before and after;
  - when to back up the files (monthly, and before a release that has a migration).
- Only Orel runs it against production. Never in GitHub Actions, in an artifact, in the repo or in an issue.
- Tests: tooling tests for refusing the path, the manifest, and an encrypt/decrypt round trip with a fake storage client.
- Migration: no.
- Demo: against the local stack.

**PR 21. Docs: the incident plan and the lawyer's two templates.**
- `docs/incident.md` (Hebrew):
  - who decides;
  - the first hour: cut access, rotate per docs/production.md:351;
  - keep the logs;
  - what to tell the business, and the Privacy Protection Authority (the lawyer confirms the duties and their timing);
  - the contacts from ב11.
- `docs/templates/database-definitions.md` and `docs/templates/security-procedure.md`, marked "טיוטה לעורך הדין, לא אושר", with no customer name.
- Tests: `tooling/production-doc.test.ts`-style link checks.
- Migration: no.

### D. In the first weeks (before the first month-end)

**PR 22. Pay details for everyone, on one screen.**
- Gives: the owner or the accountant enters 30 employee numbers (and the wage, where they may see pay) on one screen before the first month's file. Today the import drops them on purpose (`packages/domain/people-import.ts:23`, `:519`), and payroll says "חסר מספר עובד ל-# אנשים" (he.json:3211).
- How: "פרטי שכר לכולם" on `/clock/pay`, a `DataTable` on desktop and a list on phones. Each row saves through the existing per-person save (`app/(app)/clock/pay/details-card.tsx`, `actions.ts`), with its permission checks and audit. The number fields take `dir="ltr"` and `ltrInputClass` (CLAUDE.md).
- Tests: unit tests, the e2e at 3 widths with axe.
- Migration: probably no.
- Demo: the seed's business.

**PR 23. Changing a phone number from the console (known issue 102).**
- Gives: a person who changed their number keeps their hours, chat and payroll month. Today only SQL does it (supabase/README.md "Changing someone's sign-in number"). The real danger is an owner who removes the person and invites the new number, which makes a second person and splits the month into two rows.
- How:
  - A team-only console action. Server code with the secret key calls a security-definer function that wraps `set_config('ca.phone_change', …)` and the update, as the README does, and writes an audit line. The 7-day hold trigger (`20261127000400_file_step_up.sql`) stays.
  - One line in PR 15's help sheet and one on the person's page: "מספר חדש? לא מוחקים ומזמינים מחדש. כותבים לצוות ConceptApp."
- Tests: pgTAP (platform admin only; a number already in use is refused).
- Migration: yes.
- Demo: locally, change a seed person's number, then sign in with the new one.

**PR 24. An accessibility statement at /accessibility.**
- What:
  - The first route of the `(public)` group CLAUDE.md names, outside the frame and signed out. proxy.ts:21 says everything outside its matcher is public; check it.
  - What was checked: axe on every e2e screen, parts 1 to 9.
  - What is known not done: issues 105 and 106, and no real VoiceOver or TalkBack pass yet.
  - The date, and the contact (PR 15's channel by default).
  - A link from `/me`.
  - It claims no compliance with a standard until the lawyer says so.
- Tests: the e2e at 3 widths with axe, signed out.
- Migration: no.

**PR 25. The end of the contract: a spec now, the build before the pilot ends.**
- `docs/end-of-contract.md`:
  - The owner's export bundle. Payroll Excel (`/clock/pay/export`) and the document ZIP (`app/document-files/download/route.ts`) exist; chat, lists and the activity log have none.
  - "סגירת העסק" in the console: people signed out, memberships ended, jobs stopped. It is the one "asks once and says what goes" case.
  - A purge after N days through its own security-definer path that also removes Storage objects. Known issue 1 makes deleting a business with hours fail on purpose today.
- N, and which records the business itself keeps for 7 years, come from the lawyer and the agreement.
- No code now.

### E. Waits for a trigger (not built yet)
- `/privacy` and `/terms`, the links on `/sign-in`, `/join`, `/me` and the console, and a consent line at `/join` only if the lawyer asks: once the lawyer's text exists. Small. There are no such routes or keys today.
- Sentry instead of PR 12 to 14: Orel's account, a DPA, and the new package `@sentry/nextjs`, which needs his approval.
- The worker's own hours-correction request (medium; PR 8 bridges it): Orel decides whether it comes before the pilot.
- English per person (medium to large; `i18n/request.ts:4-8` is one constant).
- The end-of-contract build (after PR 25 and the agreement).

---

## 2. מה מחכה לך, לפי הסדר

### עכשיו, בחינם, לפני שעסק אמר כן

1. **מנהל סיסמאות.**
   - מה: מקום אחד לכל סיסמה ומפתח, כי חלק מהמפתחות אי אפשר לשחזר.
   - עלות: חינם (Bitwarden, לבדוק).
   - הקוד כבר מכין: `node tooling/vapid-keys.mjs` והשורה של `cron_secret` בב5 מדפיסים כל סוד פעם אחת, ו-docs/production.md אומר את השם שבו שומרים אותו.
2. **אימות דו-שלבי בכל החשבונות.**
   - מה: GitHub, Vercel, Supabase, Cloudflare, Twilio, רשם הדומיין והמייל, וחידוש אוטומטי לדומיין.
   - עלות: חינם, כ-5 דקות לחשבון.
   - הקוד מכין: כלום.
3. **ארבעת מתגי האבטחה ב-GitHub.**
   - מה: Settings, ואז Code security: Dependabot alerts, Dependabot security updates, Secret scanning ו-Push protection.
   - עלות: חינם, 2 דקות.
   - הקוד מכין: כלום.
4. **סביבה conceptapp-dev וכללים ל-main (א1).**
   - מה: אחרי ש-PR 10 נכנס. מעבירים את הסודות לסביבה, מוחקים את שלושת הסודות ברמת המאגר, ומבטלים את הטוקן שלא בשימוש גם ב-Supabase.
   - עלות: חינם, כרבע שעה.
   - הקוד מכין: PR 10 (השורה ב-migrate-dev, שמות הבדיקות שה-CI מריץ היום, והכלל לענף production).
5. **Twilio בפיתוח.**
   - מה: לבדוק אם החשבון בתשלום או בניסיון, ואם Verify מוגדר ב-conceptapp-dev. בחשבון ניסיון SMS מגיע רק למספרים שאושרו מראש.
   - עלות: הבדיקה חינם. שדרוג עולה כסף.
   - הקוד מכין: כלום.
6. **מספרי בדיקה לאנשי ההדגמה.**
   - מה: 972500000102 עד 972500000112, אחרי צעד 5, והרשמה עצמית כבויה.
   - עלות: חינם, כרבע שעה.
   - הקוד מכין: כלום.
7. **Turnstile באתר של היום.**
   - מה: ה-Site Key ב-Vercel, Redeploy, בדיקה, ורק אז CAPTCHA ב-Supabase. נכון ל-27.11 האתר עוד מציג את מפתח הבדיקה. הקורא בדק את זה מבחוץ, ולא בדקתי שוב.
   - עלות: חינם (לבדוק).
   - הקוד מכין: PR 18 בודק את המפתח בפקודה אחת, במקום Ctrl+U.
8. **התראות לטלפון בפיתוח (א3).**
   - מה: זוג VAPID ו-CRON_SECRET ל-Vercel, ו-`app_url` ו-`cron_secret` ב-Vault.
   - עלות: חינם, כ-20 דקות.
   - הקוד מכין:
     - הסודות: `node tooling/vapid-keys.mjs` והשורה של `cron_secret` מב5, שכבר קיימים;
     - PR 14 מראה אם המשימות נדחות, ואם `app_url` נכון (השורות של PR 19).
9. **מנהל ראשי בפיתוח, ועסק בדיקה רגיל עם המספר שלך.**
   - מה: עסק שאינו הדגמה, כי בעסקי הדגמה אין התראות לטלפון.
   - עלות: חינם.
   - הקוד מכין: כלום. אין מסך לסגור עסק בדיקה, ולכן עושים את זה רק בפיתוח.
10. **סבב בטלפונים אמיתיים (ה1 עד ה7).**
    - מה: אייפון ממסך הבית, אייפון ב-Safari, אנדרואיד וטאבלט. כדאי אחרי PR 1, 4, 6 ו-26, כי בהם עובר מה שבודקים.
    - עוד שלוש בדיקות (בדיקה שנייה):
      - טלפון ישן אחד, אם יש במשפחה: אייפון 7 או SE ראשון (iOS 15), או אנדרואיד שלא מתעדכן. רואים אם ההודעה של PR 26 מופיעה, ואם אפשר בכל זאת להיכנס ולהחתים.
      - אנדרואיד עם הגופן הכי גדול בהגדרות: הצטרפות, קוד, החתמה והמשמרות שלי.
      - אייפון ב-Safari שלא נפתחה בו האפליקציה 8 ימים: האם עדיין מחובר, או צריך קוד חדש. Safari מוחק אחרי 7 ימים חלק מהעוגיות שדף כתב בעצמו (מהזיכרון, לבדוק), ועובד שעובד פעם בשבוע ירגיש את זה.
    - עלות: חינם (אגורות ל-SMS), 2 עד 3 שעות.
    - הקוד מכין: סשן מכין רשימת בדיקה בעמוד פרטי, כדי שהתוצאות והצילומים לא ילכו ל-#1 הציבורי.
11. **קובץ השכר ב-Excel אמיתי.**
    - מה: לפתוח קובץ שכר מההדגמה ב-Excel במחשב ולראות שאין הודעת תיקון.
    - עלות: חינם, כמה דקות.
    - הקוד מכין: כלום.
12. **הסכמי עיבוד המידע של הספקים (א5).**
    - מה: של Supabase, Vercel, Twilio ו-Cloudflare, לתיקייה לעורך הדין.
    - עלות: חינם, כחצי שעה.
    - הקוד מכין: כלום.
13. **למצוא עורך דין ורואה חשבון (א7).**
    - מה: עוד בלי לשלם.
    - עלות: חינם בשלב הזה.
    - הקוד מכין: PR 21 מכין את הטיוטות לעורך הדין (תוכנית לאירוע, מסמך הגדרות מאגר, נוהל אבטחה).
14. **התראות של GitHub על issue חדש מגיעות לטלפון או למייל.**
    - עלות: חינם, 2 דקות.
    - הקוד מכין: PR 11 פותח issue כשהאתר לא עונה.
15. **ההחלטות בסעיף 4.**
    - עלות: חינם.

### כשעסק אמר כן (מכאן מתחילות הוצאות)

16. **הסכם עם העסק (ב1), והודעת פרטיות ותנאים מעורך הדין.**
    - עלות: עורך דין, כ-3,000 עד 15,000 ש"ח (לבדוק).
    - הקוד מכין: `/privacy` ו-`/terms` נכנסים מהר כשיש נוסח (סעיף E). PR 25 נותן לעורך הדין את מה שצריך לסוף החוזה.
17. **פרויקט הייצור ב-Supabase Pro (ב2).**
    - מה: Frankfurt ו-Spend cap דלוק.
    - עלות: כ-25$ לחודש (לבדוק).
    - הקוד מכין: Migrate לייצור כבר בנוי.
18. **Migrate לייצור (ב3).**
    - מה: הסביבה conceptapp-prod קודם עם הכללים, ורק אחר כך הסודות.
    - עלות: חינם.
    - הקוד מכין: PR 14 מראה מה הגיע למסד (השורה של המיגרציה האחרונה, מ-PR 19).
19. **Twilio בייצור (ב4).**
    - עלות: לכל SMS, כ-0.05$ לאימות ועוד מחיר ה-SMS (לבדוק).
    - הקוד מכין: כלום. לבדוק שהקוד בן 6 ספרות ושההודעה בעברית.
20. **Vault בייצור (ב5) והמנהל הראשי הראשון (ב6).**
    - עלות: חינם.
    - הקוד מכין: PR 18, ו-PR 14 עם השורות של PR 19.
21. **Vercel Pro, ההדגמה בכתובת משלה, DEMO_DOOR=off, ענף production והשחרור הראשון (ב7).**
    - עלות: כ-20$ לחודש (לבדוק). אולי גם Skew Protection, לבדוק.
    - הקוד מכין: PR 1 ו-PR 18.
22. **גיבוי ושחזור ניסיון (ב8).**
    - מה: יומי או גם PITR.
    - עלות: היומי כלול ב-Pro (לבדוק). PITR כ-100$ לחודש (לבדוק). השחזור הניסיוני הולך לפרויקט זמני שאתה פותח ומוחק אחרי, ובארגון Pro גם הוא עולה לפי שעה (לבדוק).
    - הקוד מכין: PR 20 (גיבוי הקבצים, ו-ב8 צעד אחרי צעד).
23. **מעגל קטן (ב10).**
    - מה: לכל היותר אתה ועוד אדם אחד.
    - עלות: חינם.
    - הקוד מכין: כלום.
24. **ניטור ותמיכה (ב11).**
    - מה: מספר וואטסאפ עסקי ושעות מענה ל-`SUPPORT_WHATSAPP`. UptimeRobot רק אם רוצים עוד בדיקה.
    - עלות: חינם (לבדוק).
    - הקוד מכין: PR 11 עד 15.
25. **פתיחת העסק ויום ההצטרפות (ב12).**
    - עלות: ה-SMS של היום.
    - לשאול את העסק לפני היום (בדיקה שנייה): כמה עובדים בלי סמארטפון, וכמה עם טלפון ישן שלא מתעדכן. להם המנהל מוסיף שעות, כמו בשורה "עובד בלי סמארטפון" בסעיף 3.
    - הקוד מכין:
      - PR 3 (שבת);
      - PR 16 (מה חסר);
      - PR 17 (כפתור יום ההצטרפות, אם נבנה);
      - PR 2 (מסך שאומר לעבור לסלולר);
      - PR 26 (טלפון ישן מדי אומר את זה).

### בשבועות הראשונים

26. **רואה החשבון של העסק, לפני החודש הראשון.**
    - מה: הערכת השכר בשקלים נשארת כבויה עד אז.
    - עלות: כ-1,000 עד 5,000 ש"ח (לבדוק).
    - הקוד מכין: PR 22.
27. **פעם בשבוע: Migrate ושחרור.**
    - עלות: חינם, כרבע שעה.
    - הקוד מכין: PR 1 מוריד את הסיכון של שחרור באמצע משמרת.
28. **החלפת מספר טלפון.**
    - עלות: חינם.
    - הקוד מכין: PR 23 שם אותה במסך בקונסולה, במקום SQL.

---

## 3. תקלות ידועות שנשארות לאחר כך, ולמה

| מה | למה לא עכשיו |
|---|---|
| עברית בלבד (64) | הפיילוט בעברית. אנגלית לכל אדם היא עבודה בינונית עד גדולה, והחלטה שלך. ערבית, רוסית או אמהרית דורשות גם תרגום |
| בלי רשת אין החתמה (42) | אין תיקון קטן. שמירה בתור עם השעון של הטלפון מחלישה את הקוד של 60 השניות. עד שתחליט: עמדה על Wi-Fi, ותיקון של המנהל עם סיבה |
| אפשר להעביר את קוד השעון בוואטסאפ, והקוד כבוי כברירת מחדל | PR 16 מראה לצוות אם הקוד כבוי. קוד קצר יותר או בדיקת מיקום הם החלטה שלך, ובדיקת מיקום גם שאלה לעורך הדין |
| עובד בלי סמארטפון | החתמה בעמדה עם קוד אישי היא עבודה גדולה. בדרך כלל 0 עד 2 אנשים, והמנהל מוסיף להם שעות |
| טלפון ישן מ-iOS 16.4 או מ-Chrome 120 (בדיקה שנייה) | PR 26 אומר לעדכן. לתמוך בהם עצמם דורש לוותר על `:dir()` ועל `color-mix()` בכל העיצוב, ו-Next 16 לא תומך בהם בכלל. מי שלא יכול לעדכן הוא כמו עובד בלי סמארטפון |
| קישור מוואטסאפ באייפון נפתח ב-Safari (21), והאפליקציה ממסך הבית צריכה כניסה משלה | אי אפשר לתקן מהאפליקציה. המילים כבר מסבירות, ואומרים את זה ביום ההצטרפות |
| Turnstile חסום אצל חלק מהאנשים (92) | אין קוד מעבר למילים. בודקים בסבב הטלפונים |
| מקרי SMS (96, 97, 98) | המסכים כבר אומרים מה קרה. נשאר לבדוק אצל כמה חברות סלולר |
| ימי היעדרות לא נספרים ל-42 שעות (19), ההחלטות של השכר (18), שכר מינימום לנוער (12) | מחכים לרואה החשבון. השינוי של 19 הוא שורה אחת אחרי התשובה, והנוער רלוונטי רק אם יש קטינים |
| שכר מינימום של אפריל (13) | אפריל 2027, אחרי הפיילוט |
| בקשת חופשה ובקשת תיקון שעות מהעובד | ברשימת "אחר כך" (ROADMAP:98). PR 8 נותן דרך דרך הצ'אט |
| תלושים: קובץ אחד לכל אדם | חשוב רק אם העסק שולח תלושים באפליקציה |
| חגים בזמינות, וזמני שבת רק ל-8 ערים (4) | החג הבא הוא פסח, 22.4.2027. בזמני השבת ההבדל הוא דקות |
| שתי עריכות במקביל בתפקידים ובמשמרות הקבועות (8) | נדיר במחלקה אחת עם מנהל אחד. קטן, אפשר אחר כך |
| הסתרת הצעדים הראשונים נשמרת לכל מכשיר (22, 23), והמסנן בצוות לא נשמר (89) | נוחות בלבד |
| שכר לבעלים יחיד (14) | משפיע רק על ההערכה בשקלים, שכבויה. החלטה שלך |
| נגישות בשעון ובהחלפת חודש בשכר (105), וביטול עם קורא מסך (106) | ההצהרה ב-PR 24 אומרת את זה. סבב VoiceOver ו-TalkBack אצלך |
| שבועות אחרים, סניפים, מנהל מחלקה, 50 למשמרת (82), יותר מ-1,000 נמענים (81) | חשובים רק בכמה מאות אנשים |
| תיק העובד (H6c עד H8, 60 עד 80, 104), ייצוא ומחיקה | מושהה מ-22.11, והמודול כבוי בכל מקום |
| מצב מלצר (26 עד 59) | רק בהדגמה |
| צוות אחד לכל כניסה (109) | לא משנה כשיש עסק אמיתי אחד |
| מקום המסמכים, 50MB | לפי docs/measure.md:90 מתמלא בפיילוט אחרי 8 עד 16 חודשים. רואים אותו בקונסולה |

---

## 4. ברירות מחדל שהחלתי (לשאול אותך בסוף)

| # | ברירת המחדל | האפשרות האחרת |
|---|---|---|
| 1 | הסדר: קודם מה שעוצר אדם ביום הראשון, אחר כך מה שמבלבל, ואז מה שהצוות צריך | סדר אחר שלך |
| 2 | #277 נשאר טיוטה, ומקבל מספר מיגרציה חדש כשממשיכים אותו. הוא מהמדידה של מאות אנשים, ושום PR של הפיילוט לא מחכה לו (בדיקה שנייה; בטיוטה הראשונה: לגמור ולמזג ראשון) | לגמור ולמזג אותו עכשיו, או לסגור |
| 3 | עדכון גרסה: עוזר משלנו ו-`deploymentId`, בחינם | Vercel Skew Protection בתוכנית בתשלום (לבדוק מחיר), או שניהם |
| 4 | אחרי טעינה מחדש לוחצים שוב בעצמם, אין החתמה אוטומטית | לשלוח שוב לבד, על חשבון השעה המדויקת |
| 5 | "נשלחו הרבה קודים מהרשת הזאת, עברו לסלולר" | להשאיר שקט, ולסמוך על כפתור יום ההצטרפות או על SQL |
| 6 | שאלת השבת מתחילה ב"סגור בשבת" בכל התבניות, כמו היום | מסעדה ובית קפה מתחילים ב"פתוח" |
| 7 | הנוסח החדש של ההזמנה (PR 4) | נוסח שלך |
| 8 | כרטיס ההתראות ב"היום" לכולם. "לא עכשיו" לא שואל שוב את אותו אדם | לשאול שוב אחרי 14 יום, או לכל מכשיר בנפרד |
| 9 | בקשת תיקון שעות: בינתיים קישור לצ'אט (PR 8) | לבנות את הבקשה המלאה לפני הפיילוט (בינוני) |
| 10 | למי לכתוב על תיקון: מי שמותר לו לערוך את השעון בעסק (`clock.edit`). אם יש כמה, העובד בוחר, ומי שבמחלקה שלו ראשון. אם אין, הבעלים. אין באפליקציה מנהל מחלקה (בדיקה שנייה) | תמיד הבעלים, או רואה החשבון |
| 11 | רשימות "פתיחה" ו"סגירה" בתבנית הכללית בלי נמען קבוע | להשאיר לכל העובדים, או רק לאחראי המשמרת |
| 12 | יומן שגיאות במסד שלנו, בלי Sentry | Sentry: חשבון שלך, הסכם עיבוד מידע וחבילה חדשה |
| 13 | בדיקת זמינות ב-GitHub Actions עם issue | UptimeRobot בחשבון שלך, או שניהם |
| 14 | `/health/db` עם פונקציית `ping` קטנה (מיגרציה) | בדיקת הבריאות של Supabase Auth, בלי מיגרציה |
| 15 | "עזרה": המספר במשתנה `SUPPORT_WHATSAPP`, רק ב-`/me` ולא במסך הכניסה. השעות במילים שאתה מאשר (עד אז: "בימים א' עד ה', בשעות היום") | הגדרה בקונסולה, או גם במסך הכניסה |
| 16 | איש הקשר לנגישות הוא ערוץ התמיכה | אדם או מייל אחרים |
| 17 | גיבוי: היומי של Pro, וגיבוי קבצים מוצפן פעם בחודש ולפני שחרור עם מיגרציה, במחשב שלך עם BitLocker | PITR, או מקום אחסון אחר (חשבון) |
| 18 | יום הצטרפות: שתי השורות של ב12 ב-SQL, ולהחזיר אחרי. PR 17 לא נבנה עכשיו (בדיקה שנייה; בטיוטה הראשונה: הכפתור) | כפתור בקונסולה שמעלה את המגבלה לכל האתר ל-24 שעות וחוזר לבד (PR 17) |
| 19 | החלפת טלפון במסך בקונסולה, לצוות בלבד | להישאר עם SQL |
| 20 | פרטי שכר לכולם במסך אחד ב-`/clock/pay` | עמודת מספר עובד בייבוא |
| 21 | קוד השעון נשאר כבוי כברירת מחדל, והקונסולה מראה אותו | דלוק כברירת מחדל בעסק חדש |
| 22 | שכר לבעלים יחיד נשאר ריק | שדה שהבעלים ממלא |
| 23 | תוצאות סבב הטלפונים בעמוד פרטי, לא ב-#1 | להמשיך ב-#1, בלי פרטים אישיים |
| 24 | ההצהרה על נגישות נכנסת עכשיו, בלי לטעון לעמידה בתקן | לחכות לעורך הדין |
| 25 | טלפון ישן: הודעה שאומרת לעדכן (PR 26), ב-CSS בלבד, מתחת ל-Safari 16.4 ול-Chrome 120 | בלי הודעה, ולטפל ביום ההצטרפות; או לתמוך בטלפונים ישנים (גדול) |
| 26 | היום הראשון של עובד ב-WebKit וברוחב 320 ב-CI, קובץ בדיקות אחד (PR 27) | רק סבב הטלפונים שלך |
| 27 | PR 19 לא נבנה עכשיו: השורות שרק המסד יודע עוברות לכרטיס של PR 14 | העמוד המלא "האתר הזה" |

---

## 5. סיכונים

- **הטלפונים האמיתיים הם הלא ידוע הגדול.** הכול נבדק רק ב-Chromium: המקלדת, המצלמה, Turnstile ב-320 עד 360 פיקסלים, מילוי הקוד מה-SMS, PDF, וואטסאפ ועמדה שנשארת ערה. משהו יצוץ, ולא ידוע כמה הוא חמור. PR 27 מוסיף WebKit ו-320 פיקסלים ל-CI, וזה עדיין לא אייפון.
- **טלפונים ישנים (בדיקה שנייה).** מתחת ל-iOS 16.4 או ל-Chrome 120 האפליקציה לא נתמכת ולא נבדקה. PR 26 אומר את זה למי שמחזיק טלפון כזה, ולא מתקן אותו. כמה עובדים כאלה יש בעסק, יודעים רק כששואלים (סעיף 2, צעד 25).
- **התראות באייפון** מגיעות רק מהאפליקציה שעל מסך הבית, ב-iOS 16.4 ומעלה, ואחרי כניסה נוספת. גם אחרי PR 6 חלק מהאנשים לא יתקינו.
- **שחרור באמצע משמרת.** גם עם PR 1, לחיצה ברגע הטעינה הולכת לאיבוד, והאדם לוחץ שוב. בעסק עם משמרות לילה אין שעה שקטה.
- **החשבונות עוד לא מוכנים.** לפי הקורא, שבדק מבחוץ ב-27.11:
  - www עוד מציג את מפתח הבדיקה של Turnstile;
  - demo.conceptapp.co.il עונה `DEPLOYMENT_NOT_FOUND`;
  - אין סביבות ואין Rulesets;
  - Secret scanning כבוי.
- **עורך הדין הוא הנתיב הארוך.** בלי הודעת פרטיות ותנאים לא מעלים נתונים אמיתיים, וגם העלות לא ידועה.
- **עלויות לא ידועות:** Supabase Pro, Vercel Pro, Twilio ו-PITR. כולן "לבדוק".
- **SMS** לא נוסה בייצור אצל כל חברות הסלולר, ושם השולח ב-Verify עוד לא נקבע.
- **יומן השגיאות עצמו** יכול לשמור פרט אישי אם הניקוי נכשל. לכן: ניקוי קפדני עם בדיקות, בלי כתובת מלאה, 30 יום בלבד, ועורך הדין מוסיף אותו להודעת הפרטיות.
- **בדיקת הזמינות ב-GitHub** יכולה לאחר או לדלג. ה-issues ציבוריים, ולכן כתובים בהם רק הכתובת והשעה.
- **סקריפט הגיבוי** מחזיק את המפתח הסודי של הייצור במחשב שלך בזמן הריצה. הקובץ מוצפן, והדיסק צריך BitLocker.
- **התנגשויות בין PRs:** מיגרציות באותו זמן (PR 2, 9, 11, 12, 14, 17, 19, 23), ו-he.json, שכמעט כולם נוגעים בו. ו-#277, אם ממשיכים אותו: מקבל מספר מיגרציה חדש לפני שהוא נכנס.
- **אדם אחד:** רק אתה מגיע לייצור עד ב10.
- **המאגר ציבורי.** אף שם של לקוח לא נכנס ל-PR, ל-issue או למסמך.
- **מקום המסמכים** מתמלא בתוך 8 עד 16 חודשים, ומוקדם יותר אם העסק שולח תלושים כל חודש.

---

## 6. Facts checked against origin/main (ae6a8712)

- Tree: no `instrumentation.ts`, no Sentry. Route groups are `(account) (admin) (app) (auth) (station)`, with no `(public)`. Workflows: `ci.yml`, `migrate-dev.yml`, `migrate-prod.yml`. No `schedule:` in any of them.
- `.github/workflows/migrate-prod.yml:35` has `environment: conceptapp-prod`, and `:56-57` say GitHub makes the environment on first use and falls back to repository secrets. `migrate-dev.yml` has no `environment:` line.
- `app/error.tsx:18-20` and `app/global-error.tsx:18-20` only `console.error(error)`.
- `app/health/route.ts:16-25` returns `{status:"ok"}` with no database call, and says so in its comment.
- `app/cron/notifications/route.ts:16-30` answers 401 without the secret, and 202 with nothing sent when `pushConfig()` is null.
- `modules/scheduling/manifest.ts:57`: `closedOnShabbat: z.boolean().default(true)`.
- `modules/time_clock/manifest.ts:62`: `requirePunchCode` defaults to false (level owner). `:130`: `payEstimate` defaults to false (level team).
- `modules/chat/manifest.ts:120`: `documentSpaceMb`.
- `packages/domain/documents.ts:139`: `DOCUMENT_RECIPIENTS_MAX = 1000`.
- `packages/domain/payroll-readings.ts:161`: `absencesCountTowardWeek: []`.
- `packages/domain/templates.ts:30`: `TEMPLATE_KEYS`.
- `packages/domain/staff-list.ts:14`: `STAFF_LIST_MAX = 60`.
- `supabase/migrations/20261128000300_people_import.sql:184`: at most 300 a list.
- `package.json:32`: `next` 16.4.6. `package.json:28`: `@supabase/supabase-js`.
- The installed Next exports `unstable_isUnrecognizedActionError` (`node_modules/next/dist/client/components/navigation.d.ts:126`). `deploymentId.md` says a mismatch triggers a hard navigation.
- `app/(app)/clock/clock-panel.tsx:206-212` and `:260-262`: any thrown error becomes `failure: "failed"`. Nothing in `app/` recognises `UnrecognizedActionError` (only a test in `app/(app)/team/[person]/file/open-watch.test.ts:625`).
- `tooling/stale-tab.test.ts` lists every whole-page load in the app's code (PR 1 must add its own).
- `CopyLink` alone, with no WhatsApp: `app/(app)/team/invite/invite-form.tsx:174`, `app/(app)/team/resend-link.tsx:108`, `app/(admin)/admin/businesses/[slug]/invite-link.tsx:87`. WhatsApp only in `app/(app)/team/send-links.tsx:505` (`whatsappToHref`).
- `messages/he.json`:
  - `:1104-1106` "לא הגיע קוד?" and its body about the manager adding the number;
  - `:1545` the invite message ending "עם המספר הזה:";
  - `:1335`, `:2481` "כדאי לדבר עם המנהל", and `:2127` "הערה למנהל";
  - `:4532` "אחראי בר" and `:4664` "בערב בבר";
  - `:2714`, `:2716` "אפשר לבקש תיקון ממי שמאשר שעות בעסק";
  - `:5397-5402` `iosHint`.
  - No `privacy`, `terms`, `help`, `support` or `accessibility` keys.
- `app/(app)/notifications/push-ask-offer.ts`: offered only while `askedAt === null`, never in demo businesses, never while viewing as someone.
- `push-ask.tsx`: `:169-172` sets "install"; `shown` counts every state but checking and none, so it includes "install"; `:222-242` marks it seen once half of it is on screen.
- No `beforeinstallprompt` anywhere in `app/` or `packages/`.
- `app/(auth)/join/actions.ts:81-83`: `tooMany` or `rateLimit` on the first send returns `{step:"code"}`.
- `app/(auth)/otp.ts`: `:37-41` the caller is `x-real-ip`, then `x-forwarded-for`; `:57-68` `count` returns `tooMany` for any positive answer, with no scope; `:170-178` `sendSignInCode`.
- Auth limits:
  - `20261108000300_sealed.sql:505-510`: send per phone 5 and per caller 20, verify per phone 10 and per caller 40, all per 15 minutes;
  - `20261127000200_sign_in_windows.sql:70`: a 65-second wait between codes;
  - `:79-82`: a daily 15 sends and 30 checks per phone;
  - `:94`: `note_auth_attempt`.
- `supabase/migrations/20261109000600_lists.sql:2882` and `:2893`: the general template's "פתיחה" and "סגירה" go to `{kind:"role", role:"worker"}`, and one item reads "משהו שהמנהל צריך לדעת".
- `supabase/migrations/20261107000800_templates_for_every_business.sql:25-33`: `general` turns on scheduling and the clock with empty settings and no opening hours.
- `app/(admin)/admin/new/new-business-form.tsx:54`: `STEP_KEYS = ["template","details","accent","staff"]`.
- `packages/domain/setup.ts:15`: `SETUP_ITEMS = ["opened","owner","staff","address"]`. `business-view.tsx:107-114` uses it.
- `packages/domain/first-steps.ts:27-52`: the keys are team, shifts, departments, publish, details and the optional clockCode; `:214` is clockCode, set from `requirePunchCode`.
- `app/(app)/clock/shift-list.tsx:173`: the `needsFix` badge.
- `app/(app)/chat/(talk)/with/[person]/page.tsx` exists.
- Corrected in the second pass: the clock's permissions are `clock.edit` and `clock.payroll` (`modules/time_clock/manifest.ts:26`, `:38`). `clock.edit` is checked by `private.can_edit_clock`, which since `20261115001100_roles_clock.sql:76-83` is `private.holds_perm(…, 'clock.edit')` (an active owner always; others by their role's rule or their own grant), for the whole business. `clock.correct` and `clock.confirm` are activity-log actions (`packages/domain/activity.ts:280`, `:359`). No department manager exists anywhere in the app.
- Storage buckets in the migrations: `documents`, `chat-files`, `list-photos`, `avatars`.
- No `app_errors` anywhere in `supabase/`, `app/` or `packages/`. The latest migration on main is `20261128000400_staff_elsewhere.sql`.
- docs/production.md:
  - sections ב1 to ב12, then "עדכון אחרי שעסק אמיתי עלה" and the appendix "החלפת סוד" at `:351`;
  - `:99` the eight cron jobs (`tooling/cron-jobs.test.ts` keeps the README's list full);
  - `:258-264` ב8 is a plan only ("סשן יבנה להם גיבוי נפרד");
  - `:291-298` ב11.
- docs/ROADMAP.md:
  - `:98` "בקשת תיקון שעות" and "פרטיות ותנאים" are under "אחר כך";
  - the known issues go up to 109, with 91 (`/health`), 92 (CAPTCHA off), 102 (phone change by SQL), 105 and 106 (accessibility);
  - "מה לא נבדק" at `:279`.
- docs/measure.md:90: Storage for a 20 to 40 person pilot is 3 to 6 MB a month, so 8 to 16 months to 50 MB.
- `i18n/request.ts:4-8`: every request is Hebrew (one constant).
- docs/AGENT.md:74-90: the labels `orel`, `question` and `urgent` mean work for the agent.
- `packages/domain/people-import.ts:20-24`: the import drops an ID number, a wage and any other column. he.json:3211: `noNumber` "חסר מספר עובד ל-# אנשים".
- Checked in the second pass (origin/main `ae6a8712`, fetched again 27.11):
  - #277: open, draft, branch `chat/shift-cap`, 24 files, adds `supabase/migrations/20261128000500_shift_cap.sql` (read-only `gh pr view 277`).
  - Migrate applies with `supabase db push` and no `--include-all` (`.github/workflows/migrate-dev.yml:77`, `migrate-prod.yml:113`).
  - `tooling/vapid-keys.mjs` already makes the VAPID pair (docs/production.md:237), and ב5 already has the one-line `cron_secret` (docs/production.md:147-154). So PR 18 no longer makes secrets.
  - The console already draws every module's settings, `closedOnShabbat` included, at `app/(admin)/admin/businesses/[slug]/settings/`.
  - The browser floor: Next 16 supports Chrome 111+, Edge 111+, Firefox 111+ and Safari 16.4+ (`node_modules/next/dist/docs/03-architecture/supported-browsers.md:8-11`; the main checkout's node_modules has next 16.4.5, origin/main pins 16.4.6). `app/globals.css:8-9` defines `rtl:`/`ltr:` on `:dir()`; `:239-255` builds the accent tokens with `color-mix()` and `rgb(from …)`. `app/(app)/schedule/availability/availability-sheets.tsx:213` calls `toSpliced`. Regex lookbehind, also Safari 16.4, appears only in `packages/domain/people-import.ts`, `menu-import.ts` and `bank-account.ts`, none on a worker's path. `docs/design/apple-rework-plan.md:881` says the same floor, and there is no browserslist. Nothing in the app tells an old browser anything.
  - `playwright.config.ts:27-41`: three projects, all Chromium (Pixel 7 at 390, then 820 and 1440). CI installs Chromium only (`.github/workflows/ci.yml:255`).
  - he.json:1291 and :2108 also say "המנהל" in the masculine.
  - Daylight saving is handled and tested (`packages/domain/availability.test.ts:66-80` and the payroll tests), so no PR is needed for 26.3.2027.
  - Supabase's own project-wide SMS limit is already planned at 150 an hour (docs/production.md:127; the default 30 would stop a join day).
  - No note anywhere in the repo about Safari's 7-day limit on cookies a page writes itself (searched `docs/`, `packages/db`, `proxy.ts`): left as a check in Orel's round, not a PR.
- Not re-checked here, taken from the readers: the live site's Turnstile key, `demo.` and the GitHub settings (checked from outside on 27.11).
