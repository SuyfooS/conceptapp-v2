# PLAN: departments working as one whole (and branches, later)

Written 6–8 December 2026, in a live session, from Orel's request of 6 December. Facts were read
at `362e878d`; `origin/main` is now `66f99cb9`, with no change to departments since. Third in the
order of `docs/agent/plans/new-features-overview.md`.

Orel, 8 December: "סניפים או מחלקות" means **departments of one business** for now (his example:
kitchen, storeroom and a stand). Separate branches are designed here (section 8) and built when
a business with branches signs.

## 0. בקצרה

מחלקות כבר קיימות: רשימות נשלחות למחלקה, מחלקה מזמינה ממחלקה אחרת, לכל מחלקה קבוצת צ'אט,
ובמצב מלצרות כל מנה הולכת למחלקה שמכינה אותה. מה שחסר כדי שהמטבח, המחסן והדוכן יעבדו יחד:
1. **הסידור והשעון יודעים מה המחלקה:** כל תפקיד במשמרת שייך למחלקה, וכל כניסה לשעון נרשמת
   למחלקה. ככה רואים שעות לפי מחלקה ומי עובד עכשיו בכל מחלקה.
2. **מסך למחלקה:** מי במשמרת עכשיו, הרשימות שלה, מה היא הזמינה ממחלקות אחרות ומה הזמינו
   ממנה, והצ'אט שלה, במקום אחד. ההזמנה מקבלת גם "התקבל" אצל מי שהזמין.
3. **מנהל/ת מחלקה:** מנהל/ת שמנהל/ת רק את המחלקה שלו: הרשימות, הסידור והשעות של המחלקה,
   ורואה רק אותה במסך הנתונים.
סניפים נפרדים (כמה מקומות, צוות לכל אחד, בעלים אחד) מתוכננים כאן ונבנים כשיש עסק כזה.

## 1. Goal

The departments of one business work as one whole: each knows who is on now, what it asked of
the others and what they asked of it, its lists and its people; a manager can run one
department; the schedule, the clock and analytics see departments.

## 2. What exists

- **Tables** (`20261109000600_lists.sql:48-84`): `departments` (key, name, position, archived),
  at most 30; `department_members (department_id, user_id, added_at)`, several per person, staff
  only, no history. Written by `set_departments` and `set_department_members`. Each template has
  its own (restaurant: kitchen, floor, bar, storeroom; shop: stock).
- **Screens:** `/manage/departments` and the console's business settings (`DepartmentsEditor`).
- **Lists:** sent to a department (holders live); orders between departments (`from_department`,
  `asks_quantities`; a department member sends its own order without a permission,
  `app/(app)/lists/lists.ts:768-773`); passing a list (`list_passes`); a department filter on
  `/lists`.
- **Chat:** one group per department. **Documents:** sent to a department.
- **Order taking:** menu categories and items routed to a preparing department; one ticket per
  department per round; prep screens tied to a department.
- **Clock:** only to choose whom a worker asks to fix hours (own departments first).
- **Missing:** scheduling has no department (positions live in its settings,
  `shift_assignments.position_key`); `time_entries` has no shift and no department; there is no
  department manager (`20261128000800_clock_editors.sql:22`; deferred in
  `pilot-close-plan.md:521`); orders have "given" but no "received"; no branch anywhere, and
  `memberships_one_staff_idx` keeps one active staff membership per login.

## 3. D1: the schedule and the clock know the department

- **Positions get a department.** The scheduling setting `positions[]` gains an optional
  `department` (a department key). Templates fill it (restaurant: cook → kitchen, waiter → floor,
  bartender → bar; shop: cashier → tills). A business edits it in `/manage/scheduling`, beside
  each position, from its departments.
- **Shifts carry it.** `shift_assignments` gains `department_id` (nullable, composite FK to
  `departments (id, business_id)`), written when a person is placed, from the position. A position
  without a department leaves it null.
- **Punches carry it.** `time_entries` gains `department_id` (nullable, composite FK), set at
  punch-in by the server: the department of the person's assignment overlapping now (the same
  window the clock already uses to match a shift), else the person's only department, else null.
  A person in two departments with no shift picks one on the punch screen only when the business
  turns that on (a clock setting, off by default). Corrections keep or change it with the reason.
