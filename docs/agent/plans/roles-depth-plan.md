# PLAN: roles and permissions, in depth

Written 6–8 December 2026, in a live session, from Orel's request of 6 December. Facts were read
at `362e878d`; `origin/main` is now `66f99cb9`, with no change to roles since. Second in the order
of `docs/agent/plans/new-features-overview.md` (Orel, 8 December: analytics first).

## 0. בקצרה

תפקידים והרשאות כבר עובדים: בעלים קובעים לכל תפקיד, גם לתפקידים שהעסק הוסיף, מה הוא
עורך ומה רק רואה בכל אזור, עם מתגים כמו "פרסום הסידור". מה שחסר לפי מה שביקשת:
1. **עמודים:** להסתיר מתפקיד כל לשונית, לא רק את הצוות ודף הניהול. מוסתר זה סגור גם במסד.
2. **פעולות:** עוד מתגים בכל אזור (למשל אישור החלפות, עריכת תבניות של רשימות, הזמנה לצוות),
   כשכל מתג חדש הוא שורה במודול והמסך מצייר אותו לבד.
3. **הגדרות לפי תפקיד:** הגדרה שאפשר לתת לה ערך אחר לכל תפקיד (למשל קוד לשעון רק לעובדים).
   מחכה לדוגמאות שלך לפני שבונים.
4. **לאדם אחד:** לתת לאדם מתג אחד מעבר לתפקיד שלו.
5. **תבניות עם תפקידים:** עסק חדש מקבל מהתבנית תפקידים מוכנים, כמו "אחראי/ת משמרת".
6. **"לראות כמו":** הבעלים רואים את האפליקציה כמו שתפקיד רואה אותה, לקריאה בלבד.
מנהל/ת מחלקה, הרשאה רק בתוך מחלקה, נמצא בתוכנית של המחלקות.

## 1. Goal

Orel's words: editing roles and permissions, permissions for certain pages, for everything, and
settings, certain settings per role, so that each role fits the business exactly.

## 2. What exists

Built R0–R12 (November 2026; the roles plan lived on issue #1 and in
`docs/agent/log/2026-11-01-to-19.md:254-487`):

- **Roles.** `member_role` owner, manager, worker, accountant. Named roles in `business_roles`
  (`20261115001500_named_roles.sql:87-131`), each built on manager or worker, at most 20, never
  holding pay by role.
- **The catalogue.** `permission_keys` with `area`, `requires`, `settable`, `default_roles`,
  `by_owner` (`20261115000700_roles_catalogue.sql`). Eighteen keys: schedule edit/publish, clock
  edit/payroll, lists manage/send/fix, chat moderate/announce/send documents, order taking edit,
  team view/edit, manage view/edit, people files, reservations, storefront.
- **The resolver.** `role_gives` (named role's row, then the base role's, then the default),
  `role_holds` (follows `requires`), `holds_perm` (owner everything, accountant two keys, staff
  personal `perms` or what the role gives). RLS uses `private.businesses_holding(key)`.
- **Overrides.** `role_permissions (business, role, named_role, perm, allowed)`; owners only, or
  the team; every change logged and told to the role's people in the app.
- **Personal grants.** `memberships.perms`, but `set_member_permission` accepts only `by_owner`
  keys: pay and files.
- **The screen.** `/manage/roles` (owners; read-only in a view session), with per role and area
  edit / view (and none for team and manage), the switches (`ACCESS_EXTRAS`), "חזרה להתחלה" with
  undo, add, rename, archive, restore. A console twin. "מי רואה שכר" at `/manage/access`.
- **Giving a role.** `/team/[person]`; nobody gives a role holding more than they hold.
- **Settings levels.** A manifest field's `.meta({ level })`: business, owner, team. `/manage`
  needs `manage.view`/`manage.edit` plus the module's edit key.

**The gaps this plan fills** (from the code):
1. Tabs and module screens are gated by module plus **rank** (`nav.minRole`, `canOpenModule`,
   `packages/domain/modules.ts:319-464`), not by permission, and a module area's lowest level is
   view (`ACCESS_FLOOR`, `role-access.ts:75`). A role can't lose the schedule, the clock, lists or
   chat.
2. The areas and switches are lists in code (`MODULE_AREAS`, `ACCESS_EXTRAS`, `VIEW_EXTRAS`), not
   read from the manifests, so a new module or switch means editing the roles screen.
