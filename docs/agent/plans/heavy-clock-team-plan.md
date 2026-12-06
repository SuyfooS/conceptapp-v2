# PLAN: the heavy pages, step 2. Clock team

Written 5–6 December 2026 in a live session. It draws on three designs (island, one-dom and disclose), on a reading of the code at `362e878d`, and on a critic's read of a first draft against the code. The critic found six problems. All six were real, and all are fixed below (section 11).

This is item 2 of "The heavy pages" in `docs/agent/plans/f3-pay-pack-plan.md`, and item 1 of `docs/HANDOFF.md` section 6.

- Worktree: `C:/Users/Suyfoo/Desktop/Projects/ConceptAppV2/.claude/worktrees/heavy-clock-team`.
- Branch: `chat/heavy-clock-team`, from main `362e878d`.
- One PR.

Read CLAUDE.md, AGENTS.md and `docs/HANDOFF.md` section 6 first. Read `node_modules/next/dist/docs` before relying on how Next behaves. This is Next 16.4.6 with cacheComponents, and React 19 with the React Compiler on.

The worktree already has an uncommitted change that is not part of this work: ` M docs/agent/pages/measure-300.html` (one `<p>` about #319). Leave it alone and keep it out of every commit: stage files by name, never with `git add -A`.

Units: 1 MB = 1024² B and 1 KB = 1024 B, as in `measure/budgets.ts`. Every MB figure here is MiB.

## 1. Goal

At 300 people, `/clock/team` ("השעות של הצוות") opened by a shift lead is **3.4 MB**. "Broken" starts above 3.0 MB, and "fine" ends at 1.0 MB. The page has 13,038 elements and is ready after 6.1 s on the slowed phone. On a phone, the card of entries waiting for approval is about 72,000 px tall, so who is at work, who is away and everyone's hours all sit far below it.

This PR does three things:

1. **The waiting entries (the one visible change).** The card draws the 5 oldest waiting entries, and one press draws the rest. Approving works as it does today.
2. **Everyone's hours (nothing visible changes).** One client island draws them from one compact copy, F3's pattern (#316). The phone and tablet list and the desktop table both stay.
3. **The card's props are packed.** The waiting entries go to the browser as one compact copy, with each person named once.

Expected at 300:
- **About 1.6 MB opened (1.55–1.75)** and **about 7,100 elements**.
- That is well under "broken" but still over "fine". About 1.1 MB of the 1.6 is the frame plus the messages floor that every screen carries (F8, its own PR).
- The page's own part goes from 2.28 MB to about 0.50 MB.

## 2. The cause, measured

The source is run 47561935371, on step 1's code: the shift lead at 300 people, anchored at 2026-12-05 19:55Z. A reader rendered the page's own part with React's real flight serializer from Next 16.4.6. Its parts agree within 0.1%, and its markup matches the run's (1.57 of 1.6 MB).

**The page today**
- 3.4 MB opened: markup 1.6 MB, plus a flight of 1.6 MB decoded (more as escaped inside the document's scripts).
- 317 KB as sent (gzip).
- 13,038 elements.
- Ready after 6.1 s on the slowed phone.

**The page's own content: 2,391,662 B (2.28 MB)**
- Markup 1,569,891 B (1.50 MB).
- Flight 821,771 B as escaped (0.78 MB), 724,578 B decoded.
- The rest of the 3.4 MB, about 1.12 MB (1.07–1.17, since 3.4 is rounded), is the frame plus `he.json` in the flight (F8). That part is not this screen's.

**ConfirmCard, the entries waiting: 599 rows, 1,298,016 B (1.24 MB, 36% of the page)**
- It is given every row as props at `team-view.tsx:103-108`. Each row is `WaitingEntry` at `confirm-card.tsx:189-247`.
- Markup: 1,171,438 B (1.12 MB), which is 1,956 B and 10 elements a row, 5,996 elements in all.
  - 604,391 B of it (0.58 MB) is the two Buttons' repeated `buttonVariants` class strings.
  - The `<li>`'s class at `:214` adds about 94 KB.
- Props: 112,186 B decoded (126,578 B escaped), about 187 B a row. So the HTML is 10.4 times the props.
- Why 599:
  - The business has 620 entries waiting.
  - 20 of them are managers' own, which only an owner confirms, and one more is the lead's own (`canConfirm`).
  - The 599 belong to 264 people. 399 are dated November and 200 December.
  - They are ordered oldest first: `getEntriesToConfirm` orders by `clock_in`, then `id`.

**The people list and table: 1,052,758 B (1.00 MB, 30% of the page)**
- The `xl:hidden` ListGroup is at `team-view.tsx:217-239`, and the `hidden xl:block` table at `:240-298`.
- Together: markup 383,443 B, flight 589,713 B decoded (669,315 B escaped), and 6,009 elements.
- Each person is drawn twice in the markup, and twice more as server element trees in the flight: about 3.5 KB opened per person.
- A flight row weighs about 1.6 times its HTML. ListRow also writes `"$undefined"` twice per row, for `onNavigate` and `aria-current`.

**Everything else: about 40 KB.** That is 15 rows at work (23 KB), 4 away (6 KB), 0 overdue, and the month hero, StationsCard and header.

**What the lead feels today**
- A waiting row is about 120 px tall on a phone, because its buttons go under the words. From a tablet up it is about 68 px.
- So the card alone is about 72,000 px on a phone and about 40,000 px on a desktop.
- About 1,198 tab stops come before the rest of the page.
- Every approval's `refresh()` brings back the page's whole flight, and re-renders all 599 rows on the client.

## 3. The design

### 3.0 The choice

| | island | one-dom | disclose | **this plan** |
|---|---|---|---|---|
| Opened at 300 | about 2.7 MB | about 2.05 MB, over two PRs | about 1.6 MB | **about 1.6 MB** |
| Page's own part (the ~1.1 MB floor aside) | about 1.6 MB | about 1.0 MB | about 0.5 MB | **about 0.5 MB** |
| Elements | 13,038 | about 10,340 | about 7,100 | **about 7,100** |
| What the lead and the owner feel | Unchanged: the 72,000 px card stays | Meant to be unchanged: the same card | 5 rows, the rest one press away; the rest of the page about one screen down | Same as disclose, and the press shows it is busy at once |
| Risk and size | Small to medium | Large: every Button (165 files), a new table component, one DOM drawn as two shapes | Medium | Medium: about 950 lines with tests and measuring |
| CLAUDE.md | Fits | Breaks the letter of "render each shape"; needs Orel's OK | Fits; one visible change, as Orel's default | Fits |
| Accessibility | Unchanged | Safari 16.4–16.x loses table semantics below xl; link names lose the hours | Unchanged, plus one button with a focus rule | Same as disclose |
| Pattern for steps 3–5 | Yes (an island from a pack) | ListTable, contested | Yes (its part B is the island) | Yes |

**Taken from disclose: the whole shape.**
- The window of 5.
- People drawn from one copy.
- Two separate packs, so nothing depends on React deduplicating a shared object.
- The measuring's write pressing "show the rest" first.

**Taken from island**
- `rows` gets its identity from a module `WeakMap` keyed by the pack, not from `useMemo`. ConfirmCard's `approved` reset and `refusalNow` depend on that identity, and React may drop a memo.
- An e2e that counts one person's id in the flight.
- A measure-only first commit with the label, for a same-day "before".

**Not built from one-dom**
- Its Button-classes idea stays a separate packages/ui PR. After the window this screen draws about 12 Buttons, so that PR matters more to other screens than to this one.
- One DOM drawn as both the list and the table conflicts with CLAUDE.md's Layout rule and with Safari 16's table semantics.

**Why not island alone.** It leaves 2.7 MB and the 1.12 MB of the card's HTML untouched. With 600 entries waiting, the screen stays practically unusable: 72,000 px of scrolling.

### 3.1 New: `app/(app)/clock/team/team-pack.ts`

The file is pure and shared: no `"use client"` and no `server-only`.

Imports:
- types from `@domain/time-clock` (`ConfirmRow`) and from `./team-types` (`EntryToConfirm`, `TeamHoursData`);
- `import type { ListsEvery } from "../pay/pay-pack"`. It must be type-only, so nothing of pay reaches the bundle.

It follows F3's rule: positional where a field is on every row, and nothing worked out in the browser. Write its own small `placeOf` and `atPlace` helpers, which throw on an unknown value. Those in `pay-pack.ts` are not exported; leave that file alone.

**The waiting entries**

```ts
/** What waits on an entry, by its place here. */
export const CONFIRM_WHATS = ["in", "out", "both", "self"] as const satisfies readonly ConfirmRow["what"][];
const _everyWhat: ListsEvery<typeof CONFIRM_WHATS, ConfirmRow["what"]> = true;

/** Someone a waiting entry names: once, however many of theirs wait. */
export type PackedWaitingPerson = [userId: string, name: string | null];
/**
 * One entry: its uuid (the action's argument and data-confirm-target), whose
 * (a place in `people`), its business day `YYYY-MM-DD`, what waits (a place
 * in CONFIRM_WHATS) and the time as confirmRowOf said it.
 */
export type PackedWaiting = [entryId: string, person: number, date: string, what: number, time: string];
export type ToConfirmPack = { people: PackedWaitingPerson[]; entries: PackedWaiting[] };

export function packToConfirm(rows: readonly EntryToConfirm[]): ToConfirmPack;
/** Typed object literals. Throws on an unknown `what` or person index. */
export function unpackToConfirm(pack: ToConfirmPack): EntryToConfirm[];
/** unpackToConfirm, cached in a module WeakMap keyed by the pack. */
export function toConfirmOf(pack: ToConfirmPack): EntryToConfirm[];
```

- People are listed in first-appearance order, keyed by `userId`. The name comes from that person's first entry.
- The order of the entries is kept exactly.
- `toConfirmOf`'s doc comment says why it exists:
  - the list's identity is the pack's, which changes only when the page is read again (the confirm action's `refresh()`, `RefreshOnReturn`, or a navigation);
  - that is exactly what `rows` meant as a prop until now;
  - cloning or re-packing the pack on the client would quietly break approvals that stay gone and refusals tied to their list.
- On the server the WeakMap holds only per-request pack objects, which go with the request.

**The month's people**

```ts
/** One person of the month, in the list's order. */
export type PackedTeamPerson = [userId: string, name: string | null, former: 0 | 1, minutes: number, shifts: number, breakMinutes: number];
export type TeamPeoplePack = PackedTeamPerson[];
export function packTeamPeople(people: TeamHoursData["people"]): TeamPeoplePack;
export function unpackTeamPeople(pack: TeamPeoplePack): TeamHoursData["people"];
```

- Dates, `time` and ids stay strings, exactly as they are.
- There is no uuid check, because the twin's userIds are slugs (`"noa"`).
- A new required field of either type fails the typecheck in unpack's typed literals.
- A new optional field would be dropped silently until it is packed. The file's comment says so, as `pay-pack.ts`'s does.

### 3.2 New: `app/(app)/clock/team/team-people.tsx` (`"use client"`)

```ts
TeamPeople({ pack, month, teamPath }: { pack: TeamPeoplePack; month: string; teamPath: string })
```

- It runs `const people = useMemo(() => unpackTeamPeople(pack), [pack])`, as `PayPeople` does. Nothing here depends on identity.
- It draws **exactly** today's `team-view.tsx:217-298`, moved verbatim and wrapped in a fragment:
  - the `xl:hidden` ListGroup of ListRows;
  - the `hidden xl:block` wrapper with the `<table>`: its sr-only caption, the four `th scope="col"`, the row `th` with its Link, and the same `cn(td, …)` strings.
- The `th` and `td` constants (`team-view.tsx:24-25`) move here.
- Each row links to `${teamPath}/${userId}?month=${month}`.
- Words come from `useTranslations("app.clock.team")` under the (app) layout's `WordingProvider`, as ConfirmCard already gets them. The keys are `noName`, `former`, `shifts`, `breakMinutes`, `noBreak`, `title` and `columns.*`; all exist.
- `formatHours` comes from `@domain/time-clock-format`, as `hours-count.tsx` and `month-hero.tsx` import it.
- It is deterministic (no dates, no width, no time), so it is safe to hydrate.

### 3.3 Changed: `app/(app)/clock/team/team-view.tsx` (stays a server component)

- `<ConfirmCard pack={packToConfirm(data.toConfirm)} …>` replaces `rows={data.toConfirm}` (commit 4).
- Lines 216-299 become `<TeamPeople pack={packTeamPeople(data.people)} month={data.month} teamPath={paths.team} />` (commit 3).
  - It is drawn inside the same `data.people.length > 0` branch.
  - The empty-state Card, `overlap={data.people.length > 0}` on MonthHero and the payroll row stay on the server.
- Remove the imports and constants that are no longer used: `cn`, `formatHours`, `th` and `td`. Keep `Link`, which the header still uses.
- Overdue, at work, away, MonthHero, the header and StationsCard stay server-drawn and unchanged (about 40 KB).

### 3.4 Changed: `app/(app)/clock/team/confirm-card.tsx`

**Commit 4: it reads its pack (nothing visible changes)**
- The prop becomes `pack: ToConfirmPack`, and the body's first line is `const rows = toConfirmOf(pack);`.
- Everything below that line stays byte for byte the same: `approved` and its reset on `[rows]`, `waiting`, `ids`, `after`, the refusal ref and effect, `refusalNow(failure, rows)`, the StatusToast and WaitingEntry.

**Commit 5: the window (visible)**

```tsx
/** Drawn at first, oldest first; the rest one press away. */
const FIRST_SHOWN = 5;

// In ConfirmCard, after `waiting`:
const [all, setAll] = useState(false);
const [showing, show] = useTransition();
// The first entry behind the press, or none when every one is drawn. A
// single entry left over is drawn, never put behind a press that takes its
// place. (`?.` because noUncheckedIndexedAccess is on: tsconfig.json:28.)
const firstHidden =
  !all && waiting.length > FIRST_SHOWN + 1
    ? waiting[FIRST_SHOWN]?.entryId
    : undefined;
const shown =
  firstHidden === undefined ? waiting : waiting.slice(0, FIRST_SHOWN);
```

- The `<ul>` maps `shown` with today's WaitingEntry, unchanged.
- `ids` for `afterApproval` still come from **all** of `waiting`.
  - Approving drawn row i slides the next oldest into the window in the same commit.
  - `nextInLine` puts the next one down first, and `useFocusWhenGone` moves the focus a microtask after that commit.
  - So the focus lands on the slid-in entry's words, as it does today.
  - Update the comment at `:94`. "As drawn now" becomes "Every entry waiting, drawn or behind the press".
- Under the `<ul>`, render ShowRest only when `firstHidden !== undefined`:

```tsx
{firstHidden !== undefined ? (
  <ShowRest
    count={waiting.length - FIRST_SHOWN}
    firstHidden={firstHidden}
    showing={showing}
    onShow={() => show(() => setAll(true))}
  />
) : null}
```

ShowRest is a component of its own in the same file. It has to be, because `useFocusWhenGone`'s effect runs once per ref object, when the component mounts: a button that appeared later inside ConfirmCard, after a refresh brought more entries, would never be watched. Import `entryTarget` from `./next-approval` next to `CONFIRM_TITLE`.

```tsx
/**
 * The press under the first entries that draws the rest, with how many.
 * Gone with the focus in it (a keyboard's or a screen reader's press), the
 * focus goes on to the first entry it drew, where it was.
 */
function ShowRest({
  count,
  firstHidden,
  showing,
  onShow,
}: {
  count: number;
  firstHidden: string;
  showing: boolean;
  onShow: () => void;
}) {
  const t = useTranslations("app.clock.team");
  const button = useRef<HTMLButtonElement>(null);
  useFocusWhenGone(button, () => [entryTarget(firstHidden), CONFIRM_TITLE]);
  return (
    <div className="relative px-4 pt-2 pb-3 before:absolute before:start-4 before:end-0 before:top-0 before:h-px before:bg-line">
      <Button
        ref={button}
        variant="ghost"
        className="w-full"
        data-confirm-more=""
        loading={showing}
        onClick={onShow}
      >
        {t("confirm.showRest", { count })}
      </Button>
    </div>
  );
}
```

**The press**
- The rest are drawn inside a transition.
  - The button shows it is busy within a frame, through Button's `loading`, which also sets `disabled` and `aria-busy`.
  - Then the rows are drawn.
- No request is made, because every entry is already in the pack.
- A busy button that loses the focus to the body still counts as having had it (`watchFocusIn` ignores a move to the body). So when it goes, the focus moves on to the first entry it drew.

**State**
- `all` starts false on the server and the client alike, so there is no hydration mismatch.
- `all` stays true while the card is kept. That includes across approvals and `RefreshOnReturn`.
- It also includes going away and coming back. With cacheComponents, Next does not unmount a screen the person leaves: it hides up to 3 of them in React's `<Activity>` and keeps their state (`node_modules/next/dist/docs/01-app/02-guides/preserving-ui-state.md`). The repo already relies on this (`app/(app)/team/page.tsx:78`).
  - So a lead who pressed "show the rest", opened someone's month through "תיקון" and came back by Back or a link finds every entry still drawn, at the same scroll position.
  - That is deliberate: they keep their place. No reset is added.
  - A fresh load, or a screen evicted after 3 others, starts again at 5.

**What does not change**
- No `aria-expanded`, because nothing collapses again.
- `viewOnly` still disables only "אישור". Showing the rest is reading.
- The card's title still counts all waiting entries.
- Today's row on Home keeps counting everything waiting.

The doc comment gains one sentence on the window and where the focus goes from its button.

### 3.5 Messages

`app.clock.team.confirm.showRest`:
- he: `"{count, plural, one {הצגת עוד רישום אחד} other {הצגת עוד # רישומים}}"`
- en: `"{count, plural, one {Show one more entry} other {Show # more entries}}"`

The `one` form never shows: the +1 rule means the count is at least 2. ICU still needs the form. Hebrew's `two` falls back to `other` ("הצגת עוד 2 רישומים"). This is the only new key.

### 3.6 The twin

- `app/design/shell/clock/team/data.ts` gets `demoManyToConfirm`:
  - 8 entries over YOAV, NOA and SHIRAN, on different days, oldest first;
  - every `what`, one lone time and one `16:00–23:42`;
  - entry ids `68000000-0000-4000-a000-000000000501` to `…508`. The `…0002xx` range is already used by `app/design/shell/clock/data.ts`.
  - The file is already listed in `tooling/hebrew-literals.ts`.
- `page.tsx`:
  - `searchParams` gains `waiting?: string`;
  - `?waiting=many` passes `{ ...demoTeamHours, toConfirm: demoManyToConfirm }`;
  - the comment says what the state shows.

### 3.7 Data flow

1. `page.tsx` calls `team-hours.ts`. Neither changes: the same reads, `teamAccess`, `editsClock` and `canConfirm`.
2. That gives `TeamHoursData`, which goes to `TeamHoursView`, a server component.
3. The view packs it with `packToConfirm` and `packTeamPeople` and passes the packs to two client islands:
   - ConfirmCard, at the top;
   - TeamPeople, in the right column under MonthHero.

Approving is unchanged: `actions.confirm` is `confirmEntryAction` (`z.uuid`, `clockEditor`, `confirm_time_entry`, `refresh()`).

The browser gets exactly the facts it gets today, with no new field. They arrive as numbers and strings instead of element trees.

### 3.8 Per device

- **Phone (<768):**
  - the header;
  - the waiting card with 5 rows (each row's buttons under its words) and the full-width "הצגת עוד 594 רישומים";
  - then at work, away today, and the month hero with the people list rising over it.
  - That is about one screen down, where it was about 72,000 px down.
- **Tablet (768–1279):** the same card, with each row's buttons at its end. Then the two columns, with the same list as the phone.
- **Desktop (≥1280):** the same card, then the people table with its caption, four columns and a row header per person, as today.

Data and wording are identical across shapes, because they come from one copy. The two people shapes stay two DOMs switched by CSS, as CLAUDE.md asks.

## 4. What changes on screen

**One change, for Orel to decide.** It shows only when more than 6 entries wait. The pilot businesses, with a handful waiting, see nothing different.

- The card that says "599 רישומים מחכים לאישור" now shows the 5 oldest entries. Under them is one text button: "הצגת עוד 594 רישומים".
- Pressing it shows all the others at once, with no loading from the server. The button shows it is busy until they are drawn, then goes away.
- They stay shown while the screen is kept for going back, for example after opening someone's month and coming back. A fresh visit starts again at 5.
- Approving is the same:
  - the approved row leaves and the next oldest slides in, so 5 stay shown;
  - the title and the button count down;
  - the toast names whose hours were approved.
- Everything else on the page is about one screen down instead of tens of thousands of pixels.

**What stays the same:** every row's look; the people list and table; the words, order and links; at work, away and the month hero.

**Screen readers and the keyboard**
- The card's heading still says how many wait. The list says 5 items.
- The button's name says what it does and how many.
- Pressing it with the keyboard or a screen reader puts the focus on the first newly shown entry's words, where the button was. Nothing extra is announced.
- After an approval, the focus goes to the next entry's words (never its "אישור"), and the toast speaks once it lands, as today.
- A refusal gives the focus back to its "אישור", and then the alert says why, as today.
- Tab stops from the card to the rest of the page fall from about 1,198 to 11.
- Touch targets stay at least 44 px. No motion is added beyond Button's existing spinner.

**One more consequence for Orel's default:** find-in-page sees only the drawn entries until "show the rest" is pressed.

## 5. Scope

**In this PR**
- `app/(app)/clock/team/`:
  - new: `team-pack.ts`, `team-pack.test.ts`, `team-people.tsx`, `team-people.test.ts`;
  - changed: `team-view.tsx`, `confirm-card.tsx`, `confirm-card.test.ts`, `next-approval.test.ts` (one case).
  - Tests are `.test.ts` and use `createElement`, not JSX: `vitest.config.mts` includes only `app/**/*.test.ts`. Follow `confirm-card.test.ts`.
- `messages/he.json` and `messages/en.json`: one key.
- `app/design/shell/clock/team/data.ts` and `page.tsx`: `?waiting=many`.
- `e2e/design.spec.ts` and `e2e/clock-team.spec.ts`.
- `measure/` (sections 7 and 8):
  - commit 1: `writes.measure.ts` (the confirm write's press and `answerBytes`) and `writes.test.ts`;
  - commit 6: `screens.ts`, `words.ts`, `compare.ts` and `screens.test.ts`.
- `.github/workflows/measure.yml`, commit 6: for the screens part, the budget goes from 49 to 50, the timeout from 63 to 64, and the comment above the matrix says why.
- Docs, in the last commit:
  - `docs/measure.md`: the new section, the screen table, and the screens job's budget and timeout (the lines that say 49 and 63, about :123, :473 and :594);
  - the heavy-pages list in `docs/agent/plans/f3-pay-pack-plan.md`;
  - the `docs/HANDOFF.md` section 6 table and its item 1;
  - one sentence in `docs/ROADMAP.md` item 82;
  - `docs/agent/LOG.md`;
  - this plan file (it goes in commit 1);
  - the decisions page.

**Do not touch**
- These files: `team-hours.ts`, `team-types.ts`, the real `page.tsx`, `actions.ts`, `next-approval.ts`, `stations-card.tsx`, `absences-section.tsx`, `person-view.tsx` and `[person]/`, `month-hero.tsx`, and the twin's `actions.ts`.
- The overdue, at-work and away rows: they stay server-drawn (about 40 KB).
- `packages/ui`: no new or changed component, so no gallery change. Button's classes are a later PR.
- `pay-pack.ts`: only a type import from it.
- The `clock.team` screen definition in `measure/screens.ts`. Its ready selector `[data-confirm-target]` and its press `li:has([data-confirm-target]) a[href^="/clock/team/…"]` still match the 5 drawn rows.
- `measure/baseline.json`.
- CLAUDE.md.
- F8 (messages per route).
- An "approve all" button, or grouping by person.
- The uncommitted `docs/agent/pages/measure-300.html`.

## 6. Tests and proof

### Unit: `team-pack.test.ts`

**The waiting entries**
- `packToConfirm` and `unpackToConfirm` round-trip on three sets:
  - `demoTeamHours.toConfirm`;
  - `demoManyToConfirm`;
  - an edge fixture with: a null name; each `what`; `"09:14"` alone and `"16:00–23:42"`; slug and uuid userIds; one person's entries apart in the list (A, B, A); names with `"`, `\`, a leading `$`, `<`, `&` and `׳`; and an empty list.
- Order is kept.
- The result is identical after `JSON.parse(JSON.stringify(pack))`.
- Each userId appears exactly once in the pack's JSON.
- An unknown `what` index or person index throws.
- `toConfirmOf(pack)` returns the same array (`toBe`) for the same pack, and a different one for an equal but separate pack. That is what clears `approved` and retires a refusal.
- Size guard: a generated 300 (599 entries over 264 people, uuids, names shaped like the seed's `תמר ב׳ 006`) stays at or under 110 B per entry as JSON. The model gives about 104.

**The month's people**
- `packTeamPeople` and `unpackTeamPeople` round-trip on the twin's people, plus someone who left, a null name, zero minutes and zero breaks.
- Size guard: at or under 85 B per person. The model gives about 77.

### Component tests

These use renderToString under NextIntlClientProvider (he), with `next/link` mocked as in `confirm-card.test.ts`.

**`team-people.test.ts`**, for the twin's month and for a fixture:
- two `/clock/team/<id>?month=` links per person (list and table);
- one `tbody tr` per person, and the caption;
- the name or `noName`, `former` or the `shifts` plural, `formatHours`, and `breakMinutes` or `noBreak`;
- `xl:hidden` on the list, and `hidden xl:block` on the table's wrapper.

Once, before commit 3 replaces the JSX: render `TeamHoursView` on the twin's data from main and from the branch. The people list and table HTML must be byte-identical. Report it in the PR; do not keep it as a snapshot.

**`confirm-card.test.ts`**
- Its three existing tests, on `pack`.
- 8 waiting draws exactly the 5 oldest `data-confirm-target` in order, one `[data-confirm-more]` reading showRest with count 3, and a title that counts 8.
- 7 waiting draws 5, and the button with count 2.
- 6 waiting draws all 6 and no button. 5 waiting draws 5 and no button. 0 draws nothing.
- The button has no `aria-expanded`.
- approveLabel and fixLabel are unchanged.
- An entry from last month links to that month.

**`next-approval.test.ts`:** `afterApproval` lists the next one down first, even when it is not drawn yet.

### E2E

`pnpm e2e` runs at 390, 820 and 1440 against `pnpm build` and local Supabase. CI runs it.

The page's flight in e2e is read from the navigation's HTML: `(await page.goto(url)).text()`. Then JSON-parse each `self.__next_f.push([1,"…"])` script and join the strings. Write that small helper in e2e itself: nothing may import `measure/`. Reading `self.__next_f` in the page is not enough, because Next stops keeping pushes once it hydrates.

**`e2e/design.spec.ts`**
- Add `/design/shell/clock/team?waiting=many` to the checked pages at `:155`: axe, overflow, touch targets and a clean console.
- A new test on that twin:
  - The title counts 8, 5 "אישור" are visible, and "הצגת עוד 3 רישומים" is shown.
  - Approving the 5th slides the 6th in. The 6th's words have the focus, the toast names whose hours, and the button says 2.
  - Tab reaches the button, and Enter draws the rest. The focus is then on the first newly drawn entry's words, and the button is gone.
  - No document, RSC or action request to `/design/shell/clock/team` follows that press.
  - On a fresh load, approving down to 6 removes the button, with all 6 drawn.
- On `/design/shell/clock/team`, the flight contains neither `shadow-float xl:hidden` nor `border-line border-t px-4 py-3` (commit 3).

**`e2e/clock-team.spec.ts`, on the real stack (commit 3)**
- Pick one of the seed's staff whom the tests leave alone: not the viewer, and not at work, away, overdue or waiting. Their uuid appears exactly once in the flight.
- At 390 and 820 the visible list row opens `/clock/team/<id>?month=<month>`, and at 1440 the table's link does.
- `expectCleanPage` passes on `/clock/team` at each width.

**Existing tests that must stay green**
- `design.spec.ts:4364`: two approvals in a row, with the focus on the next entry. This also proves the rows keep their identity.
- `design.spec.ts:4428`: the refused approval.
- `clock-code.spec.ts:583` (approve, and the owner's own hours) and `:666` (the refusal after a cancel). Each has one entry waiting, so there is no window.
- `clock-cancel.spec.ts`, `absences.spec.ts`, `clock-station.spec.ts` and `clock-team.spec.ts`.

### Checks before every push

1. `pnpm lint:fix`.
2. `pnpm check`: Biome, typecheck, vitest, and the Hebrew-literal, boundary and he/en parity checks.
3. `pnpm build`.

Use the portable Node 22 at the front of PATH (local Node is 20.11). Run `pnpm check` unpiped, and push in a separate step.

### Proof that nothing else looks different

The session does this, not the build agent.

- Build `origin/main` and the branch, and run `next start` on 3100 with headless shell 1248.
- **Computed styles.** Run step 1's comparison of every `/design` twin at 390, 820 and 1440, including `/design/shell/clock/team` and `?away=1`. It reads about 75 properties of every element and of its `::before` and `::after`.
  - Expected: no difference on any page present in both builds.
  - The twin has 2 waiting, so the window doesn't show there.
  - `?waiting=many` is new, so it is only screenshotted.
- **The HTML of `<main>`,** with the flight scripts stripped:
  - on `/design/shell/clock/team` and `?away=1`: byte-identical;
  - on the local stack's `/clock/team` as the lead at 300 (`pnpm measure:seed`, then `pnpm measure:clean` afterwards): identical except for the card's rows after the 5th and the new button.
- Screenshots of `?waiting=many` at the three widths go to the PR and the decisions page.

## 7. The measuring

### Before and after

- **Before:** commit 1 alone, with the `measure` label, on the same day as the after. This screen follows the month, and its waiting entries follow the last 14 days.
- **After:** the last code commit (6), labelled again (section 8 says when).
- **Gate:** if the after run shows clock.team at 300 above 1.9 MB opened, or above 7,500 elements, stop and re-read before writing the docs.

| clock.team, shift lead, 300 | Before (expected) | After (expected) |
|---|---|---|
| documentDecoded (opened) | about 3.4 MB | **about 1.6 MB** (1.55–1.75) |
| flightDecoded | about 1.6 MB | about 1.0 MB: messages 0.45, the frame about 0.45, the page 0.10 |
| markupDecoded | about 1.6 MB | about 0.5 MB (the page's part 0.39) |
| documentSent (gzip) | about 317 KB | about 275–300 KB. The repeated rows compressed well, so the gain is in what the phone opens |
| dataBrotli | read it | lower; read it |
| domNodes | about 13,038 | **about 7,100**. Still "slow" (over 6,000), because the list and the table each draw 300 people |
| hiddenNodes | read it | unchanged |
| jsSent | read it | +3–6 KB |
| Ready on the slowed phone | about 6.1 s | lower, but not promised: the server's part is untouched |
| The "month" press | read it | about the same |

**The arithmetic behind the after**
- Part A, the card's markup: 1,171,438 B becomes about 11,100 B (5 rows × 1,956 B, about 700 B of card and about 700 B for the button). That saves 1,160,300 B.
- The card's props become a pack of about 67,100 B escaped (62,442 decoded). That saves 59,500 B.
- Part B, the people's trees: 669,315 B escaped become a pack of about 24,700 B. That saves 644,600 B.
- In all, −1,864,400 B, which is −1.78 MB: Part A −1.16 MB and Part B −0.61 MB.
- The page's own part: 2,391,662 − 1,864,400 = 527,262 B (0.50 MB). Opened: about 1.12 + 0.50 = 1.62 MB.
- Part A alone would give about 2.24 MB. Part B alone would give about 2.79 MB.

**At 30:** 1.3 MB becomes about 1.1–1.15 MB. About 54 rows go behind the press (−0.10 MB), and the people's trees go (−0.06 MB).

### New numbers (no new kind of metric)

**1. The confirm write (`measure/writes.measure.ts:714-`), commit 1**

Before collecting this month's ids, it presses the visible `[data-confirm-more]` until the button is gone. Without that press it would find only November's entries and falsely report `noneWaiting`.

`open()` waits only for the first visible `[data-confirm-target]`, not for hydration. A press that lands before React listens is lost, so the press retries until it takes:

```ts
await open(page, "/clock/team", "[data-confirm-target]");
// Every entry drawn first: the card shows the 5 oldest, and this month's
// are among the rest. Pressed again until it took, as the first press may
// come before the page's script listens.
const more = page.locator("[data-confirm-more]").filter({ visible: true });
await expect(async () => {
  if ((await more.count()) > 0) await more.first().click({ timeout: 2_000 });
  await expect(more).toHaveCount(0, { timeout: 5_000 });
}).toPass({ timeout: 60_000 });
```

- Before the button exists (commit 1), the count is 0 and this passes at once, so the "before" is unchanged.
- It sets `answerBytes`, which is already in `WriteMeasure` and already reported. The value is the median (`median` from `./collect`) of each approval's action answer, decoded: the page that `refresh()` sends back.
  - Read it with `later(page.waitForResponse(…))` set before each click, on the POST that carries `next-action`: `(await response.body()).byteLength`.
- Expected: 20 confirmed, as before.
- Expected answer: about 0.59 MB smaller decoded after the fix (616,000 B: the people's trees and part of the props). The card's HTML is not in it.
- Its per-approval time stays comparable, because all 599 are drawn before it presses.
- The press adds about a second on the desktop. The write's 60 s estimate in `measure/writes.ts` stays.
- `measure/writes.test.ts` pins three things: the press with its `toPass` before the ids are collected, `answerBytes`, and the existing regex around `write: "confirm"` at `:499`, which must still match.

**2. `clock.team.rest`, commit 6**

A new screen entry in `measure/screens.ts`, right after clock.team:
- viewer `lead`, weight `screen`, widths `["phone"]` only, path `/clock/team`;
- ready `{ selector: "[data-confirm-more]" }`, which waits for React to have mounted it, so the press comes after hydration;
- `actions: 0`, `opens: "nothing"`;
- interaction `rest`: press `[data-confirm-more]`; shown `{ selector: "[data-confirm-target]", more: true }`. The last entry is mounted only once all of them are drawn.

Add it to:
- `measure/words.ts`:
  - the screen, he "השעות של הצוות, כל מה שמחכה, אצל אחראי משמרת", en "the team's hours, every entry waiting, a shift lead's";
  - the interaction `rest`, he "הצגת כל הרישומים שמחכים לאישור", en "showing every entry waiting for approval";
- `measure/compare.ts`: `DATED` (`:69`) and `QUANTITY` (`:300`, `entries_waiting_none`);
- the key list in `measure/screens.test.ts` (`:135-`), and any count of screens there;
- the screen table in `docs/measure.md` (about `:239`).

It measures where the cost of the 594 rows now lands, on the slowed phone. Read it. If it is past about 1 s, it feeds Orel's default 2 (show 20 at a time).

**The run's time.** `runEstimate(SCREENS, 3)` at `362e878d` is 2,928,000 ms. That is setup 240,000, phone 874,000, tablet 340,000, desktop 669,000 and writes 805,000. The screens job's budget is 49 minutes (2,940,000 ms).
- The new screen adds 24,000 ms (a throttled load of 20,000 and its press of 4,000), which makes 2,952,000.
- `measure/screens.test.ts:695-738` holds the estimate inside the budget, and budget + 11 + 3 inside the timeout (63 = 63 today), and every timeout at or under 70.
- So commit 6 also changes `.github/workflows/measure.yml`, the screens part of the matrix: `budget: "50"` and `timeout: 64` (50 + 11 + 3 = 64, under 70).
  - The comment above it says that step 2 of the heavy pages adds one phone screen of about 24 s, so 50, 11 and 3 are the 64.
  - `docs/measure.md` says the same where it gives 49 and 63.
- Deadlines are shares of the budget (`deadlineFor`), so the writes keep their time.
- The "before" run still uses commit 1's 49.

The numbers go in the PR description and in a new `docs/measure.md` section, "הדפים הכבדים, שלב 2: השעות של הצוות", with both run ids and the day of the month.

## 8. Commits, in order

**1. Measuring only.**
- Changes: the confirm write's press and `answerBytes`, the pins in `writes.test.ts`, and this plan file.
- No app change and no size change: before the button exists, the press finds nothing and does nothing.
- Push it alone, and open the PR as a draft.
- Add the `measure` label: this is the same-day "before". Note the run's id.

**2. `team-pack.ts` and `team-pack.test.ts`.** Nothing uses them yet.

**3. People drawn from one copy (nothing visible).** `team-people.tsx` and its test, `team-view.tsx`, and the e2e flight checks in `clock-team.spec.ts` and the class-string check in `design.spec.ts`.

**4. ConfirmCard reads its pack (nothing visible).** `confirm-card.tsx` (the prop and `toConfirmOf`), `team-view.tsx` and `confirm-card.test.ts`.

**5. The window.**
- `confirm-card.tsx`: `FIRST_SHOWN`, `firstHidden`, `ShowRest`, the transition, and the doc comment.
- The message key in he and en.
- The twin's `?waiting=many`.
- `confirm-card.test.ts`, `next-approval.test.ts`, and the `design.spec.ts` test and page.
- This is the only visible commit, and it can be reverted alone.

**6. Measuring the press.**
- `clock.team.rest` with its words, its compare entries and the screen-test list.
- `measure.yml`'s budget 50 and timeout 64, with the comment.
- Commits 2–6 can be pushed while the "before" runs. A push never starts the measuring, and that run measures the commit its label event named (`MEASURE_COMMIT`).
- Label again only after **all four jobs** of commit 1's run have finished: screens and clock, at 30 and at 300 (up to 63 and 44 minutes).
  - The workflow's concurrency group is `measure-<ref>-true` with `cancel-in-progress`, so labelling earlier cancels the "before".
  - Wait with `tooling/agent/ci/wait-jobs.sh` or `wait-many.sh`, started in the background.
  - First note the before run's clock.team numbers at 30 and 300 and its confirm write.
- Then remove the `measure` label and add it again: this is the "after".

**7. Docs, after reading the run.**
- `docs/measure.md` (with the budget lines);
- the f3 plan's heavy-pages list (item 2 built);
- the HANDOFF section 6 table and item 1;
- ROADMAP item 82;
- `docs/agent/LOG.md`;
- the decisions page, with the defaults below and the screenshots.

Every commit passes `pnpm check`. Commits 3, 5 and 6 also pass `pnpm build`. Each message ends with the attribution line.

## 9. Risks

1. **The visible change is Orel's call.** A lead could miss that more entries wait.
   - The count is in the card's title, in the button and on Today.
   - If he prefers, it is one constant (10), or reverting commit 5 removes the window.
2. **The identity of `rows`.** Approvals that stay gone, and a refusal tied to its list, both depend on `rows` keeping its identity until the page is read again.
   - The WeakMap makes this independent of `useMemo` and the compiler.
   - `team-pack.test.ts` pins `toBe`, and the twin's two-approvals e2e proves it in the browser.
   - A later change that clones or re-packs on the client would break it silently. The comment says so.
3. **Focus at the window's edge.**
   - It relies on `ids` being every waiting entry, and on `useFocusWhenGone` running after the commit that draws the slid-in row.
   - ShowRest must be its own component, or its focus watch never attaches to a button that appears later.
   - The e2e at three widths covers both.
4. **The press draws 594 rows at once** (about 6,000 elements) on the phone.
   - The transition shows the busy button at once, but the commit itself blocks.
   - `clock.team.rest` measures it.
   - Today the same work is paid on every load, by everyone.
5. **The confirm write.**
   - Without commit 1's press it falsely reports `noneWaiting`.
   - Without the retry, a press before hydration would be lost and the write would time out.
   - The after run must show 20 confirmed.
6. **The run's time.** The new screen needs the budget raised to 50 and the timeout to 64. If the after run leaves screens or writes out for time, read which, and say so in the PR. The fallback is to drop `clock.team.rest` and put `measure.yml` back.
7. **Words in the people island** come from the client `WordingProvider`, not from `translator(wording)`. They are the same words ConfirmCard already shows. Check once on the local stack with a business that renamed "משמרת".
8. **Hydration.** Both islands are deterministic: ICU plurals, `formatHours`, no dates or widths. `expectCleanPage` and the console checks would catch a mismatch.
9. **Kept state (Activity).**
   - "The rest" stays shown when the lead comes back to a kept screen. That is intended, and said on the decisions page.
   - Activity re-runs effects when a screen is shown again, including the existing `setApproved([])` on `[rows]`. That is today's behaviour, unchanged here.
10. **Client work.**
    - The phone still hydrates the hidden table, now by running the island instead of decoding 300 row trees. The work is about the same.
    - Approvals without the press re-render 5 rows, not 599.
11. **The bytes are estimates,** plus or minus about 0.1 MB, built on the reader's measured parts.
    - "As sent" hardly moves.
    - Elements stay above 6,000. Going under means drawing one people shape, or paging people. That breaks "render each shape", so it is Orel's call.
12. **Month drift.** The before and the after must be on the same day. `docs/measure.md` notes the day, as its rule asks.
13. **Tailwind scans `.md` files.** Every class name in this plan already exists in the code, so the plan adds no CSS to commit 1.
14. **The uncommitted `measure-300.html`** must stay out of every commit.

## 10. Defaults to put to Orel (decisions page, in plain words)

1. **The waiting card shows the 5 oldest entries, and the rest are one press away.**
   - It applies only when more than 6 wait.
   - Once shown, the rest stay shown while the screen is kept for going back.
   - The alternatives are 10 first, or all of them as today: a page about 72,000 px long on a phone with 600 waiting.
2. **The press shows all the rest at once.** The alternative is 20 more on each press, if the measured press is slow on the phone.
3. **No "approve all" and no grouping by person in this PR.** Approving several entries in one tap can't be taken back here. That needs its own decision, and a batch action through the same checks.
4. **Everyone's hours are drawn from one compact copy, and nothing on screen changes.** The phone and tablet list and the desktop table both stay.
5. **The measuring takes one more phone screen**, the press that shows the rest. Its job's time goes from 49 to 50 minutes.
6. **Next steps, in order:**
   - availability, team and the console with this pattern (steps 3–5);
   - the messages floor (F8, about −0.45 MB on every screen);
   - Button's classes written once. After this PR it saves little on this screen and helps screens with many buttons, so measure it first.

## 11. What the critic's read changed

All six problems were checked in the code and found real.

1. **The new screen would push the run past its 49-minute budget.** `runEstimate` is 2,928,000 ms against 2,940,000, and the screen adds 24,000. Fix: budget 50 and timeout 64 in commit 6 (sections 5, 7 and 8).
2. **The confirm write's press came before hydration.** Fix: it retries until it takes (section 7).
3. **"Leaving and coming back starts again at 5" was wrong under cacheComponents.** Fixed in sections 3.4, 4 and 10. Keeping the state was chosen, so the lead keeps their place.
4. **`waiting[FIRST_SHOWN].entryId` fails `noUncheckedIndexedAccess`.** Fix: `firstHidden` is derived once (section 3.4).
5. **Some part sizes were in decimal MB.** All are now MiB: the card 1.24 MB (36%), the people 1.00 MB (30%), and the page's part of the after markup 0.39 MB.
6. **Labelling again too early cancels the "before".** Fix: wait for all four jobs first (section 8).

Also corrected while checking:
- the twin's new entry ids, since the `…0002xx` range is taken;
- the `clock-code.spec.ts` line numbers (583 and 666);
- unit tests must be `.test.ts` with `createElement`;
- the e2e reads the flight from the document's HTML, with a helper of its own;
- the island imports `formatHours` from `@domain/time-clock-format`;
- a remark about `?lang=en` on the team twin was removed, because that twin doesn't read `lang`.