- **What it unlocks:** hours by department (analytics A5), who is on now in each department, the
  build screen filtered by department.
- Migration with backfill: assignments from their position's department; past punches stay null
  ("לא משויך"), since guessing them would rewrite history.

## 4. D2: a department's screen

`/departments/[key]`, from `/lists`' department filter, from the department's chat group header
and from Home for its members:
- **Now:** who is on shift in it and who has punched in (names, as the team screen shows today to
  whoever sees the team).
- **Between departments:** what it asked of others today and what others asked of it, each with
  its state: asked, given, received. **"התקבל"** is new: the asking department confirms what came
  (`list_items.received`, an integer like `given`, and `lists.received_at/by`), optional per order
  template (`confirmReceipt`), off by default. A difference between given and received is shown in
  words, not as an error.
- **Its lists:** open and done today, as `/lists` shows them, filtered.
- **Its chat:** the group, one tap away.
Phone: those four as cards in that order. Tablet: two columns (now and between departments; lists
and chat). Desktop: a board of the business's departments side by side, each a column with the
same cards, for whoever sees all of them (the owner, a manager); a department manager sees their
own.

## 5. D3: the department manager

- `department_members.leads boolean default false` (or a separate `department_leads` table if the
  database review prefers history). Set on `/manage/departments` by those who edit departments.
- What a lead may do in their department is a set of **department switches** chosen per business
  on `/manage/roles` ("מנהל/ת מחלקה"): manage and send the department's lists, build (not publish)
  the department's part of the schedule, confirm and fix its people's punches, moderate its chat
  group, see analytics filtered to it. Defaults: lists and analytics on, the rest off.
- **In the database:** a helper `private.leads_department(business, department, key)` and policies
  that add "or the row belongs to a department I lead and my business gave leads this key", per
  table (lists by `recipient_department` / `from_department`; assignments by `department_id`;
  time entries by `department_id`). Each policy gets pgTAP for a lead of another department.
- The roles plan's R13 (areas from manifests) lands first, so department switches reuse its
  declaration shape (`scope: "department"` on a permission declaration).

## 6. The PRs, and the first

| PR | What |
|---|---|
| **D1a** | Built 9 December 2026 (`20261209000100_departments_on_shifts.sql`): a department on each placement (the shift pattern's, else the position's) and each punch (the person's shift at its start, else their only department), set by triggers on every write; the templates' positions name their departments; placements backfilled, past punches left without |
| **D1b** | Built 9 December 2026: the department beside each position and in each shift's sheet in `/manage/scheduling` (and the console's business settings), "בלי מחלקה" or one of the business's live departments; the shift's row says it; shown only where the business has departments |
| **D1c** | The build screen's department filter, designed first |
| **D2a** | Built 9 December 2026 (`20261209000600_lists_receipt.sql`), the database alone: an order template switches "התקבל" on (off by default), each list takes the switch when sent, `public.receive_list` keeps what came beside what was given, counts what came short or over, logs it and tells nobody; opening the list again forgets it |
| **D2b** | Built 9 December 2026: the card "מה הגיע" on a finished order that asks (count, confirm, correct; who and when, and what differs), the switch "אישור מה שהגיע" in the editor of an order that asks how many, and the activity log's words |
| **D2c** | Designed 9 December 2026, as a mock on the demo (`/design/shell/departments`, the board, and `/design/shell/departments/[key]`): who is at work now, the orders between departments today with their states, the lists, the chat; a board of up to four columns on the desktop. Built once Orel has seen it: the route, its reads and the ways in |
| D3 | Department managers and their switches, in RLS. Waits for a business with a department manager, and comes after R13 |
| A5 | (analytics plan) the department filter on `/insights`; first gives the demo's and the measuring business's hours their shift's department (they are written before their past shifts, and the demo's swap keeps the asker's) |
| B1… | Branches, when a business with branches signs (section 8) |

**Scope of the first PR (D1):** section 3 only. No new screen beyond the setting and the filter.

## 7. Risks

1. **Wrong department on a punch** when shifts overlap departments. The rule is written in words
   on the punch history ("נרשם למטבח לפי המשמרת"), and a correction can change it.