3. Few switches per area: an editor of the schedule both approves swaps and builds; an editor of
   lists both edits templates and sends; team edit both invites and removes.
4. A setting has one value for the whole business.
5. Personal grants are pay and files only.
6. Templates bring no roles (deferred on 15 November; now part of "minimal work per business").
7. Only the console can look at the app as a role.

## 3. The design

### 3.1 Every area can go to "none" (R13)

- New keys per module area, `<area>.view`: `scheduling.view`, `clock.use`, `lists.view`,
  `chat.use`, `order_taking.view`. `default_roles {manager, worker}`, settable. Edit and the
  switches `require` them, so turning view off turns the rest off, as `requires` already does.
- The screen's levels become none / view / edit for every area. `ACCESS_FLOOR` goes.
- **Closed in the database, not only hidden.** Each module's read policies add
  `business_id in (select private.businesses_holding('<area>.view'))`, beside today's membership
  check. Notifications of a module go only to those who hold its view key
  (`private.notify_for_<module>`). A person with "none" for chat leaves the department groups'
  member lists the way someone removed from the department does.
- **Tabs by permission.** `nav.minRole` and `homeWidget.minRole` become `nav.perm` /
  `homeWidget.perm` (the view key); `moduleNav` and `canOpenModule` read `my_permissions`. The tab
  bar of a role with fewer modules simply has fewer tabs.
- **The clock.** "none" for the clock means the person doesn't punch. The screen says it in words
  under the switch ("בלי שעון לא נרשמות שעות לתפקיד הזה"). Hours already recorded stay.
- **The owner's own view.** Owners hold everything, as now.

### 3.2 Areas and switches come from the manifests (R13, the same PR)

