# PLAN: analytics per business ("נתונים")

Written 6–8 December 2026, in a live session, from Orel's request of 6 December. Facts were
read at `362e878d`; `origin/main` is now `66f99cb9`, whose changes since (the heavy pages, docs)
touch none of the tables below. The order of the four new features, and how they connect, is in
`docs/agent/plans/new-features-overview.md`. This plan is first in that order (Orel, 8 December).

The mock screen: https://claude.ai/artifact/BdNapxdBYAFwqftXgfYvPw (source
`docs/agent/pages/analytics-mock.html`), at phone, tablet and desktop, for a restaurant and a
shop, as the owner and as a department manager.

## 0. בקצרה

מסך "נתונים" לכל עסק: מה קרה השבוע או החודש, בגרפים ובמילים. כמה הזמינו מהמחסן בכל רשימה
בכל יום, מה הכי הרבה הוזמן, אילו רשימות נגמרו בזמן ואילו באיחור, כמה שעות עבדו, כמה
משמרות אוישו, ומתי הכי עמוס. בראש המסך "מה כדאי לבדוק": שלושה משפטים על מה שחריג.
פתוח לבעלים ולמנהלים (אורל, 8.12), ולכל תפקיד אחר שהבעלים מדליקים. בלי שמות של עובדים
ובלי שקלים. כל כרטיס בא מהמודול שלו, אז כל סוג עסק רואה את מה שיש לו: חנות בלי מצב
מלצרות רואה "כמה אנשים בעבודה לפי שעה" במקום "הזמנות לפי שעה".

## 1. Goal

Orel's words: analytics for every business, open only to those allowed, "how much was ordered
from a manager in each list each day", charts and pies, what interests every business.

A screen that answers, for a week or a month, with no setup per business:
- **Lists:** how much each list asked for each day (orders between departments), what was
  asked most, which lists finished on time, late or not at all.
- **The clock:** hours worked per day, against the period before.
- **The schedule:** shifts filled against needed, swaps, days off.
- **Order taking** (where it is on): when the floor is busiest, the dishes sent most.
- **What to check:** up to three plain sentences about what stands out.

## 2. What exists (and what this adds)

| Need | Exists | Adds |
|---|---|---|
| Order quantities per list per day | `lists` (`opens_at`, `template_id`, `from_department`, `asks_quantities`, `status`, `late_at`) and `list_items` (`requested`, `given`, `template_item_id`, `label`), `lists.sql:246-391`; index `lists_day_idx (business_id, opens_at desc)` | An aggregate per day, list and item |
| On time / late / missed | `status` (open, finished, missed, cancelled) and `late_at` (`list_schedules.sql:2711`) | Counts per day and per list |
| Units on order items | **Missing.** `unit` is allowed only on number items (template check, `lists.sql:172`); order units live in `hint` text ("חביות") | A `unit` on items that ask a quantity (A3) |
| Hours | `time_entries` (`clock_in`, `clock_out`, cancellation fields), `time_breaks` (`unpaid`); index `time_entries_business_clock_in_idx` | Minutes per local day, as recorded |
| Coverage | `schedule_shifts.needed` against `shift_assignments`; `shift_swaps.status`; `absences` | Per day |
| Busy hours, dishes | `order_rounds.sent_at`, `order_lines.quantity`, `item_id`; no grant to any role, reads only through security-definer functions (`order_taking_orders.sql:286-299`); who did what cleared after 30 days | Counts per hour and per dish, no money |
| Manager overview | `/lists/today`: 7 days, a table of readings, per-day missed/late/out-of-range counts (`today-data.ts:23`, `list-types.ts:555`) | Longer periods, all modules, charts |
| Charts | None. No chart library in `package.json`; `packages/ui` has `coverage-bar`, `progress-ring`, `count-up`, `data-table` | Small chart components of our own |
| Who may see | The roles screen (`/manage/roles`) and `holds_perm`; areas are listed in `MODULE_AREAS` / `PLACE_AREAS` (`packages/domain/role-access.ts:29,40`) | One new area, "נתונים", none or view |

