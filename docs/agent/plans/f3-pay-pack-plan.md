# F3 for /clock/pay: verdict, scores, and the plan for one PR

Repo root: `C:/Users/Suyfoo/Desktop/Projects/ConceptAppV2` (main 9f7343fd). Every path below is relative to it. I edited nothing in the repo and ran no build, server or database. I ran one scratch model, `C:\Users\Suyfoo\AppData\Local\Temp\claude\bd2cb326b8aee579\a98c2070-ac24-4e32-b948-97520af656cd\scratchpad\f3design\packsize-all.js`, with the repo's tailwind-merge. It printed: people prop 2.90 MB escaped, pack 0.36 MB, phone rows 0.48 MB, tablet rows 0.49 MB and table rows 0.79 MB of markup. That matches dedupe-compact's figures.

## Verdict

**Pick dedupe-compact, form B, with four changes:**
1. A measure-only first commit.
2. A rule for the pack (below).
3. roles-view's pushState/popstate pattern for the tablet.
4. Scroll and query handling that match today.

Nothing in F3 gets /clock/pay under 1 MB, because no screen measures under 1.1 MB. Form B gets closest: about 2.75 MB at 300 people, down from 7.2 MB (−62%). That moves the page from "broken" to "slow".

| | Bytes at 300 | What the manager or accountant feels | Risk and size | CLAUDE.md and design fit | Payroll access |
|---|---|---|---|---|---|
| lazy-sheet | 2/5 (about 4.4 MB) | 3/5. Every desktop sheet now waits for a fetch, at 20–40 people too. The 550 ms rise hides only part of the wait, and none of it under reduced motion (globals.css:607-613). The tablet tap still redraws the whole month on the server. | 2/5. About 25 files: a new GET route, a client store, Zod for PersonRates, a personMonthOf refactor, DataTable's onIntent, a new ListSkeleton. | 4/5. Adds a loading state and 4 new messages. | 3/5. A new endpoint that has to mirror the person page (cache headers, the business check, the 409). |
| route-sheet | 2/5 (about 4.4 MB) | 2/5. A spinner and a wait on every open. Back now closes the sheet, and a reload lands on the person's page. | 1/5. The app's first parallel and intercepting routes, the unmatched-slot rules, about 30 files, and a little-tried mix with cacheComponents. | 3/5 | 4/5. Reuses currentPayPerson, but interception reaches every page under /clock/pay. Its redirect checks z.uuid(), and the demo's ids are slugs ("noa", data.ts:343-397), so the demo's sheet address would 404. |
| **dedupe-compact B** | **4/5 (about 2.75 MB, the closest)** | **5/5.** The desktop sheet still opens at once at any size, with 0 requests. A tablet tap goes from a full server redraw to nothing. | **4/5.** About 15 files. No new route, read, action or message. The pack is the one sharp edge. | 4/5. Phone and tablet share one list's markup. It is still switched by CSS, but Orel should confirm it. | **5/5.** No new access path. The browser gets less than today (no entry ids). |

### Where the three designs disagree, and what the code says

- **Today's tablet tap is a full server redraw.** The row links to `${paths.pay}?month=…&person=…` (pay-view.tsx:383). page.tsx awaits searchParams, and currentPayMonth runs every read again (pay.ts:249-418). At 300 that is the page's whole server time of about 5 s, plus about 4 MB of RSC. lazy-sheet and route-sheet keep this. dedupe-compact removes it.
- **Server-drawn rows are hydrated too.** React hydrates the DOM that server components produced. So "work moves to the client" overstates it: drawing the lists in a client island trades decoding about 600 RSC row trees for running PersonLine on 300 rows. Sharing one list also takes 300 rows out of hydration altogether.
- **The 1.1 MB floor is real.** `NextIntlClientProvider` in app/layout.tsx:80 inherits every message (he.json is about 470 KB compact, about 499 KB escaped in the flight). The 1 MB/3 MB band is itself marked as a first guess (budgets.ts:418-424).
- **The collector already splits the document.** documentOf (collect.ts:479-503) computes `flight.decoded` and `markup.decoded`, but no metric reports them. So the measure commit only needs two new rows.
- **The tablet press can be measured before and after with no app change.** PressContext carries the width (screens.ts:92), and `Shown` supports `changed` (collect.ts:990).