2. **Leads widen RLS.** Every new branch of a policy is a way in; the security review and pgTAP
   for a lead of another department, a lead whose business gave the key to no one, a removed
   lead.
3. **Department history.** `department_members` has none; a lead removed keeps nothing. If
   analytics needs "who was in which department in March", that is a history table (later).
4. **Every kind of business.** Departments are already generic (a shop's stock, an office's
   teams); no wording here assumes a kitchen. Templates name them.

## 8. Branches (designed now, built on a trigger)

- **Shape:** each branch is its own business (its own staff, schedule, clock, lists, settings),
  joined in a `business_groups` table (`group_id`, name, owner members). Tenant isolation stays per
  business; nothing in a branch's RLS changes.
- **What changes:** `memberships_one_staff_idx` allows a second staff membership only inside one
  group (a manager who works in two branches, an owner of all), checked by a trigger; the business
  switcher shows the group's branches; group owners see a group view in analytics (one line per
  branch) and copy lists, menus and settings between branches from the console.
- **Trigger:** a real business with two places or more agrees to use the app. Until then nothing
  is built, and the one-staff rule stays as it is.

## 9. Defaults to put to Orel

1. Departments now, branches only when a business with branches signs (Orel chose this on
   8 December).
2. A punch is recorded to the department of the shift, else the person's only department, else
   "לא משויך". Alternative: the worker always picks a department at punch-in.
3. Past punches stay without a department. Alternative: guess them from each person's department.
4. "התקבל" on orders is optional per list, off by default. Alternative: always on.
5. A department manager is a person the owner marks as leading a department, with switches the
   business chooses; lists and analytics on by default. Built when a business has one, not before.
   Alternative: a fixed set for every business.
6. The department screen is reached from lists, the chat group and Home, not a tab. Alternative:
   a tab for members of one department.
7. Branches, when built, are separate businesses in a group. Alternative: branches inside one
   business (one staff list for all), which mixes the places' schedules and settings.

## 10. After the reviews (8 December 2026)

Business, security, database and design reviews read this plan against the code. What changed:

**D1: the department is not the position's (business).** Cook → kitchen fits a restaurant only. In
a cleaning or security company, or a clinic, the same position works in different departments, and
`shift_assignments.position_key` is nullable, so a business without positions would record no
department at all. The department sits on the shift pattern, or is chosen per assignment; the
position's department is only the default the build screen suggests.

**D1: the facts (database).**
- The new references to departments are composite and `deferrable initially deferred`, like every
  other department reference (`20261109000600_lists.sql:120-127`), so a demo reset can't fail with
  23503, with an index on `(department_id, business_id)`.
- The backfill can't read a position's department: none has one when the migration runs. It first
  writes each business's mapping from its template's keys. Retail's departments are `checkout`,
  `floor` and `stock`, with no "tills": cashier → `checkout`.
- There is no "window the clock uses to match a shift"; the closest is `private.entry_shift_end` in
  the reminders, and `time_entries` has many writers. So the department is set by BEFORE INSERT
  triggers on `shift_assignments` and `time_entries`, which cover every writer and keep punching
  working on a hosted project until Migrate.

**D3 waits (business).** The pilot is one department of 20–40 people, and `pilot-close-plan.md`
counts "מנהל מחלקה" among what matters only at a few hundred. D1 and D2 now; D3 when a business has
a department manager, after R13.

**D3, when built (security, database).**
- Today `set_department_members` checks only `can_edit_settings`, so "those who edit departments"
  would let a manager without `clock.edit` make themselves lead of every department and fix punches
  that feed pay. Only an owner or the team sets leads, never for oneself. A lead places only their
  department's members. Changing a punch's `department_id` needs the clock's edit key or leading
  both departments. The helper also checks an active staff membership and the area's view key.
- Policies read the set of `(business_id, department_id)` a person leads once, with
  `in (select …)`, never `private.leads_department(...)` per row (the F4 lesson,
  `20261130000100_hours_read_once.sql`).
- Leaving already clears `department_members` (`20261114000100_team_changes.sql:332`); a separate
  `department_leads` table would need the same delete.

**Design.** A business can have up to 30 departments. The desktop board shows up to four columns
side by side; past four it becomes a list of departments, each opening its own column.