A permission declaration already carries `area`, `requires`, `settable` (`modules.ts:128-146`).
The roles screen reads `declaredPermissions` instead of `MODULE_AREAS` / `ACCESS_EXTRAS`: an
area is drawn when its module is on; a key with `requires` its area's view or edit is a switch
under that level; `level: "view"` on a declaration replaces `VIEW_EXTRAS`. Words under
`modules.<key>.permissions.<perm>` in the messages. So a new switch, or a new module's area
(analytics' "נתונים", reservations later), is one declaration and its words. `tooling/role-checks.ts`
gains a check that every settable key has its words and an area.

### 3.3 More switches (R14)

New keys, each `settable`, defaulting to whoever holds the edit key today, so **nothing changes
until an owner switches one**:

| Area | Switch | Today it is part of |
|---|---|---|
| Schedule | `schedule.swaps`: approving swaps | `schedule.edit` |
| Schedule | `schedule.availability`: seeing everyone's availability | `schedule.edit` |
| Clock | `clock.confirm`: confirming punches without the code | `clock.edit` |
| Clock | `clock.stations`: the clock stations | `clock.edit` |
| Lists | `lists.templates`: editing the business's lists and times | `lists.manage` |
| Team | `team.invite`: inviting | `team.edit` |
| Manage | `manage.departments`: departments | `manage.edit` |

Each needs its RLS and server checks moved from the broad key to the narrow one, area by area,
with pgTAP per policy, as R5–R9 did. The list above goes to Orel first (section 7); only what he
keeps is built.

### 3.4 Settings per role (R15, after Orel's examples)

- A manifest field may say `.meta({ perRole: true })`. Only such fields can differ by role.
- Table `role_settings (business_id, module_key, role, named_role, values jsonb)`, RLS like
  `role_permissions` (owners and the team write; holders read their own role's row through a
  definer function).
- The resolver: a person's value is their named role's, else their base role's, else the
  business's. `@domain/settings-form` draws "לפי תפקיד" under such a field in `/manage`: the
  business's value, and an override per role with its undo.
- Candidates, for Orel to choose from: the clock's code (`requireCode`) for workers but not
  managers; the paid break; the weekly hours cap in the fill; the availability deadline; list
  reminders. None is built before he names which.

### 3.5 One person, one more switch (R16)

`set_member_permission` accepts any settable key, not only `by_owner` ones. A person holds what
their role gives plus their own grants, never less (no personal "take away", which would make
"why can't she see it" hard to answer). On `/team/[person]`, owners see "הרשאות נוספות" with
the switches the role doesn't give. The same checks as giving a role: nobody grants more than
they hold, pay stays owner-only.

### 3.6 Templates bring roles (R17)

A template's `definition` gains `roles`: named roles with their base and overrides. A new business
gets them; an existing business is never changed by a template. Restaurant: "אחראי/ת משמרת"
(worker plus sending lists and confirming punches), "טבח/ית" (worker without chat announcements…);
shop: "אחראי/ת קופה". The lists come to Orel before they are written.

### 3.7 "לראות כמו" for owners (R18)

From `/manage/roles`, each role has "לראות כמו {role}": a read-only view session (the
`view_sessions` machinery the console uses, `20261025000100_view_as.sql`), two hours, started by
an owner for their own business only, with the banner and "יציאה" the console's has. A security
review is part of that PR (a new way into a view session).

## 4. Data, RLS and reviews

- Every new key in `permission_keys` and in the manifests, kept equal by
  `modules/permissions.db.test.ts`.
- RLS changes area by area, each with pgTAP for an owner, a manager, a worker, a named role on
  each base, an accountant, a view session, another business, and `memberships_one_staff_idx` in
  every fixture.
- The helper counts per request are measured (`measure/`), since every module read gains a
  `businesses_holding` call; the F13 lesson (a stable function pulled up per row) applies:
  `MATERIALIZED` CTE or `offset 0` where needed.
- Security review on R13 (closing reads), R16 (personal grants) and R18 (owner view sessions).

## 5. Screens

`/manage/roles` stays the one place, at its three shapes:
- **Phone:** the roles as a list; a role opens its areas as cards, each with none / view / edit
  (Segmented) and its switches under it; "לראות כמו" at the bottom.
- **Tablet:** roles in a column beside the open role.
- **Desktop:** a table of areas × roles, as now, with the new levels and switches.
"הגדרות לפי תפקיד" lives in each module's settings in `/manage`, not on the roles screen, so a
setting is found where it is set. Personal switches on `/team/[person]`.

## 6. The PRs, and the first

| PR | What |
|---|---|
| **R13a** | Built (9 December 2026, PR #348, on Orel's acceptance of every default): each module area's view key but the clock's, defaults unchanged, closed in RLS and in every read that skips it; a personal key needs its area's view. Nothing offers none yet |
| **R13b-1** | Built (9 December 2026): the tabs, Today, every module screen, the menu, the mode and the layout's counts by the view keys (the manifest's `view`, `seesModule`); the session holds a key the database doesn't list yet. Nothing offers none yet |
| **R13b-2** | Built (9 December 2026): the people pickers (chat's contacts, the schedule's people and who owes availability, a list's recipients and pass targets) skip someone whose area is hidden, by `public.hidden_from` |
| **R13b-3** | Built (9 December 2026): the roles screen offers none for the four areas, last, so hiding is possible only once everything follows it; a source that doesn't list a view yet holds it |
| R13c | The roles screen read from the manifests (3.2) |
| **R17a** | Built (9 December 2026): a template's definition names `roles` (each on a base, with the keys it gives and takes), checked against the manifests (`templateRoleProblem`) and written into a new business by `public.apply_template`. No template names one yet |
| **R17b** | Built (9 December 2026), for Orel to see on the decisions page before it merges: the restaurant, the café and bar, and the shop each bring "אחראי/ת משמרת" (a worker who also runs and sends the lists and corrects the hours); general none (moved up by the business review: it is what cuts the team's setup time) |
| R14 | The extra switches Orel keeps |
| R15 | Settings per role, for the fields Orel names. Waits for an owner who asks |
| R16 | One more switch for one person. Waits for an owner who asks |
| R18 | "לראות כמו" for owners. Waits for an owner who asks, and needs its own design (section 9) |

**Scope of the first PR (R13):** 3.1 and 3.2 only, split in three (R13a database, R13b screens, R13c the roles screen from the manifests). Analytics' area (A1a) landed before it in the
present hard-coded lists, as a none/view area of its own (`VIEW_AREAS`), and moves with the rest.

## 7. Risks

1. **Hiding the clock** stops hours being recorded; the screen warns, and the schedule still
   shows the person.
2. **A read policy closed by mistake** would hide a worker's own shifts or messages. pgTAP per
   policy, and every key defaults on for everyone who has it today.
3. **Helper cost per row.** Measured at 300 before merging.
4. **Too many switches** make the screen hard for the least technical owner. R14 adds only what
   Orel keeps, and each switch has a sentence saying what it does.
5. **Settings per role** can confuse ("why is the break different for her?"). Only fields marked
   `perRole`, and the person's own screen says where their value comes from.

## 8. Defaults to put to Orel

1. Every tab can be hidden from a role except the clock, until the lawyer answers on recording
   hours. This reverses Orel's 15 November decision (view is the least for schedule, clock, lists
   and chat), so it is his call. Alternatives: keep his decision; or hide the clock too, with a
   warning.
2. Hidden means closed in the database too. Alternative: hidden on screen only (quicker, weaker).
3. The switches in 3.3, each on for whoever has the broader permission today. Alternative: none
   until a business asks.
4. A person can get more than their role, never less. Alternative: also take away from one person.
5. Settings per role only for fields marked in the module, after Orel names them. Alternative:
   every setting per role.
6. Templates bring two or three named roles each. Alternative: none.
7. "See as" stays in the console until an owner asks. Alternative: owners get it now, read-only,
   two hours, on a design of its own.
8. Only owners and the ConceptApp team change permissions (unchanged since 15 November).

## 9. After the reviews (8 December 2026)

Business, security and database reviews read this plan against the code. What changed:

**Orel's decisions (business).**
- R13 is not a gap in the code: on 15 November (issue #1, decision 2) Orel decided that only team
  and the management page go to none, and that view is the least for schedule, clock, lists and
  chat. R13 is put to him as a reversal (default 1), and the clock stays out of "none" until the
  lawyer answers on recording hours (ROADMAP stage 5).
- `schedule.swaps` splits his decision 6 (whoever edits the schedule approves swaps): R14's list
  says so when it goes to him.
- Order: R17 right after R13; R15, R16 and R18 wait for an owner who asks.

**R13 (database, security).**
- **Accountants keep pay.** `time_entries` has a pay branch for `clock.payroll`, and accountants
  hold only pay and files. The view key gates the staff branches only, never the pay or files
  branch. `hours_read_once.test.sql` and `payroll_access.test.sql` catch it.
- **Not only RLS.** A person at none still reaches an area where reads skip RLS: order taking's
  definer reads, the chat file route (secret key), chat sync, station punches, push, search,
  exports. R13 lists every definer function and secret-key path per area and adds the view-key
  check to each, with pgTAP per path.
- **Personal grants follow `requires`.** `holds_perm` takes `perm_key = any (m.perms)` without the
  `requires` check, so a personal `schedule.edit` would still write with the schedule at none. R13
  applies `requires` to personal grants too.
- **Notifications.** Only `notify_for_lists`, `_payroll` and `_team` exist; the schedule and the
  clock go through `private.notify_for`, chat and order taking write their own lines. Closing lines
  already written changes the notifications read policy, which `unread_counts.test.sql` pins word
  for word against `public.unread_counts()`: both change together.
- **Deploy order.** Tabs come from `my_permissions`. Until Migrate brings `scheduling.view` to a
  hosted project, every module tab would disappear. The migration ships first, and the app treats
  a key missing from the catalogue as held.
- **Pinned arrays.** pgTAP pins exact `my_permissions` arrays (`payroll_access`, `roles_catalogue`,
  `employee_files`); every new default key updates them in the same PR.

**R14.** `default_roles` can't say "whoever holds edit today": a worker raised to `schedule.edit`
would lose approving swaps. Each new switch backfills `role_permissions` rows from the edit key's
rows, as `lists.fix` did (`20261116000400_lists_fix_switch.sql`).

**R15.** The punch-code setting is `requirePunchCode`, and SQL enforces it
(`private.clock_setting`). A value per role needs a resolver in SQL, not only in TypeScript.

**R16.** Keep `check_permission_giver` (owners and the team only), which is stricter than "nobody
grants more than they hold". A role change keeps `perms` today, so a demoted manager would keep
personal switches: R16 clears non-pay grants on a change of role, or shows them and asks.

**R18 needs another design.** The console's view-as machinery is read-only only because the viewer
is not a member. For an owner: `view_sessions.staff_id` references `platform_staff` (23503);
`businesses_holding` and `my_permissions` add the session's keys to the owner's own, so the view
never narrows; every write keeps working; `is_viewing` checks only the session row. A design for
owners: in a session the role's keys replace the owner's, every writer refuses an actor with an
open session, `is_viewing` re-checks ownership, and a role only, never a person. Security review
before it is built.

**Design.** On the phone, a none/view/edit control on each of eight or more area cards makes a
column of pills. Each area is a row with its level in words, which opens the area with its control
and switches.