What it does **not** need: no change to roles beyond one area, no departments work (the
department filter comes after the departments plan), no new data collection.

## 3. The design

### 3.1 A module: `insights`

- `modules/insights/manifest.ts`: key `insights`, words under `modules.insights`, `nav: null`
  (no tab: the tab bar already holds Home and four modules), `page: { href: "/insights" }`,
  a home widget for holders, and its permission declaration (3.2).
- Migration `…_insights_module.sql`: `alter type public.module_key add value 'insights'` in its
  own file, as each module before it did (`20261109000550_lists_module.sql`).
- Migration `…_insights.sql` (A1a): the module's row, off, in every business. A1b switches it on
  in every template (`jsonb_set(def, '{modules,insights}', '{"enabled": true, "settings": {}}')`:
  the parent key is missing, so setting `{modules,insights,enabled}` would change nothing) and every
  business, demo included. It is read-only and closed to workers, so on everywhere costs nothing.
- **Cards come from the modules.** A manifest gets an optional `insights` list: the cards that
  module adds (`lists.orders`, `lists.onTime`, `time_clock.hours`, `scheduling.coverage`,
  `order_taking.busy`, `order_taking.dishes`, and `time_clock.busy` for a business without
  order taking). The screen draws the cards of the modules that are on, in the manifest's
  order. A new module adds a card the same way, and a business of a new kind needs nothing.

### 3.2 Who sees it

- Permission `insights.view`, area and module `insights` (`permission_keys_module_area_check`
  allows a key without a module only in team and manage): levels none and view, a new kind of
  area on the roles screen (`VIEW_AREAS`), drawn with team's and manage's level control. `default_roles` `{manager}`: owners always, managers on by default (Orel, 8
  December), workers off, accountants never (`private.accountant_perms()` unchanged).
- The roles screen shows "נתונים" with none / view for every role, built-in or named. The
  owner switches it per role, as today. Only owners and the ConceptApp team change it (15
  November, unchanged).
- No names of people anywhere on the screen. Rows are lists, items, days and hours.
- No money: no sums of orders, no labour cost. Order sums wait for the accountant's answer
  (ROADMAP: "בלי סכום… עד שרואה החשבון יענה"); labour cost is A6, after Orel.

### 3.3 Reading the numbers