---

# PLAN: fix F3. /clock/pay draws everyone once, from one compact copy

## 1. Goal and what it can reach

- **This PR's target.** /clock/pay at 300 people goes from 7.2 MB to about 2.75 MB, opened. It leaves the "broken" band (over 3 MB).
- **Under 1 MB is out of reach for this PR, and for any single PR.** Every screen, even an empty one, measures 1.1 MB.
- **What would get closer** (estimates, each its own PR, the later ones Orel's decision):
  - shorter per-row class strings in packages/ui: about 2.35 MB;
  - messages sent per route instead of all of them (floor about 1.1 → 0.6 MB): about 1.9 MB;
  - drawing only the shape on screen, which breaks "render each shape": about 1.1–1.4 MB;
  - windowing or paging the 300-row table: under 1 MB.

## 2. The cause, with numbers (run 46422159653, the 300 job)

**The metric.** documentDecoded is `utf8(html)` of the whole document, uncompressed, including the inline flight scripts (collect.ts:491; budgets.ts:228-231; MB = 1024², budgets.ts:84). All three shapes are in every document, so it reads the same at 390, 820 and 1440.

**The numbers.**
- 7.2 MB = a 1.1 MB floor + 300 × about 21.2 KB per person.
- Elements: 26,201, of which 10,083 are hidden at 1440 and 20,550 at 820.
- 30 people: 1.7 MB. Last month: 7.3 MB, because October has about 0.9 more shifts per person, and they sit in the day arrays.

**Per person:**
- **Desktop people prop: 10.3 KB** (pay-view.tsx:451-457 → PayMonthTable, pay-table.tsx:81-88). This is every PayPerson field. Of that, `days` (payDays, pay.ts:290) and `rates.days` (personRates, packages/domain/pay-rates.ts:446-458) are about 9.0 KB. Only the one open sheet reads them (pay-table.tsx:199-226). At 300 the prop is about 2.9 MB.
- **Phone list: 4.05 KB** (pay-view.tsx:366-373). 300 server-drawn ListRows: 2.35 KB of flight element tree plus 1.69 KB of markup each.
- **Tablet list: 4.06 KB** (pay-view.tsx:379-389). The same rows drawn again, with a `?person=` href.
- **Desktop table markup: 2.77 KB** (the SSR of the client table).

So each person's summary is in the document six times, and their days once (three times for the tablet's chosen person).

## 3. The design

### Data flow