One security-definer function per card family, `stable`, `set search_path = ''`, plpgsql so the
check runs first whatever the plan (a guard in a CTE can be skipped when a join finds no rows),
each starting with `private.insights_window(business, module, key, start_day, end_day)`: the
caller holds `insights.view` **and the key that already shows the same rows one by one**
(`lists.manage` for the lists' cards, `clock.edit` for the hours, the schedule's edit for
coverage), each through `private.businesses_holding` so a view session as a role counts; both
modules on; else `42501`; a window of 1 to 93 days, else `22023`. Granted to `authenticated`
alone. Parameters `start_day`/`end_day` (`from` is reserved, `from_day`/`to_day` are columns
of `absences`). Results that grow with days × lists are one JSON array (PostgREST cuts a
function's rows at 1,000). They return aggregates only: no user ids, no names.

| Function | Returns, per local day (business `timezone`) |
|---|---|
| `insights_list_orders(business, from, to)` | per list template that asks quantities: lists sent, and per item (`template_item_id`, else the snapshot `label`) the sum of `requested` and of `given`, the times asked, and the `from_department` |
| `insights_list_status(business, from, to)` | per list template: finished on time, finished late (`late_at` before `finished_at`), missed, cancelled, still open |
| `insights_hours(business, from, to)` | worked minutes (clock in to out, open entries to now and at most 24 hours, cancelled excluded, unpaid breaks out unless removed), split at local midnight, and how many people; entries read from 24 hours before the window, by `time_entries_business_clock_in_idx` |
| `insights_coverage(business, from, to)` | needed and filled per day; swaps by status; absence days by kind |
| `insights_orders(business, from, to)` (A4a; planned as `insights_orders_busy`) | rounds sent per business day, and per weekday and local hour; lines per dish (count and quantity) |
| `insights_clock_busy(business, from, to)` (A4c) | per weekday and local hour, the minutes worked (as `insights_hours`, split by the hour) and how many such hours the window has had by now |

- Hours are **as the clock recorded them**, before payroll rounding, and the screen says so
  ("לפי השעון"). Running the payroll engine (`payrollMonth`, TypeScript) per view is what F4
  had to fix; an aggregate in SQL is cheap.
- The day boundary is the business's `timezone`; the week starts on the scheduling setting
  `weekStartsOn`.
- The comparison ("38 יותר מהשבוע שעבר") is the same function over the period before.
- **No new tables in A1–A4.** If the measuring at 300 shows a slow month, a daily rollup table
  (`insights_daily`, written by the existing per-minute tick) comes as its own PR, measured
  first. Indexes the functions need beyond `lists_day_idx` and `time_entries_business_clock_in_idx`
  are added only where `EXPLAIN` as each viewer shows a scan.

### 3.4 The screen

`app/(app)/insights/page.tsx`, reached from:
- **Home:** a card "השבוע בעסק" for holders: one sentence (hours, shifts filled) and its link.
- **`/manage`:** a row "נתונים".

Not a tab (the tab bar is full: Home plus four modules, `MAX_MODULE_NAV`). The query string keeps
the period: `?period=week|month&at=YYYY-MM-DD`.

| | Phone (< 768) | Tablet (768–1279) | Desktop (≥ 1280) |
|---|---|---|---|
| Header | Large title, period (Segmented), "כל העסק" menu (after departments) | Title, filters beside it | The same, sidebar |
| Top | Hero (business colour): hours, change, shifts filled, a sparkline per day; "מה כדאי לבדוק" floats over it | Hero and the float side by side, overlapping | The same, wider |
| Cards | One column | Two columns; orders full width | Six-column grid: orders 4, lists 2, then hours, schedule, busy 2 each |
| Orders | Stacked columns per day by ordering department, legend with totals, "הכי הרבה הוזמן" under it | Chart and top items side by side | The same; "כטבלה" shows lists × days |

- One hero and at most one accent card per screen (the float is a `float` card).
- Every chart: `role="img"` with a sentence for screen readers, a tooltip on hover and focus,
  a "כטבלה" view with the same numbers, a legend for two series or more, values in text tokens,
  never colour alone (statuses carry an icon and a word).
- Empty states: a new business sees what each card will show once there is data, and one line
  on what to do ("שולחים רשימה ראשונה מ'רשימות'").
- Every string in `messages/he.json` and `en.json` under `insights.*`, ICU plurals, `t.rich`
  with `<ltr>` for numbers in sentences.

### 3.5 Chart components (`packages/ui`)

Our own, SVG and CSS, no library (a new package needs Orel's OK and none is needed):
`ColumnChart` (stacked or single columns, baseline, gridlines, legend), `Donut`, `Sparkline`,
`RankBars`, `HeatGrid`, `ChartTable`. Chart colours become tokens `--chart-1..4` in
`app/globals.css`, light and dark, checked with the dataviz validator (blue, orange, aqua,
yellow passed both modes on 6 December; light needs direct labels, which the cards have).
Each goes on `/design`, and the screen gets twins at `/design/insights` with mock data, as
chat and order taking have.

### 3.6 "מה כדאי לבדוק"

Pure functions in `packages/domain/insights.ts`, unit-tested, over the aggregates: a list late
three times or more in the period; a day that asked one and a half times the period's median
or more; shifts next week still missing someone; hours up or down by a quarter or more. At most
three, most urgent first, each a link to where it is fixed. No machine learning, no guesses.

### 3.7 The demo

The hosted demo restaurant and shop get eight weeks of past lists, punches and shifts, written
by the demo seed and its reset, so the charts aren't empty on day one. Written as past rows of
the demo businesses only, sending no notifications (the demo's rules in `docs/AGENT.md`).

## 4. The PRs

| PR | What | Proof |
|---|---|---|
| **A1a** | The database alone (as the hiring file's H4): the module (off), `insights.view` and its area on the roles screen, `insights_list_orders`, `insights_list_items`, `insights_list_status`, `insights_hours` | pgTAP: refused without the key or the area's key, tenant isolation, the owner's switch, a view session, a worker, the accountant, anon; 93 days and 94; unit tests |
| **A1b** | The screen with the hero (hours, a sparkline), the orders, lists and hours cards, `ColumnChart`, `Donut`, `RankBars`, `Sparkline`, `ChartTable`; Today's card for key holders (from the lists and the hours); the manage row; twins on `/design`; the module on everywhere; eight weeks of demo lists and punches; lists in the measuring seed | e2e at 390/820/1440; hours checked against the clock's screen for a fixture week; the `measure` label at 300 |
| A2 | Coverage: `insights_coverage` (through `schedule_weeks` to the shifts of published weeks), the schedule card. Built 8 December 2026: days away are counted without their kind, which only the clock's editors and pay holders read, and only for the active staff; a swap whose shift began undecided is counted apart, never as waiting | The same |
| A2b | The hosted demo's eight past weeks of shifts, published, on the days the team punched, asking what those who worked can give (built 8 December 2026) | pgTAP in `demo_history.test.sql` |
| A3a | "מה כדאי לבדוק" (built 8 December 2026): next week's short shifts, lists late three times, the hours a quarter up or down, a day half as busy again, three at most | Unit tests; e2e on next week's row |
| A3b | A `unit` on items that ask a quantity (template, snapshot, editor field, the console): a check's unit, the templates' orders' hints made units, the list's and the send screen's words, the analytics' amount when one unit | Unit tests; pgTAP `list_units`; a template without units keeps working |
| A4a | Order taking's read, the database alone (built 8 December 2026): `insights_orders`, one object of the rounds and quantities kept per business day, per weekday and local hour, and per dish, with when the business day ends; read with `insights.view` and `order_taking.edit` | pgTAP `insights_orders`: what counts, each round's own business day, an hour from the minute the day ends, nobody who sent, who reads |
| A4b | `HeatGrid`, the busy and dishes cards, the twins, e2e (built 8 December 2026): the grid of rounds by weekday and hour from the business day's end, the busiest hour named when it is one, the eight dishes ordered most; for whoever reads `insights_orders` | unit tests for `busyGrid`; e2e on the twin; the page sweep at 390/820/1440, light and dark |
| A4c | `time_clock.busy` for businesses without order taking (built 8 December 2026): `insights_clock_busy`, and on /insights "מתי הכי הרבה אנשים בעבודה", the people at work on average by weekday and hour, where order taking's grid isn't | pgTAP `insights_clock_busy`; unit tests for `staffedCells`; e2e on the twin (`?state=clock`) |
| A4d | The hosted demo restaurant's past orders (built 9 December 2026, Orel's default of 8 December accepted on 9 December): eight weeks of closed orders on the days and at the hours its team punched, more at lunch, kept by the hourly job, which still deletes a demo's other orders after two days | pgTAP in `demo_history.test.sql` |
| A5a | The department, the database alone (built 9 December 2026): the hours, when people are at work and the lists' reads take `of_department` (the hours for it, the orders it asked or was asked, the lists it holds); the schedule's and order taking's stay the business's; the demo's and the test business's past hours take their shift's department. A cell under three people waits for D3, the first reader without the area's key | pgTAP `insights_departments` |
| A5b | The filter on `/insights` (built 9 December 2026): "כל העסק" or a department, kept in the address, where the business has two live departments or more and the person sees the lists or the hours; the schedule's and order taking's cards say they are the whole business's | twin `/design/shell/insights?department=kitchen` |
| A6 | Labour cost for pay holders, only if Orel and the accountant say yes | — |

**Scope of the first PRs (A1a, A1b):** the first two rows and nothing else: no schedule, no
order taking, no sentences, no units, no department filter, no export. Hours moved into A1
after the business review: the general template's lists ask no quantities and have no times,
so a barber or a clinic would otherwise open an empty screen.

## 5. What waits

- A department manager's own view: the departments plan, D3 (the department filter itself, A5a and A5b, built 9 December 2026). Cells under three people get hidden then, for a reader without the area's key.
- Money: order sums, labour cost (A6), until the accountant answers and Orel agrees.
- Export to Excel, a custom date range, a year view.
- Per-person numbers (hours, lateness per worker): not planned; it changes the screen from
  "how is the business doing" to watching people. Only if Orel asks.
- Branches compared side by side: the departments plan, section on branches.

## 6. Risks

1. **Speed at 300.** A month of lists and punches for 300 people, read per view. The `measure`
   label on A1 and A2; a rollup table only if it is slow.
2. **Numbers that disagree.** Hours "as recorded" differ from payroll's rounded hours. The card
   says "לפי השעון", and the hours card links to `/clock/pay` for pay holders.
3. **Units.** Until A3, an item's total has no unit, and items with different units are never
   summed together: totals are per item only.
4. **A security-definer read that leaks.** Every function checks the key first and returns no
   user ids; pgTAP covers each with a worker, an accountant, another business and the anon role.
5. **Empty charts.** A business in its first week sees little. Each card has an empty state, and
   the demo has history.

## 7. Defaults to put to Orel

1. Owners always, managers on by default, others off, no accountants (Orel chose this on 8 December).
2. Not a tab: from Home and the management page. Alternative: a tab in place of one module.
3. The period opens on the current week so far, with last week and the month a tap away.
   Alternative: the last full week.
4. Hours as the clock recorded them, before rounding for pay. Alternative: payroll's numbers.
5. No names of workers on the screen. Alternative: hours and lateness per person for owners.
6. No money until the accountant answers. Alternative: labour cost for pay holders now.
7. Our own small chart components, no library. Alternative: a chart library (a new package).
8. The demo gets eight weeks of example history. Alternative: empty charts until used.
9. Up to three months at a time. Alternative: a year.
10. On in every business from the start. Alternative: switched on per business from the console.

## 8. After the reviews (8 December 2026)

Business, design, database and security reviews ran on this plan and the mock. What changed:

- **Hours in A1** (business): every business with the clock gets a hero and a card on day one.
- **Each card asks its area's key too** (security): `lists.manage` for the lists, `clock.edit`
  for the hours, the schedule's edit for coverage. A worker given analytics alone sees no card.
  With departments (A5) a cell of fewer than three people is hidden.
- **Database** (database): `businesses_holding`, not a two-argument `holds_perm`; module and
  area checks; plpgsql guards; JSON arrays past 1,000 rows; removed breaks; the 24-hour bound;
  the area check and the module-area check; templates set at `{modules,insights}`; lists in the
  measuring seed (A1b), or the `measure` label proves nothing for lists.
- **The screen** (design), for A1b:
  - The orders card's title from the data: "מה הזמינו מ{department}" per receiving department,
    or the list's name; never "מהמחסן".
  - A column counts the times an item was asked ("כמה פעמים ביקשו פריט, בכל יום"), not units;
    until A3 the top items say "6 פעמים", never an amount.
  - The total printed above each column, and a one-line summary per card ("ביום שישי הזמינו
    הכי הרבה"): light mode's orange, aqua and yellow are under 3:1 on white.
  - Each chart `role="img"` with a sentence; the table for details. "כטבלה" 44px, one label.
    Focus stays on the period control and `announce()` reads the new period.
  - Desktop: the table beside the chart, no toggle. Phone: the table's days in rows.
  - Hero number `text-2xl` (34); axis labels `text-sm`; whole-number gridlines; the date range in
    `<ltr>`; "38 שעות יותר"; an arrow, not a chevron; insights are links; reuse `DataTable`,
    `ChoiceMenu`, `WeekStrip`; one order for departments everywhere; the empty state's link
    "שליחת רשימה".
  - The department manager's note: "רואים כאן רק את המטבח. את כל העסק רואים הבעלים והמנהלים",
    and the department as text, not a disabled button.