1. page.tsx calls currentPayMonth. Unchanged: same reads, F4's one hours read, no new read.
2. PayMonthView, a server component, keeps everything above pay-view.tsx:364 (header, file, close, BeforePayrollCard, everyone's details, filter, empty state).
3. It calls `packPayPeople(data.people, data.month)`.
4. The pack is the one prop of one client island, `PayPeople`.
5. The island runs `unpackPayPeople(pack, month)` once, in a useMemo.
6. The phone and tablet block and the desktop block both read the same PayPerson objects. Data and wording are identical across shapes by construction.

`PayMonthData.people` stays `PayPerson[]`. pay.ts, pay-types.ts, page.tsx and the demo's page and data don't change.

### New files

**`app/(app)/clock/pay/pay-pack.ts`.** Pure and shared: no "use client", no server-only. It exports `type PayPack`, `packPayPeople(people, month)` and `unpackPayPeople(pack, month)`.

The format follows one rule: **positional where a field is on every person or every shift; the rare, nested parts stay the domain's own objects.** Those rare parts are a shift's correction and original, the MonthWage, segments, holiday-pay lines and flags. That keeps the code small and the flags whole.

- **Person:** `[userId, name, photo, formIndex (ADDRESS_FORMS), bits (former 1, minor 2, noNumber 4), payrollNumber, totals: number[] (TOTAL_KEYS order), wage: MonthWage|null as is, absences: number[]|null (ABSENCE_KINDS order), rates: PackedRates|null, days: PackedShift[]]`
- **PackedRates:** `[restDay, minutes, buckets: number[] (BUCKETS order), nightShifts, estimateAgorot, missingWage 0|1, toCheck, open, segments, holidayPay, remarks, aboutPay (the last four as is), days: PackedRatesDay[]]`
- **PackedShift:** `[date, in, out (null while open), minutes, unpaidBreakMinutes, sourceIndex (PAY_SOURCES), bits (waiting 1, ownerOnly 2), correction?, original?]`
  - `date` is the day of the month when the date falls in `month`, else the full `YYYY-MM-DD`.
  - `in` and `out` are minutes of the day when the time matches `^\d{2}:\d{2}$`, else the string as it is.
  - Correction and original are trimmed when null.
- **PackedRatesDay:** `[date, minutes, shifts, regular?, ot125?, ot150?, rest150?, rest175?, rest200?, bits? (night 1, eve 2), restMinutes?, holiday?, oneOffRestDay?, remarks?]`. Trailing defaults (0, null, []) are trimmed.
- **The id.** PayDay.id, the entry uuid, is never sent. It decodes as `${userId}:${index}`. That keeps React keys unique and keeps dayRatesExtra's last-shift-of-the-day check working (rates-parts.tsx:498-502).
- **Constants.** `TOTAL_KEYS` and `PAY_SOURCES` each get a type-level exhaustiveness check against `keyof PayTotals` and `PaySource`. unpack builds typed object literals, so a new field on PayDay, RatesDay or PayPerson fails the typecheck until the pack handles it.
- **Nothing is worked out in the browser.** Every minute, bucket, total and agora is the engine's own.

**`app/(app)/clock/pay/pay-people.tsx`.** "use client". It holds what pay-view.tsx:364-459 drew.
- Props: `{ pack, month, selected, filter, amounts, restName, paths, hero, flatHero }`. `hero` and `flatHero` are the server-drawn PayHero (overlap and flat), so there are 2 copies instead of 3.
- Words come from `useTranslations("app.pay")` and `("modules.time_clock")`, under the existing WordingProvider, as PayMonthTable already does.
- **Block (a)**, `flex flex-col md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:items-start md:gap-6 xl:hidden`:
  - A left column with `{hero}`, then one `ListGroup` (`relative z-10 mx-3 -mt-[56px] shadow-float`) of 300 ListRows. Each row is a link to `personHref(paths.pay, id, month)`, with PersonAvatar, PersonLine and the minor Badge exactly as today, plus `onNavigate={open(id)}`.
  - The tablet's column, a `PageSection` with `className="hidden md:flex"`. It holds today's 392-444 for the chosen person: the name, the link to their page, the caption, WageSpans or MissingWage, RatesList, and PayDayList with dayRatesExtra or the empty line.
- **Block (b)**, `hidden flex-col gap-6 xl:flex`: `<div className="max-w-xl">{flatHero}</div>` and `PayMonthTable people={people} …`. PayMonthTable's API is unchanged.
- **Choosing a person on the tablet:**
  - `chosen` is state, initialised from `selected`.
  - `chosenOf(people, asked)` follows the server's rule (pay.ts:372-375): `people.find(id) ?? people[0] ?? null`.
  - A popstate listener sets `chosen` from `?person=`, as roles-view.tsx:433-447 does.
  - `open(id)` does nothing below `(min-width: 48rem)`, so a phone goes to the person's page. At that width and up it calls `event.preventDefault()`, sets `chosen`, and calls `window.history.pushState(null, "", url)`. The `url` is the current address with `person` set, so `month`, `show` and the demo's `estimate`, `close` and `absences` stay.
  - It then calls `window.scrollTo({ top: 0 })` when the column's top is above the viewport. That is the same jump today's navigation makes.
- **The current bar.** A row's `current` is `wide && id === chosen`, where `wide = useSyncExternalStore(matchMedia("(min-width: 48rem)"), …, () => false)`. So a phone never shows the bar or `aria-current`.
- In pay-view.tsx the island is keyed by `${month}:${filter ?? ""}`. A refresh after closing a month keeps the chosen person; a month change starts fresh.

### Changed files

- **pay-view.tsx:** lines 364-459 become `<PayPeople key=… pack={packPayPeople(data.people, data.month)} …/>`. Unused imports go.
- **packages/ui/list-row.tsx:** an optional `onNavigate?: (event: { preventDefault(): void }) => void` on the href variant only, passed to `next/link`. Link calls it only for a plain click, so ctrl, cmd or middle click still opens a new tab (node_modules/next/dist/docs/01-app/03-api-reference/02-components/link.md:453-503). Only client code can pass it.
- **packages/ui/list-row.test.ts:** a row without `onNavigate` renders as before.
- **packages/ui/README.md:** document the new prop, if it lists ListRow's props.

### Per device

- **Phone (390):** as today. A row opens the person's own page on the server.
- **Tablet (820):** looks the same. A tap shows the person beside the list at once, with no request, and puts `?person=` in the address. Back and Forward move between people. Opening a row in a new tab gives the person's page.
- **Desktop (1440):** as today. The table, and the sheet opening at once with 0 requests.

### Access

No new read, route, action or endpoint. The only gate is still payAccess through currentPayMonth. Amounts still leave the server stripped while payEstimate is off (pay-month.ts:114-116). The browser gets the same people as today, minus entry ids.

## 4. What changes on screen

No new words, no motion, no layout change, and rows stay 64 px tall. Three differences, all on a tablet:
- A tap no longer redraws the page.
- The current bar appears once the page hydrates, not in the first paint.
- A row opened in a new tab is the person's page, not the pay screen with them beside.

## 5. Tests

### Unit: `app/(app)/clock/pay/pay-pack.test.ts`
- **Round trip** on `demoPayMonth()`, `demoPayMonth(undefined, undefined, "off")` and absences "1": unpack(pack) deep-equals the people, except `days[i].id = ${userId}:${i}`.
- **Hand-built edge fixture**, each case round-tripped:
  - an open shift;
  - a correction whose original has no out;
  - an "added" correction with no name or note;
  - an ownerOnly waiting shift;
  - a date outside the month;
  - a shift 22:00–06:30, and one at 00:00;
  - a photo; former, minor and noNumber people;
  - null wage, null rates, null absences;
  - a wage missing since a day, and one never set; two wage spans;
  - two segments with amountAgorot;
  - holiday-pay lines with checks; several kinds of flag;
  - a rates day with a holiday, a one-off rest day, remarks and 2 shifts;
  - names and notes with quotes, backslashes, `$` and Hebrew.
- **JSON round trip** of the pack is unchanged.
- **No uuid** of an entry is in the pack.
- **Size guard:** 300 generated people stay at or under 1.4 KB per person as JSON. The model gives 1.25.

### Component: `app/(app)/clock/pay/pay-people.test.ts`
Rendered with renderToString under NextIntlClientProvider, with next/link mocked and onNavigate dropped, as details-list-view.test.ts:16-19 does.
- **Structure:**
  - one `/clock/pay/<id>?month=` link per person, and no href containing `person=`;
  - one `tbody tr` per person;
  - two hero slots;
  - no `aria-current` in the server's HTML.
- **Same output as today:**
  - for each demo person, the row subtitle equals PersonLine drawn from the original PayPerson;
  - the tablet column equals RatesList plus PayDayList with dayRatesExtra drawn from the original data.
- **chosenOf:** a known id, an unknown id, and an empty list.

### e2e: e2e/payroll.spec.ts, `pnpm e2e` at 390, 820 and 1440
- Every existing test stays green. The month-arrow focus test (line 228) now has two heroes.
- **Desktop.** Press Tamar's row button:
  - a dialog named Tamar opens, with the rest175 sentence and a shift's times;
  - no document or RSC request to `/clock/pay` or `/clock/pay/<id>` other than prefetches;
  - Escape closes it and the focus is back on her row button;
  - axe is clean while it is open.
- **Tablet:**
  - the first person is beside the list;
  - tapping Tamar puts `person=<TAMAR.id>` in the address and puts her heading beside the list;
  - no request with pathname `/clock/pay` follows the tap;
  - Back shows the first person again, Forward shows Tamar;
  - ctrl-click opens a new page at `/clock/pay/<TAMAR.id>?month=`;
  - expectCleanPage passes.
- **Phone:** a tap on Tamar's row opens `/clock/pay/<TAMAR.id>?month=`, with h1 Tamar.
- **Every width:** the document of `/clock/pay?month=` contains no `restMinutes` and no `"oneOffRestDay"`. These keys appear only in the old prop.

### e2e: e2e/design.spec.ts
The list at lines 182-201 stays. Add:
- at 820, on `/design/shell/clock/pay?estimate=off`, a tap on Yoav keeps `estimate=off` in the address and shows no estimate line beside the list;
- at 1440, Noa's sheet shows her days, and axe is clean.

### Measure tests
- measure/screens.test.ts: covers the selectors below.
- measure/budgets.test.ts and words tests: cover commit 1's metrics.

## 6. The measuring

### Commit 1 (measure only, no app change)
- **Two new numbers, reported only (no band).** In measure/budgets.ts, `flightDecoded` (`l.document.flight.decoded`) and `markupDecoded` (`l.document.markup.decoded`), from the warm loads, added to PAGE_METRICS. Their words go in he and en in measure/words.ts.
- **The tablet's press.** PAY_PERSON (screens.ts:213-231) gets `widths: ["tablet", "desktop"]`, and `make` branches on `context.width`.
  - The tablet's press clicks the last visible `payReady("tablet").selector` row. That keeps it right before and after the switch.
  - Its `shown` is `{ selector: "main section h2", changed: true }`. The side column is the only PageSection on that screen.
  - Adjust ESTIMATE_MS if screens.test.ts asks.

### After commit 4
- payReady's tablet selector becomes the phone's: `a[href^="/clock/pay/${PREFIX}"]`, with its comment and test updated.

### The labelled runs
Push commit 1 with the `measure` label first, for the "before". Push the final commit with the label for the "after".

| at 300 | before (expected) | after (expected) |
|---|---|---|
| documentDecoded (pay.this / pay.last / pay.owner) | 7.2 / 7.3 / 7.2 MB | about 2.75 / 2.8 / 2.75 MB ("slow", under 3 MB; the model is ±0.2 MB) |
| flightDecoded | about 4.5 MB (about 5.2 MB as escaped in the document) | about 0.9–1.0 MB (messages about 0.46, pack about 0.31, shell) |
| markupDecoded | about 2.0 MB | about 1.6–1.7 MB |
| documentSent (gzip) | 500 KB | about 300–380 KB |
| dataBrotli | 237 KB | about 90–150 KB (brotli sizes don't subtract; the run decides) |
| messagesBrotli | 98 KB | 98 KB |
| domNodes; hidden at 1440 / 820 | 26,201; 10,083 / 20,550 | about 21,000; about 5,000 / about 15,500 (the table alone is about 15,500, so still over the 15,000 band) |
| jsSent | 345 KB | 345 KB, plus about 5–8 KB |
| payPerson, tablet | a server redraw of the month, likely several seconds | a frame or two, no request to /clock/pay |
| payPerson, desktop | 0 navigations | unchanged |
| ready on the slowed phone | 11.8 s | lower, but still over its band: the server's about 5 s is untouched. Read it, don't assume it. |
| 30 people | 1.7 MB | about 1.25–1.3 MB |

### Gate after commit 1's run
At 300, pay.this should show **flightDecoded ≥ 3.5 MB** and **markupDecoded between 1.5 and 3.0 MB**. If not, the reconstruction is off and the gain would differ: stop and re-plan. Commits 2–4 can be built while the run goes, but are pushed only after it is read.

baseline.json stays as it is: no fix PR has changed it. The before and after go in docs/measure.md.

## 7. Commits, in order

Each one goes through `pnpm lint:fix` and `pnpm check`. After 4, also `pnpm build` and `pnpm e2e`, where the workflow allows; otherwise CI.

1. **Measure: the document's flight and markup apart, and the tablet's press on /clock/pay (F3, measuring only).** measure/budgets.ts, words.ts, screens.ts and their tests, measure/README.md. Push with the label; this is the gate.
2. **Pay: the month's people packed for the browser.** pay-pack.ts and its test. Nothing uses it yet.
3. **ListRow: onNavigate on a link row.** list-row.tsx, its test, packages/ui/README.md.
4. **Pay: everyone drawn once, from one copy (fix F3).** pay-people.tsx and its test, pay-view.tsx, payReady's tablet selector and its test, e2e/payroll.spec.ts, e2e/design.spec.ts.
5. **Docs:**
   - docs/measure.md gets a new section, "התיקון הרביעי: ... (F3)": before and after with both run ids, why, what changed, how it is known right, and what still fails.
   - measure/README.md.
   - The docs/ROADMAP.md item, as F4, F2 and F13 had.
   - A docs/agent/LOG.md entry, with the defaults below.

## 8. Risks

1. **Still over 1 MB, and close to 3 MB.** About 2.75 MB is within the model's error of the 3 MB line. If the run shows more than 3 MB, the packages/ui class trim is the next PR.
2. **The pack must be exact, because it is payroll.** The guards: the round trip over three demo months and the edge fixture, the render-equality tests, and nothing recomputed in the browser.
3. **Hydration mismatches can now happen in the lists too** (Hebrew numbers, ₪). The table already relies on the same formatters for 300 rows. expectCleanPage and never-send catch a console error.
4. **pushState with Next's router.** The same pattern already works in roles-view.tsx:828 and 433-447. e2e covers Back and Forward. A refresh after closing a month keeps `?person=`.
5. **The tablet's links mean something new.** They point at person pages, so visible rows now prefetch person pages up to their loading boundary, as the phone's already do. Check the run's prefetch lines.
6. **CLAUDE.md's "render each shape".** Phone and tablet share one list's markup, switched by CSS, and the tablet adds its column. If Orel says no: draw a second, tablet-only list in the island with today's `?person=` href and the same onNavigate. That costs about +0.49 MB and about +5,100 elements, and nothing else changes.
7. **Still about 21,000 elements, and the phone still hydrates the hidden 300-row table.** The server's time is untouched.
8. **This departs from the plan's F3 line** ("loads one person's days when their sheet opens"). The days stay in the page, packed, at about 0.31 MB at 300. In exchange: no new endpoint, no wait at any size, and sheets that work offline once the page is in.
9. **Meaning changes in the measuring.** A new tablet press, the tablet's ready selector, and two new reported numbers. The comparison will flag them as new.
10. **ListRow.onNavigate is a function**, so only a client caller can pass it.

## 9. What not to touch

- pay.ts, pay-types.ts, pay-access.ts, pay-month.ts and pay-hours.ts: no read, and no change to PayMonthData.
- page.tsx, actions.ts, close-month.tsx, export/ (the month's file has its own reads), details/, `[person]`/ and person-pay-view.tsx.
- PayMonthTable's API, the Sheet, DataTable, PayHero, MonthRow, BeforePayrollCard, NoteView and the payroll.view log.
- messages/ (no new keys), the database, migrations and RLS.
- app/layout.tsx's NextIntlClientProvider (the floor is a fix of its own).
- The class strings of ListRow and DataTable (a follow-up).
- The other heavy screens.
- measure/baseline.json.

## 10. Defaults to put to Orel (decisions page)

1. Phone and tablet share one list. The alternative is two lists, at +0.49 MB and +5,100 elements.
2. Days stay in the page, packed. The alternative is loading them per sheet: −0.31 MB, but a wait on every open.
3. The steps toward 1 MB, in order:
   - per-row class trims in packages/ui (every screen);
   - messages per route (every screen);
   - drawing only the shape on screen, or windowing or paging the table. This breaks "render each shape" and changes find-in-page and print.

---

## The heavy pages

**They partly share the cause, and they should be follow-up PRs, not this one.** Four screens sit on the same 1.1 MB floor: availability (4.7 MB), team (4.1 MB), clock team (4.1 MB) and the console's business page (3.8 MB). All four draw every person on the server once per shape, so each person is in the document as markup plus a flight element tree, once per shape. That is the part of pay's cause that F3's island fixes. Where it shows:
- clock team: an xl:hidden ListGroup at app/(app)/clock/team/team-view.tsx:217 and a hidden xl:block table at :240;
- team: FileColumns, xl:hidden, at app/(app)/team/team-view.tsx:378, and Everyone, hidden xl:block, at :394;
- availability: the lists at team-availability-view.tsx:245 and 344, and the desktop week table at :432.

None of them sends a per-person array of days to a client component the way pay's people prop does. The exception is clock team's ConfirmCard, which gets every waiting shift as props (data.toConfirm, about 620 at 300; team-view.tsx:103-108). That is the closest to pay's own cause.

The same pattern applies to each: one data copy into one client island, the shapes drawn from it, and one list where phone and tablet show the same rows. Each still needs its own reading and its own measured PR. **Suggested order:**
1. ~~A packages/ui PR that shortens the per-row class strings that every one of these screens repeats: ListRow's 415-character link class (list-row.tsx:74-81), and DataTable's per-cell class and numeric span (data-table.tsx:66, 95-101, 156-163). It is worth about 0.3–0.4 MB on pay at 300.~~ Built on 5 December 2026 (branch chat/row-classes, plan `heavy-rows-plan.md`): the styles of ListRow, PersonRow, Avatar, PersonAvatar's face, Badge and DataTable written once as classes of `app/globals.css`'s components layer, and the rows' chevron an SVG of our own. Merged as #319. At 300, team 4.1 → 3.4 MB, clock team 4.1 → 3.4, the console 3.8 → 3.0 and availability 4.7 → 4.5 (runs 46465467437 and 47561935371; `docs/measure.md`).
2. ~~Clock team.~~ Built on 6 December 2026 (branch chat/heavy-clock-team, plan `heavy-clock-team-plan.md`): the waiting entries' card draws the 5 oldest with the rest one press away, the entries and the month's people travel as two compact packs (`team-pack.ts`), and one client island draws the list and the table (`team-people.tsx`). Merged as #320. At 300, 3.4 → 1.6 MB opened and 13,015 → 6,503 elements (runs 47585658460 and 47587843013, both 6 December; `docs/measure.md`).
3. ~~Availability, the heaviest.~~ Built on 6 December 2026 (branch chat/heavy-availability, plan `heavy-availability-plan.md`): the team's answers travel as one compact copy (`team-answers-pack.ts`), one client island draws the lists and the table (`team-answers.tsx`), and a list of more than 41 shows its first 40 with the rest one press away (`@domain/first-shown`). Merged as #322. At 300, 4.5 → 1.4 MB opened and 21,882 → 4,651 elements (runs 47587730520 and 47596542241, both 6 December; `docs/measure.md`).
4. ~~Team.~~ Built on 6 December 2026 (branch chat/heavy-team, plan `heavy-team-plan.md`): the invites and people travel as one compact copy (`people-pack.ts`), one client island draws the lists and the table (`team-people.tsx`), and a list of more than 41 invites or people shows its first 40 with the rest one press away. Merged as #324. At 300, 3.4 → 1.4 MB opened and 14,527 → 3,317 elements (runs 47635518887 and 47669179367, both 6 December; `docs/measure.md`).
5. ~~The console page, after it is traced.~~ Built on 6 December 2026 (branch chat/heavy-console, plan `heavy-console-plan.md`): the members and invites travel as one compact copy (`people-pack.ts`), one client island draws the list and the table (`business-people.tsx`), and a business with more than 41 members shows its first 40 with the rest one press away; every invite is always drawn. Merged as #325. At 300, 3.0 → 1.7 MB opened and 12,658 → 7,013 elements (runs 47640356119 and 47683457469, both 6 December; `docs/measure.md`).

**Follow-ups of steps 2 to 5, each small and its own PR:** ~~one shared press for the rest (`ShowRest`, its busy check and `useShowRest`, written again in each of steps 2 to 5) in `packages/ui`~~ (built on 6 December 2026, branch chat/show-rest, plan `show-rest-plan.md`: `@ui/show-rest`, the press with its row and its window, and the four screens draw it; nothing seen, heard or measured changed. Merged as #327); ~~the hidden form fields that let an invite link work before the page finishes loading, on `/team` and the console together (about 0.1 MB and 1,000 elements at 300 on the console)~~ (built on 7 December 2026, branch chat/hidden-fields, plan `hidden-fields-plan.md`: the three link forms take a plain function in the browser, `forInvite` in `app/invite-share.tsx`, so React writes no hidden fields and streams no part of its own for each; at 300 the console 7,013 → 5,714 elements and 643 → 528 KB without its data, the team 3,317 → 2,918 and 344 → 309 KB, runs 47718790056 and 47721569749. Merged as #328); and, if a business imported from a big list ever matters, the console's waiting invites 40 at a time too (at 300 with 130 waiting, 100 open and 30 expired (written 255 before #328), the browser drawing them is why the console's JavaScript on the slowed phone rose by about 15% beyond the run's noise).

The messages floor is a separate fix, and every screen shares it.