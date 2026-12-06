# PLAN: the heavy pages, step 3. The team's availability

Written on 6 December 2026 in a live session. It draws on three designs (island, fewer-shapes and disclose), on a reading of the code at `362e878d`, on step 2's plan (`origin/chat/heavy-clock-team:docs/agent/plans/heavy-clock-team-plan.md`, PR #320), and on a critic's read of a first draft against the code. The critic found five problems. All five were real, and all are fixed below (section 11).

This is item 3 of "The heavy pages" in `docs/agent/plans/f3-pay-pack-plan.md`. It is also the next item of `docs/HANDOFF.md` section 6, once #320 is in.

- Worktree: `C:/Users/Suyfoo/Desktop/Projects/ConceptAppV2/.claude/worktrees/heavy-availability`.
- Branch: `chat/heavy-availability`, from main `362e878d`.
- One PR. Open it after #320 and merge it after #320 (section 7 and risk 11).

Before you start:
- Read CLAUDE.md, AGENTS.md and `docs/HANDOFF.md` section 6.
- Read `node_modules/next/dist/docs` before relying on how Next behaves, in particular `01-app/02-guides/preserving-ui-state.md`. This is Next 16.4.6 with cacheComponents, and React 19 with the React Compiler on.
- The worktree is clean apart from this plan. Stage files by name, never with `git add -A`.

Units: 1 MB = 1024² B and 1 KB = 1024 B, as in `measure/budgets.ts`. Every MB figure here is a MiB.

## 1. Goal

At 300 people, `/schedule/availability/team` ("זמינות הצוות") weighs **4.5 MB** opened, for the manager who builds the schedule. That is the heaviest of the four heavy pages. "Broken" starts above 3.0 MB, and "fine" ends at 1.0 MB.

The page has **22,274 elements**, and is ready after **5.8 s** on the slowed phone. On a phone it is about 60,000 px tall, because 270 answers each take about 215 px. On a desktop the week table is about 21,000 px tall.

This PR does two things:

1. **Everyone drawn from one compact copy. Nothing visible changes.** One client island draws the hero, the list of who hasn't sent, the list of answers and the desktop week table, all from one packed copy of the week. This is F3's pattern (#316) and step 2's (#320). Each person crosses to the browser once, as a short row, instead of three times as server element trees.
2. **A list of more than 41 people shows its first 40, and the rest are one press away. This is the one visible change.** The pilot's businesses have 20–40 people (`docs/HANDOFF.md` section 2, `docs/measure.md`), so at most 39 owe an answer: no pilot business, not the demo restaurant and no existing twin state ever sees the press.

What to expect at 300:
- **About 1.43 MB opened (1.37–1.48)** and **about 4,500 elements**, under the 6,000 line of "fine" for elements.
- The page's own part goes from 3.41 MB to about 0.34 MB.
- The ~1.1 MB that is left is the frame plus the messages floor that every screen carries (F8, its own PR). After F8 this screen would be about 0.98 MB, just under "fine".

## 2. The cause, measured

The source is run 47561935371, on step 1's code (5 December 2026): the scheduler at 300 people, anchored at 2026-12-05 19:55Z.

A reader rendered the page's own part with Next 16.4.6's own flight serializer. It used the seed's data shape, rebuilt through the real domain functions. Its parts add up to the whole exactly.

**The page today, at 820**
- 4.5 MB opened: a flight of 2.8 MB (with the messages) and markup of 1.3 MB.
- 305 KB as sent (gzip).
- 22,274 elements, 18,736 of them counted hidden.
- Ready after 5.8 s on the slowed phone.
- At 30 people: 1.4 MB and 2,327 elements.

**The page's own part: 3,576,419 B (3.41 MB)**
- Markup: 1,313,304 B.
- Flight: 1,973,881 B decoded, or 2,263,072 B as escaped inside the push scripts. Decoded, that is 1.50× the markup.
- The rest of the 4.5 MB, about 1.09 MB (1.04–1.14, since 4.5 is rounded), is the frame plus `he.json` in the flight (F8). It is not this screen's.
- Class strings are 59% of the markup. `"className"` entries are 45% of the flight.

| Part (code at 362e878d) | Markup | Flight, escaped | Opened | Share | Elements |
|---|---|---|---|---|---|
| The week table, `hidden xl:flex` (`team-availability-view.tsx:427-519`) | 726,141 | 1,172,708 | 1,898,849 | 53% | 10,674 |
| The answers list, `xl:hidden` (`:337-406`) | 520,038 | 995,758 | 1,515,796 | 42% | 10,416 |
| Who hasn't sent, `xl:hidden` (`:242-275`) | 42,014 | 48,991 | 91,005 | 2.5% | 351 |
| Hero (`:114-187`) | 22,311 | 44,091 | 66,402 | 1.9% | 316 |
| Header with RemindButton | 2,481 | 549 | 3,030 | 0.1% | 15 |

**Per row**
- A sent table row is 2,511 B of markup, 3,635 B of flight and 37.9 elements.
- A sent list row is 1,925 B, 3,161 B and 38.6 elements.
- A not-sent table row is 1,601 B and 14 elements.
- A not-sent list row is 1,441 B and 12 elements.

**Why each person costs so much.** Every person is drawn three times in the markup: the hero bar's span, a list row and a table row. Each copy goes to the browser once more in the flight, as a complete server element tree.
- The reason is that PageSection (`@ui/page`, `"use client"`) takes the whole list and the whole table as `children`.
- The only real client components are the layout shells and RemindButton, whose props are 266 B.
- A person's uuid appears 3 times in the flight, as React keys (the bar's span, the list's `li`, the table's `tr`).
- A missing person's phone number appears 5 times in the markup and 5 times in the flight: twice as E.164 in the two `tel:` links (`:208`, list and table), and three times in its display form (the list's subtitle, the table link's `aria-label` and the number the table shows).
- That comes to about 12.4 KB opened for someone who sent, and about 6.8 KB for someone who didn't.

**The data at 300.**
- The viewer is `managers[0]` (person 002), who is in the missing list themselves.
- 299 people owe next week's availability; the owner owes none.
- 270 have sent and 29 haven't. All 29 have a phone.
- 1,596 ranges, 5–7 days a person. No notes, and nobody late.
- Next week is a draft, so the reminder shows.
- At 30: 26 sent, 3 missing, 142 ranges.

**Two findings the reader made along the way**
- **The hidden count overstates.** 7,980 of the 18,662 elements counted hidden at 820 are on screen. They are the answers list's day rows: a `<div className="contents">` (`:386`) has no box, so `checkVisibility()` is false for it and its 4 descendants (`measure/collect.ts:525`). Only about 10,700 are really other widths' shapes.
- **The hero's bar draws nothing at this size.** It is one `flex-1 min-w-0` span per person, with a 4 px gap (`:169-184`). At 300, the 298 gaps alone need 1,192 px against a bar about 318 px wide at 390, so every segment is 0 px wide.
  - It draws nothing from about 81 owing on a phone, 85 on a tablet and 265 on a desktop.
  - Its segments are under 2 px from about 54 on a phone.
  - This PR leaves it as it is. It is in section 10 for Orel.

## 3. The design

### 3.0 The choice

| | island | fewer-shapes | disclose | **this plan** |
|---|---|---|---|---|
| Opened at 300 | about 2.2 MB | about 1.7 MB | about 1.2 MB | **about 1.43 MB** |
| The page's own part | about 1.1 MB | about 0.61 MB | about 0.10 MB | **about 0.34 MB** |
| Elements at 300 | about 17,300: still over "broken" (15,000) | about 14,500: 200–500 under "broken" | about 1,000 | **about 4,500: "fine"** |
| What the manager feels | Unchanged: a 60,000 px page on a phone | Unchanged | 5 per list, the rest one press away. Every business with more than 6 owing sees the press every week, the pilot's included | **40 per list, the rest one press away. Lists of 41 or fewer are unchanged, so the pilot never sees it** |
| Visible changes | None | None | Two: the window, and the hero's bar past 40 | **One: the window, past 41** |
| Risk and size | Small to medium | Medium to large: 6 new classes for one screen, the dash drawn by CSS, 6 structural changes that must stay pixel-identical | Medium | **Medium, about 1,400 lines with tests** |
| CLAUDE.md | Fits | Close to "no page-level CSS" | Two visible changes, where the brief allows one | **Fits** |
| Accessibility | Unchanged | The CSS dash may be read aloud by VoiceOver on Safari before 17.4 | One button per list, focus rule | **One button per list; the focus lands on the first new row, where the button was** |
| Pattern of steps 2–5 | The island | The island plus classes for one screen | Step 2's shape | **Step 2's shape** |

**Taken from disclose: the shape.**
- The pack, one island, and a window with one press that draws the rest from the copy already in the page, with no request.
- `ShowRest` as its own component, with the focus going on to the first row it drew.
- One window state for each shape, so a press on a phone never draws the hidden table.
- A pure `firstShown` helper.
- The twin's `?state=many`.
- The measuring press on the phone.

**Taken from island**
- Packing a range as `[day, start, end]`, with F3's fallbacks.
  - A day outside the week packs as its whole date, and a time that isn't `HH:MM` packs as its text, so data the database holds never throws.
  - The database has no check that a range's day is inside its week (`supabase/migrations/20261027000100_availability.sql:43-51`).
- The sent moment and the due moment are worked out on the server and travel as strings.
- `daysWithHours`, shared by the domain and the unpack.
- The hero moves into the island, so its 299 spans are drawn from the pack and no longer travel as trees.
- The one-time check that `<main>`'s HTML is byte-identical before the window.

**Taken from fewer-shapes**
- The privacy pin: no phone of a sent person, and no `namedRole`, `addressForm` or exact ISO time.
- The note that the hidden count falls partly because of the `display:contents` miscount.

**Not taken**
- **Disclose's CoverageBar change.** It would be a second visible change. It goes to Orel as its own small PR (section 10, item 4).
- **Fewer-shapes' six classes in `globals.css` and the CSS dash.** They belong to one screen, they carry a pixel and screen-reader risk, and after the window they save little.
- **Island's commit that drops the `contents` divs and joins the text nodes.** After the window it saves about 27 KB and about 700 elements at load (40 drawn answers, about 236 days), and about 2,700 elements of what the press draws on a phone. It is the first follow-up if the measured press is slow (section 10, item 2).

**Why 40, and not step 2's 5 or the first draft's 20.** Step 2's card is a queue: entries are approved one by one from the oldest, and the next slides in. Here the lists are read, and the pilot is what matters first.
- The pilot's businesses have 20–40 people. About 90% answer, so a business of 25–40 has 22–36 answers in its list on most weeks.
- With 5 or 20, those businesses would press on the answers and on the table every week, for nothing, since their page has no weight problem (1.4 MB at 30, nearly all of it the floor).
- With 40, every list of up to 41 people draws whole, as today. The press starts beyond the pilot.
- At 300 the cost of 40 over 20 is about 0.12 MB and about 1,950 elements: 1.43 against 1.31 MB, and about 4,500 against about 2,550 elements. Both are under 6,000, so "fine" for elements, and both go under 1.0 MB after F8 (about 0.98 and 0.86).

### 3.1 Changed: `packages/domain/availability.ts`

```ts
/** The days a person gave hours on, each once, in date order. */
export function daysWithHours(ranges: readonly { day: string }[]): string[] {
  return [...new Set(ranges.map((range) => range.day))].sort();
}
```

`teamAvailability` uses it in place of its inline expression at `:285`, so the server's `days` and the island's can never drift. Its existing tests stay green.

### 3.2 New: `packages/domain/first-shown.ts`

```ts
/**
 * The first of a long list, the rest one press away. Everything while
 * `open`, or while the list holds at most `first + 1`: a single one left over
 * is drawn, never put behind a press that would take its place.
 */
export function firstShown<T>(
  list: readonly T[],
  open: boolean,
  first: number,
): { shown: readonly T[]; hidden: number; firstHidden: T | undefined } {
  if (open || list.length <= first + 1) {
    return { shown: list, hidden: 0, firstHidden: undefined };
  }
  return { shown: list.slice(0, first), hidden: list.length - first, firstHidden: list[first] };
}

/**
 * Two lists drawn one after the other, as a table's two groups: as many as
 * their own windows draw together (`firstShown` of each, closed), taken in
 * order, the first of `a` and then of `b`. So what a press adds always
 * starts right after the last row drawn, where the press was, and the two
 * shapes draw the same people whenever `a`'s own window holds nothing back.
 * Everything while `open`, or when neither window holds anything back.
 */
export function firstShownOfBoth<A, B>(
  a: readonly A[],
  b: readonly B[],
  open: boolean,
  first: number,
): {
  a: readonly A[];
  b: readonly B[];
  hidden: number;
  /** How many of the hidden are `a`'s. */
  hiddenA: number;
  firstHidden: A | B | undefined;
} {
  const drawn =
    firstShown(a, false, first).shown.length +
    firstShown(b, false, first).shown.length;
  const all = firstShown<A | B>([...a, ...b], open, drawn);
  const fromA = Math.min(all.shown.length, a.length);
  return {
    a: a.slice(0, fromA),
    b: b.slice(0, all.shown.length - fromA),
    hidden: all.hidden,
    hiddenA: a.length - fromA,
    firstHidden: all.firstHidden,
  };
}
```

- `firstShown` is step 2's rule, as a pure helper with a test. ConfirmCard (#320) keeps its own constant. Moving it onto this helper is a later change, not this PR.
- `firstShownOfBoth` holds back nothing exactly when neither list does, and then always at least 2: each list that holds back holds back at least 2, so the `+1` rule of the whole never shows one more row than the lists.
- Why the table needs it: windowing each group on its own (the first draft) puts the first newly drawn row of the not-sent group *above* the drawn sent rows, about 1,600 px above the button under the table, while `focusWhenGone` focuses with `preventScroll: true` (`packages/ui/focus-after.ts`). The focus would land out of view.

### 3.3 New: `app/(app)/schedule/availability/team/team-answers-pack.ts`

The file is pure and shared: no `"use client"` and no `server-only`.

Imports:
- `dateIn` and `daysWithHours`, and the type `AvailabilityRange`, from `@domain/availability`;
- `timeIn` from `@domain/shabbat`;
- `ROLES` from `@domain/modules`;
- the type `TeamMember` from `@domain/team`;
- `import type { TeamAvailabilityWeek } from "../../week"`, type-only, as `remind-button.tsx` imports its type.

Write its own small `placeOf`, `atPlace`, `packTime` and `unpackTime`, copied from `app/(app)/clock/pay/pay-pack.ts:167-194` with this file's own error text ("team answers pack: …"). Leave `pay-pack.ts` alone.

```ts
/** A day of the week shown, by its place in `dates`; the whole date when it is outside the week. */
type PackedDay = number | string;
/** A time of day as minutes from midnight (`HH:MM`, "24:00" too); as it was when it isn't one. */
type PackedTime = number | string;

export type PackedRange = [day: PackedDay, start: PackedTime, end: PackedTime];
/** Someone who hasn't sent: role by its place in ROLES; photo left off when null. */
export type PackedMissing = [userId: string, name: string | null, role: number, phone: string | null, photo?: string];
/**
 * Someone who sent: when, in the business's zone (`dateIn`/`timeIn` of the
 * answer's updatedAt), late 1 when after the due moment, their ranges in
 * order; note and photo left off from the end while null.
 */
export type PackedSent = [
  userId: string, name: string | null, role: number,
  sentOn: string, sentAt: PackedTime, late: 0 | 1,
  ranges: PackedRange[], note?: string | null, photo?: string | null,
];
export type TeamAnswersPack = {
  dates: string[];
  due: [date: string, time: string];
  missing: PackedMissing[];
  sent: PackedSent[];
};

export type Moment = { date: string; time: string };
export type MissingPerson = Pick<TeamMember, "userId" | "name" | "photo" | "role" | "phone">;
export type SentPerson = Pick<TeamMember, "userId" | "name" | "photo" | "role"> & {
  sent: Moment;
  late: boolean;
  /** daysWithHours(answer.ranges). */
  days: string[];
  answer: { note: string | null; ranges: AvailabilityRange[] };
};
export type TeamAnswers = {
  dates: string[];
  due: Moment;
  missing: MissingPerson[];
  sent: SentPerson[];
  counts: { sent: number; missing: number };
};

export function packTeamAnswers(data: TeamAvailabilityWeek): TeamAnswersPack;
/** Typed object literals. Throws only on a malformed pack: a role or day place that isn't there. */
export function unpackTeamAnswers(pack: TeamAnswersPack): TeamAnswers;
```

How it packs:
- The order of people and of each person's ranges is kept exactly, so the round trip is exact even for the twin's unsorted ranges.
- **Ranges** stay per range, not per day. A day packs as its place when `dates` holds it, and as its date otherwise.
- **Moments** are worked out on the server, exactly as today's `moment()` (`:33-40`) does: `dateIn(new Date(iso), timeZone)` and `timeIn(new Date(iso), timeZone)`. The browser never needs a time zone.
- **On unpack:** `days` is `daysWithHours(ranges)`, and `counts` are the two lengths, which is how `teamAvailability` defines them.
- An unknown role on pack throws, because roles are a database enum, as F3 throws on an unknown source.
- There is no uuid check, because the twin's ids are slugs (`"noa"`).

**Never packed**, because nothing draws it today:
- a sent person's phone;
- `namedRole`, `addressForm` and `submittedAt`;
- the exact ISO times;
- anything of the week beyond `dates` and the due moment.

**A new field**
- A new required field of these types fails the typecheck in unpack's typed literals.
- A new optional field is dropped silently until it is packed.
- The file's head comment says so, as `pay-pack.ts`'s does.

**Size at 300:** about 46–49 KB decoded and 48–51 KB escaped (±10%).
- That is about 160 B per sent person, for example `["5ca1e300-…-000000000006","תמר ב׳ 006",2,"2026-12-01",1200,0,[[0,420,900],…]]`, and about 85 B per missing person.
- The island design's model of this shape gave 46,616 / 48,441 B. Disclose measured 48,727 / 50,525 B for a near shape on the seed.
- At 30 it is about 4.7 KB.

### 3.4 New: `app/(app)/schedule/availability/team/team-answers.tsx` (`"use client"`)

```ts
type T = ReturnType<typeof useTranslations<"app">>;

export function TeamAnswers({ pack }: { pack: TeamAnswersPack }) {
  const team = useMemo(() => unpackTeamAnswers(pack), [pack]);
  const t = useTranslations("app");
  …
}
```

- `useMemo` is enough, as in PayPeople. No state depends on the pack's identity: there are no approvals or refusals here. So step 2's WeakMap is not needed, and a comment says why.
- **Words** come from `useTranslations("app")`, under the (app) layout's `WordingProvider`.
  - That provider merges `currentWording()`'s overrides (`app/(app)/wording-provider.tsx`), the same words today's `translator(wording, "app")` gives (`app/(app)/wording.ts`, `wordingFrom`).
  - On `/design` the root provider (`app/layout.tsx`) gives `he.json`, which is what `baseWording` is. `i18n/request.ts` is always Hebrew.
  - The island doesn't import `../../../wording`: its `Translator` type is replaced by `T` above.

**What it draws:** exactly today's `:96-107` grid, with these moved **verbatim**, together with their constants (`rowLine`, `th`, `td`, `rowHead`, `ltr`, `weekday`, `personName`):
- Hero (`:114-187`), CallLink, `roleAndPhone`, MissingList;
- Ranges, SentAt, LateBadge, Note, SentList;
- Person and Everyone (`:189-519`).

The CSS switches stay as they are: the lift `relative z-10 mx-3 -mt-11 xl:hidden`, SentList's `xl:hidden`, and Everyone's `hidden xl:flex`.

**The only edits in the moved code (commit 4)**
- `week.dates` becomes `team.dates`.
- `data.team` becomes `team`.
- The props `{ t, data }` become `{ t, team }`.
- SentAt and the three due texts read the server's moments through one helper: `const momentWords = (t: T, m: Moment) => ({ day: weekday(t, m.date), date: dayMonth(m.date), time: m.time })`.
- `moment()` and its `dateIn` and `timeIn` imports leave this file.
- `s.answer.note` and `s.answer.ranges` keep their names, because unpack returns `answer: { note, ranges }`.

**Deterministic, so safe to hydrate**
- `weekdayOf` is UTC arithmetic.
- `dayMonth` and `displayIsraeliMobile` are string functions.
- Avatar's hue is pure.
- There is no Date, no width and no Intl time zone.

**Imports.** Every module it imports is already shared and none is server-only:
- `@ui` card, avatar, badge, button, list-row, page and cn, and `@ui/use-focus-after`;
- `@domain/first-shown`;
- `../hero-chip`;
- lucide's Check and Phone.

RemindButton already puts `@domain/availability` and `@domain/availability-form` into this route's bundle.

**The window (commit 5)**

```tsx
/** Drawn at first in each list; the rest one press away. Past the pilot's 20–40 people. */
export const FIRST_SHOWN = 40;

/** A list's window: shown until pressed, busy while the rest are drawn. */
function useShowRest() {
  const [open, setOpen] = useState(false);
  const [showing, start] = useTransition();
  return { open, showing, show: () => start(() => setOpen(true)) };
}

/** Where the focus goes once a press drew a row: its copy on screen. */
export const rowTarget = (id: string) =>
  `[data-team-row="${id.replace(/["\\]/g, "\\$&")}"]`;
```

- **MissingList** calls `useShowRest()` and `firstShown(team.missing, open, FIRST_SHOWN)`, and maps `shown`. Its button reads `missing.showRest` with the hidden count.
- **SentList** does the same with `team.sent`, and its button reads `sent.showRest`.
- **Everyone** has one state, and windows the table over its own order:
  - `const w = firstShownOfBoth(team.missing, team.sent, open, FIRST_SHOWN)`;
  - the body maps `w.a` and then `w.b`, the two maps of today, unchanged otherwise;
  - so the table draws as many people as the two lists do together, everyone who hasn't sent first, and the rows a press adds always start right under the last row drawn.
  - Its button says what it will draw: `sent.showRest` when every hidden row is an answer (`w.hiddenA === 0`, the case at 300), `missing.showRest` when every hidden row is someone who hasn't sent (nobody sent yet), and `team.showEveryone` with both counts otherwise.
- **Each shape has its own state.** A press on a phone draws only the list on screen, never the hidden table.
- **Rows are marked.** Each list `li` and each table `th scope="row"` gets `data-team-row={userId}`. Only the copy on screen can take the focus, because `firstOnScreen` skips an element with no box (`packages/ui/focus-after.ts`).
- **ShowRest** is its own component in the same file. It has to be: `useFocusWhenGone`'s effect attaches once per ref, when the component mounts (`packages/ui/use-focus-after.ts:23-58`).

```tsx
function ShowRest({ which, label, firstHidden, showing, onShow }: {
  which: "missing" | "sent" | "everyone"; label: string;
  firstHidden: string; showing: boolean; onShow: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  useFocusWhenGone(button, () => [rowTarget(firstHidden)]);
  return (
    <div className="relative px-4 pt-2 pb-3 before:absolute before:start-4 before:end-0 before:top-0 before:h-px before:bg-line">
      <Button ref={button} variant="ghost" className="w-full"
        data-team-more={which} loading={showing} onClick={onShow}>
        {label}
      </Button>
    </div>
  );
}
```

- Every class token in this sketch already exists on main (checked), so this plan adds no CSS to the "before".
- **Where it goes.** In the two lists, ShowRest goes inside the ListGroup, under the `ul`. In the table it goes inside the card div, under the `<table>`. So each press sits in its own card, right under the last row drawn, and the table's markup is unchanged.
- **The press.** `loading` shows the spinner within a frame and also sets `disabled` and `aria-busy` (`packages/ui/button.tsx:71-75`). Then the rest are drawn in a transition, with no request. When the button goes, the focus moves to the first newly drawn row, or to the page's title if there is none.
  - That row is drawn where the button was, so it is in view although `focusWhenGone` doesn't scroll.
  - A busy button that drops the focus to the body still counts as having had it (`watchFocusIn`).
- The button is Button's `md` size, `min-h-11`: 44 px.
- **No `aria-expanded`,** because nothing folds again.
- **Kept state.** `open` starts false on the server and the client alike, so there is no hydration mismatch. With cacheComponents, Next hides up to 3 screens in `<Activity>` and keeps their state, so an opened list stays open on Back. A fresh load starts again at 40.

### 3.5 Changed: `team-availability-view.tsx` (stays a server component)

- It has the same props, so `page.tsx` and the twin's `page.tsx` don't change.
- It keeps PageBody and PageHeader unchanged: the back link, the eyebrow, the title, and RemindButton gated by `remind && team.counts.missing > 0`.
- In place of `:96-107` it renders `<TeamAnswers pack={packTeamAnswers(data)} />`.
- Every function and constant from `:24-30` and `:112-519` moves out, except `ltr`, which the eyebrow still uses. The unused imports go. That is about 410 lines out.

### 3.6 Messages (commit 5), in `he.json` and `en.json` with parity

| Key | he | en |
|---|---|---|
| `app.availability.team.missing.showRest` | `{count, plural, one {הצגת עוד אחד שלא שלח} other {הצגת עוד # שלא שלחו}}` | `{count, plural, one {Show one more who hasn't sent} other {Show # more who haven't sent}}` |
| `app.availability.team.sent.showRest` | `{count, plural, one {הצגת עוד תשובה אחת} other {הצגת עוד # תשובות}}` | `{count, plural, one {Show one more answer} other {Show # more answers}}` |
| `app.availability.team.showEveryone` | `{missing, plural, one {הצגת עוד {count} מהצוות, אחד מהם עוד לא שלח} other {הצגת עוד {count} מהצוות, # מהם עוד לא שלחו}}` | `{missing, plural, one {Show {count} more of the team, one of whom hasn't sent} other {Show {count} more of the team, # of whom haven't sent}}` |

- The `one` forms of the first two never show: the `+1` rule means the count is at least 2. Hebrew's `two` falls back to `other`.
- `showEveryone` shows only when the table holds back both answers and people who haven't sent: a big team early in the week, say 250 who haven't sent and 49 answers. Counts are written plain, as `progress` writes them ("{sent} מתוך {total} שלחו").

### 3.7 The twin (commit 5)

- **New:** `app/design/shell/schedule/availability/team/crowd.ts`. It writes no Hebrew literal, so it needs no line in `tooling/hebrew-literals.ts`.
  - It holds 80 extra workers. Their names pair the first names and the family names of the ten people the twin already has (`teamMembers` and `staff` in `app/design/shell/data.ts`, split at the first space, so "בן דוד" stays one family name). That gives 90 names that are no real twin person's; the crowd takes the first 80 in a fixed order, so no two names repeat.
  - Ids are `crowd-01`…`crowd-80`. Phones are `+972542000001`…`+972542000080`; role `worker`; photo, `namedRole` and `addressForm` null.
  - 39 of them get answers on `demoWeek`'s dates: 5–7 days of `08:00`–`16:00` or `16:00`–`23:00`, sent on 27 October, before the due moment. The other 41 have none.
- **Changed:** the twin's `page.tsx` handles `?state=many`.
  - It builds the team from `[...teamMembers, ...crowd]` and the answers from `[...teamAnswers, ...crowdAnswers]`. With today's 2 missing and 5 sent, that gives **43 missing and 44 sent**.
  - So both lists show their window (40 + 3, and 40 + 4), and the table draws 80 rows (all 43 who haven't sent, then 37 answers) with 7 behind its press.
  - Its comment says what the state shows.
  - The shared `teamMembers` stays unchanged, so no other twin moves.
- **No existing state shows the window:** default and late (2 missing, 5 sent), none (7 missing), all (5 sent) and empty.

### 3.8 Data flow

1. `page.tsx` makes the same four reads: `currentTeamAvailability`, `currentMember`, `currentNextWeekPublished` and `currentWording`. Nothing changes in `week.ts`, `packages/db/availability.ts` or `packages/db/team.ts`.
2. Access is unchanged: `buildsSchedule`, `notFound` for a worker, and the reminder only with `canWrite` while next week isn't published. The screen has no server actions.
3. The view packs once. The zone arithmetic runs once per person, where today it runs twice.
4. The island unpacks once. Hero, both lists and the table read the same objects, so data and wording are identical across shapes. At load the two shapes draw the same people whenever the missing list draws everyone (every team of up to 41 owing, and the 300 measuring); past that the table draws as many rows as the lists, in its own order.

### 3.9 Per device

- **Phone (<768):**
  - the header with "שליחת תזכורת בוואטסאפ";
  - the hero;
  - "מי עוד לא שלח" lifted over the hero: all 29 at 300, with no button;
  - "מי שלח · 270 תשובות": 40 answers, then "הצגת עוד 230 תשובות".
  - The page is about 11,000 px tall at 300, where it was about 60,000.
- **Tablet (768–1279):** the same single list DOM, in two columns by CSS, as today. The hero and the missing card are in the start column, the answers in the end column.
- **Desktop (≥1280):**
  - the hero with the six faces;
  - the "כל הצוות" table: the 29 not-sent rows, then 40 sent rows, then "הצגת עוד 230 תשובות" in the table's card, about 4,900 px down instead of about 21,000.

The two shapes stay two DOMs switched by CSS, as CLAUDE.md's Layout rule asks.

## 4. What changes on screen

**One change, for Orel to decide. It shows only when a list holds more than 41 people.** The pilot's businesses (20–40 people), the demo restaurant and every existing twin state see nothing different.

- A long list shows its first 40 people, in today's order. Under them is one button that says how many more, for example "הצגת עוד 230 תשובות".
- One press draws the rest in place, with no loading from the server. The button shows it is busy for a moment, the rows appear where it was, and it goes.
- It applies to three lists: "מי עוד לא שלח", "מי שלח", and the desktop's "כל הצוות" table.
- **The table** shows as many people as the phone's two lists do together, everyone who hasn't sent first. Its button says what it will add: "הצגת עוד 230 תשובות", or, early in the week, how many of those it adds haven't sent.
- An opened list stays open while the screen is kept for going back. A fresh visit starts again at 40.
- **Each shape keeps its own window.** After a press on a tablet, turning it past 1280 px shows the table's own window.
- **Find-in-page** sees only the drawn rows until the press.

**What stays the same:**
- every row's look, words, order, links, tooltips and 44 px targets;
- the hero, its counts and its bar, which is unchanged even where it draws nothing (section 10, item 4);
- the reminder and its sheet.

**Screen readers and the keyboard**
- The headings are the same. Each list says how many items it draws, and the section header and the hero still give the full counts.
- The table keeps its caption, column headers and a row header per person.
- Each button's name says what it does and how many.
- A press from the keyboard or a screen reader puts the focus on the first newly drawn person: their list item, or their row header in the table. In every shape that row is drawn where the button was, so the focus stays in view. Nothing is announced.
- The reminder's sheet still gives the focus back to its button.
- The only motion added is Button's existing spinner.

## 5. Scope

**In this PR**
- `packages/domain/`:
  - `availability.ts`: `daysWithHours`, used by `teamAvailability`;
  - `availability.test.ts`;
  - new `first-shown.ts` (`firstShown`, `firstShownOfBoth`) and `first-shown.test.ts`.
- `app/(app)/schedule/availability/team/`:
  - new `team-answers-pack.ts`, `team-answers-pack.test.ts`, `team-answers.tsx` and `team-answers.test.ts`;
  - changed `team-availability-view.tsx`.
  - Tests are `.test.ts` files built with `createElement`, as `app/(app)/clock/team/confirm-card.test.ts` is.
- `messages/he.json` and `messages/en.json`: three keys.
- The twin: new `crowd.ts`, and `page.tsx` for `?state=many`.
- `e2e/design.spec.ts` and `e2e/team-availability.spec.ts`.
- `e2e/flight.ts`, only if #320's flight reader isn't already shared (section 6).
- `measure/screens.ts`, `measure/words.ts` and `measure/screens.test.ts`: the phone's press (section 7).
- Docs, in the last commit:
  - this plan, which goes in commit 1;
  - `docs/measure.md`: a new section "הדפים הכבדים, שלב 3: הזמינות של הצוות", and the interaction in the screen table;
  - the heavy-pages list in `docs/agent/plans/f3-pay-pack-plan.md`;
  - the `docs/HANDOFF.md` section 6 table and its item;
  - one sentence in `docs/ROADMAP.md` item 82;
  - `docs/agent/LOG.md`;
  - the decisions page.

**Do not touch**
- `page.tsx`, `week.ts`, `packages/db`, `remind-button.tsx`, `hero-chip.tsx`, and the twin's `week.ts` and `app/design/shell/data.ts` (the crowd reads it, never changes it).
- `packages/ui`, so no gallery change; `app/globals.css`, so no new class; the hero's bar, and CoverageBar.
- `.github/workflows/measure.yml` and `measure/baseline.json`.
- CLAUDE.md.
- F8, messages per route.
- ConfirmCard's own window constant.
- A name search.

## 6. Tests and proof

### Unit

**`packages/domain/first-shown.test.ts`**
- `firstShown` with `first` = 40: 0, 40 and 41 items draw all of them; 42 items draw 40, with `hidden` 2 and `firstHidden` the 41st; `open` draws everything; `first` = 5 behaves the same way at its own size.
- `firstShownOfBoth` with `first` = 40:
  - 29 and 270 (the 300 measuring): `a` 29, `b` 40, `hidden` 230, `hiddenA` 0, `firstHidden` the 41st of `b`;
  - 43 and 44 (the twin's `many`): `a` 43, `b` 37, `hidden` 7, `hiddenA` 0, `firstHidden` the 38th of `b`;
  - 250 and 49: `a` 80, `b` none, `hidden` 219, `hiddenA` 170, `firstHidden` the 81st of `a`;
  - 300 and 0: `a` 40, `hidden` 260, `hiddenA` 260;
  - 41 and 41, 3 and 26, 0 and 0: everything, `hidden` 0;
  - `open` draws everything;
  - whenever `hidden` > 0 it is at least 2, and the rows drawn equal the two lists' windows together (checked over every pair of lengths up to 90).

**`packages/domain/availability.test.ts`**
- `daysWithHours` returns unique days in sorted order, and an empty list for no ranges.
- Every existing `teamAvailability` case stays green.

**`team-answers-pack.test.ts`**
- **The facts.** `unpackTeamAnswers(packTeamAnswers(x))` deep-equals the projection written out in the test from `x`. That projection is the picked member fields, `sent: { date: dateIn(…), time: timeIn(…) }` of `answer.updatedAt`, `due` likewise, `late`, `days`, `answer: { note, ranges }` and the counts. Check it on:
  - the twin's five states: default, late, none, all and empty (commit 3), and `many` (added in commit 5, with `crowd.ts`);
  - an edge fixture with:
    - a null name, a photo URL, every role in ROLES;
    - a missing person without a phone;
    - notes with `"`, `\`, a leading `$`, `<`, `&`, `׳`, newlines, and an empty string;
    - two ranges on one day, `22:00`–`06:00`, `00:00`, `23:30` and `24:00`;
    - a time that isn't `HH:MM` (`9:00`), which packs as its text;
    - a range dated outside the week, which packs as its date;
    - a sender with no ranges;
    - sent moments on both sides of Israel's change of clock on 25 October 2026, and one business in another zone;
    - an empty team.
- **The pack**
  - The order of people and of each person's ranges is kept, and `pack(unpack(pack(x)))` equals `pack(x)`.
  - The result is identical after `JSON.parse(JSON.stringify(pack))`.
  - Each userId appears exactly once in the pack's JSON.
  - **The privacy pin:** no sent person's phone, `namedRole`, `addressForm` or ISO timestamp appears in it.
  - An unknown role or day place throws on unpack, and an unknown role throws on pack.
- **Size guard:** a generated 300, with 270 sent over 5–7 days, 29 missing, random uuids and names shaped like the seed's `תמר ב׳ 006`, stays at or under 175 B per sent person and 100 B per missing person as JSON. The model gives about 160 and 85.

### Component: `team-answers.test.ts`

Render with `renderToString` under `NextIntlClientProvider` (he), with `next/link` mocked as in `confirm-card.test.ts`.

**Commit 4: every row**
- one `li` per missing person and one per sent person;
- one `tbody tr` per person, the missing first;
- one bar span per person;
- `xl:hidden` on both lists, and `hidden xl:flex` on the table's section;
- the AvatarStack shows at most 6.

**The words**
- SentAt reads the server's moment;
- the late badge, and the note in both shapes;
- `09:00–17:00`, and two ranges joined by ", " in the list;
- the hidden "בלי שעות" on an empty table day;
- the call link's href, aria-label and title in the list, and its `callNumber` name in the table;
- `roleAndPhone`;
- with a provider whose messages are merged with an override of `team.roles.worker` (`mergeWording`), the renamed role shows in both shapes.

**The empty states**
- no team: `noTeam`, and no lists;
- everyone sent: `missing.empty` and `allSent`;
- nobody sent: `sent.empty` in the card and the table's line.

**Commit 5: the window**
- The twin's `many` (43 missing, 44 sent): 40 `li[data-team-row]` in each list, with `[data-team-more=missing]` reading "הצגת עוד 3 שלא שלחו" and `[data-team-more=sent]` "הצגת עוד 4 תשובות".
- The table draws 80 rows, the 43 missing first, and `[data-team-more=everyone]` reads "הצגת עוד 7 תשובות".
- A generated 250 missing and 49 sent: the table's button reads `showEveryone` with 219 and 170.
- Nobody sent and 60 missing: the table's button reads "הצגת עוד 20 שלא שלחו".
- 42 people in a list draw 40 and a button at 2. 41 draw all 41 and no button.
- The pilot's sizes draw whole: 3 missing and 26 sent (the 30 measuring), and 39 sent: no `[data-team-more]` at all.
- Every list `li` and every table `th[scope=row]` carries `data-team-row`.
- There is no `aria-expanded`.
- `rowTarget` escapes `"` and `\`.

**Once, in commit 4, not kept:** a temporary test renders today's `TeamAvailabilityView` (copied from main) and the branch's on the twin's five states and on a generated 300. The HTML must be byte-identical. Report the result in the PR.

### E2E

`pnpm e2e` runs at 390, 820 and 1440 against `pnpm build` and local Supabase. CI runs it.

**The flight reader.** Read the flight from the navigation's HTML: `(await page.goto(url))!.text()`. JSON-parse each `self.__next_f.push([1,"…"])` script and join the strings. Reading `self.__next_f` in the page is not enough, because Next drops the pushes once it hydrates.
- If #320 merged such a helper, use it, and move it to `e2e/flight.ts` if it is inline in `clock-team.spec.ts`.
- Otherwise write `e2e/flight.ts` here.
- Nothing may import `measure/`.

**React's errors are listened for.** Neither `expectCleanPage` (`e2e/design.spec.ts:666-693`, `e2e/team-availability.spec.ts:50-63`) nor the fixture (`e2e/test.ts`) listens to the console, so a hydration mismatch, which React 19 recovers from by drawing again on the client, would fail nothing. The new tests collect `page.on("pageerror")` and `page.on("console")` errors from before the load until the presses end:
- on the twin, there must be none at all;
- on the real stack, there must be no page error and no console error matching React's (`/Minified React error #4(18|19|21|22|23|25)|hydrat/i`). If an unrelated error shows there, keep this narrower rule and say so in the PR.

**`e2e/team-availability.spec.ts`, on the real stack (commit 4).** The seed's restaurant has 3 people who owe, so there is no window. A new test loads `/schedule/availability/team` directly, at each width.
- Before writing the counts, check them on main: Noa's uuid 3 times in the flight, Yoav's `+972500000004` twice, and `050-000-0004` 3 times. If main differs, the data differs: stop and re-read.
- After the change:
  - Noa's uuid and Yoav's uuid each appear exactly once in the flight;
  - `+972500000004` appears exactly once (the pack), and `050-000-0004` appears 0 times: the display form is now worked out in the browser. Together that proves Yoav's 5 copies became 1;
  - the flight contains neither `border-line border-t px-1 py-3 align-middle` nor `not-first:before:start-[68px]` (check on main first that both are there and come only from this view);
  - no React error (above), and `expectCleanPage` passes.
- Every existing test stays green unchanged:
  - the list or table at each width;
  - the hero's count;
  - the reminder's exact text, with the focus back on Escape;
  - no reminder once published;
  - a worker gets not-found.

**`e2e/design.spec.ts`**
- Commit 4: on `/design/shell/schedule/availability/team`, the flight has no `border-line border-t px-1 py-3`.
- Commit 5:
  - Add `?state=many` to the checked pages at `:99-103`, which run axe and the overflow check in light and dark.
  - A new test on `?state=many`, with React's errors listened for:
    - The hero says "44 מתוך 87 שלחו".
    - **At 390 and 820:**
      - the missing list shows 40 rows and "הצגת עוד 3 שלא שלחו", and the answers list 40 rows and "הצגת עוד 4 תשובות";
      - each visible button is at least 44 px tall (its bounding box);
      - the answers' button takes the focus (`.focus()`: it is a native button in the tab order, behind 40 call links) and Enter draws 44 rows. The button is gone, and the focus is on the 41st sender's `li`, which `toBeInViewport()`;
      - no document, RSC or action request to the twin follows that press;
      - a mouse press on the missing list's button draws 43 rows.
    - **At 1440:**
      - the table shows 80 body rows, the 43 not-sent first, and "הצגת עוד 7 תשובות";
      - Enter on it draws 87 rows, with the focus on the 38th sender's row header (the 81st row), which `toBeInViewport()`.
    - After a reload, each list starts again at 40.
    - No console or page error at all.
- These existing tests stay green unchanged:
  - `:99-103` (the five states);
  - `:2484` (the twin's reminder and its focus back) and `:2834`;
  - `:8450` (the week's dates left to right);
  - `view-as.spec.ts:228`, `today.spec.ts` and `schedule-build.spec.ts:1090`.

### Checks before every push

1. `pnpm lint:fix`.
2. `pnpm check`: Biome, typecheck, vitest, and the Hebrew-literal, boundary and he/en parity checks.
3. `pnpm build`, for commits 4, 5 and 6.

Use the portable Node 22 at the front of PATH (local Node is 20.11). Run `pnpm check` unpiped, and push in a separate step.

### Proof that nothing else looks different

The session does this, not the build agent.

- Build `origin/main` and the branch, and run `next start` on 3100 with headless shell 1248.
- **Computed styles.** Run step 1's comparison of every `/design` twin at 390, 820 and 1440, including this screen's five states.
  - Expected: **no difference on any page present in both builds**, because no existing state holds a list of more than 41.
  - `?state=many` is new, so it is only screenshotted.
- **The HTML of `<main>`,** with the flight scripts stripped:
  - at commit 4, byte-identical on the five twin states;
  - at the branch tip, identical once the `data-team-row="…"` attributes are stripped;
  - on the local stack's page as the scheduler at 300 (`pnpm measure:seed`, then `pnpm measure:clean` afterwards): identical except for the answers after the 40th in the list, the sent rows after the 40th in the table, the two buttons and those attributes.
- Screenshots of `?state=many` at the three widths, and of the 300 page at 390, go to the PR and the decisions page. The 300 one also shows the hero's empty bar. Check there whether it makes the page scroll sideways, and say so.

## 7. The measuring

**No new metric and no new screen.** One interaction goes on the existing `availability` screen (`measure/screens.ts:734-745`). It is added in commit 6, so the "before" has nothing to press.

```ts
interaction: {
  name: "answers",
  // On the phone: the answers past the first 40, drawn from the copy
  // already in the page. The tablet draws the same rows unthrottled, and
  // the desktop's table has its own window: one width says what it costs.
  widths: ["phone"],
  make: () => ({
    press: (page) => click(page, '[data-team-more="sent"]'),
    shown: { selector: "main li[data-team-row]", more: true },
  }),
},
```

- The ready element (`CONTENT`) is the last visible row committed by React (`fiberMounted`, `measure/collect.ts:602`), and the button is in the same island. So the press comes after hydration, and needs no retry.
- The element count is taken before the press (`measure/collect.ts`, `domScript` ahead of the interaction), so the press doesn't change `domNodes`.
- `measure/words.ts`: the interaction `answers`, he "הצגת כל התשובות", en "showing every answer". `screens.test.ts:186` already checks that every interaction has its words.
- `measure/screens.test.ts`: pin `pressedAt` as phone true and tablet and desktop false, and the press's selector. This is the same shape as the departments test at `:450-456`.
- `measure/compare.ts` needs nothing: the screen is not new.
- **The run's time.** The phone takes one throttled sample of a `screen`, so the press adds `ESTIMATE_MS.interaction.throttled`, 4,000 ms (`estimateMs`, `measure/screens.ts`).
  - Counted from #320: its `runEstimate(SCREENS, 3)` is 2,952,000 ms, within its 50-minute budget (3,000,000). This press makes 2,956,000, still within 50, so `measure.yml` stays at #320's budget 50 and timeout 64.
  - On main alone it would be 2,932,000 against 49 minutes (2,940,000): it fits, with 8 s to spare.
  - So the PR must come after #320, for the docs and the flight reader it shares, and its estimate is counted from #320's numbers. The existing budget test in `screens.test.ts` must stay green.

**Before:** commit 1 alone, labelled, on the same day as the after, and not within 2 hours of Saturday's midnight in Israel. The answers are next week's, relative to the run's moment.
- **Gate:** at 300, `availability` must show `flightDecoded` of at least 2.4 MB and `markupDecoded` between 1.2 and 1.45 MB. Otherwise the week's data differs (a week with no answers, say): stop and re-plan.

**After:** the last code commit (6), labelled again (section 8 says when).
- **Gate:** if availability at 300 is above 1.6 MB opened, or the flight above 1.1 MB, or elements above 5,500, stop and re-read before writing the docs.

| availability, scheduler, 300, at 820 | Before (run 47561935371) | After (expected) |
|---|---|---|
| documentDecoded (opened) | 4.5 MB | **about 1.43 MB (1.37–1.48)** |
| flightDecoded | 2.8 MB | about 0.97 MB |
| markupDecoded | 1.3 MB | about 0.32 MB |
| documentSent (gzip) | 305 KB | about 255–280 KB. The rows compressed about 55:1, so the gain is in what the phone opens |
| domNodes | 22,274 | **about 4,500 (4,400–4,700)** |
| hiddenNodes | 18,736 | about 3,200 at 390 and 820, about 1,900 plus the frame's at 1440 |
| jsSent | – | +3–8 KB: the view's code moves to the browser |
| Ready on the slowed phone | 5.8 s | lower, but not promised: the server's reads are untouched |
| The answers press (phone) | – | new: read it. It draws 230 answers, about 8,900 elements. Past about 1 s, it feeds section 10, item 2 |

**The arithmetic behind the after**

The page's own markup, using the measured per-row figures, with 40 drawn per list:

| Part | Arithmetic | After (B) |
|---|---|---|
| Header, wrappers | unchanged | 2,800 |
| Hero | unchanged, its 299 spans kept | 22,311 |
| Who hasn't sent | 29 ≤ 41, drawn whole: 42,014 + 29 × 54 (row ids) | 43,580 |
| Answers list | 520,038 − 230 × 1,925 + 750 (the button) + 40 × 54 | 80,198 |
| Week table | 726,141 − 230 × 2,511 + 750 + 69 × 54 | 153,087 |
| **Markup** | | **301,976** (from 1,313,304) |

The table draws 29 + 40 = 69 rows: `firstShownOfBoth` gives it as many as the two lists draw.

The page's own flight, escaped:
- the pack, about 49,000 (±10%);
- the header and RemindButton, 549;
- client references (PageBody, PageHeader, RemindButton, TeamAnswers and their chunk lists), about 1,000;
- wrappers, about 250.
- That is **about 50,800 B** (about 48,000 decoded), from 2,263,072.

Totals:
- **The page's own part:** 301,976 + 50,800 + about 500 of script wrappers = **about 353,300 B (0.34 MB)**, from 3,576,419.
- **Opened:** 1.09 (1.04–1.14) + 0.34 = **1.43 MB**.
- flightDecoded: 2.8 − 1.88 (1,973,881 B) + 0.046 = 0.97.
- markupDecoded: 301,976 B + about 28 KB of frame = 0.32.
- **By commit:**
  - commit 4 alone (the island, markup unchanged) gives 1,313,304 + 50,800 + 500 = 1.30 MB of page part, so about 2.4 MB opened;
  - commit 5 (the window) gives about 1.43 MB.

Elements of the page's own part:
- header 15, wrappers 3, hero 316;
- missing list 351, drawn whole;
- answers 10,416 − 230 × 38.6 + 3 = 1,541;
- table 10,674 − 230 × 37.9 + 3 = 1,960.
- That is **4,186**, plus the frame and push scripts, 229–499. **About 4,500.**

Hidden at 820:
- the table, 1,960;
- the AvatarStack, 7, and the header, 1;
- the day rows of the 40 drawn answers that the `display:contents` miscount still marks, 40 × 29.6 = about 1,180;
- the frame, about 74.
- That is about 3,200. The before and after hidden numbers are not comparable one to one: say so in the docs.

**At 30** (26 sent, 3 missing, 142 ranges): **no window.** Every list holds 41 or fewer.
- Markup: 129,255 → about 132,400 B (58 row ids of 54 B).
- Flight: 218,055 → about 6,700 B escaped (the pack about 4,850).
- The page's part: 347,353 → about 139,600 B.
- **Opened 1.4 → about 1.20 MB. Elements stay about 2,300:** the same rows are drawn.

The numbers go in the PR description and in the new `docs/measure.md` section, with both run ids and the day.

## 8. Commits, in order

**1. The plan file alone** (`docs/agent/plans/heavy-availability-plan.md`).
- No size changes. It names only class tokens that already exist on main, because Tailwind scans `.md` files.
- Push it alone and open the PR as a draft.
- Add the `measure` label: this is the same-day "before". Note the run's id.

**2. Domain.** `daysWithHours`, with `teamAvailability` on it, and `first-shown.ts` (`firstShown`, `firstShownOfBoth`), with their tests.

**3. The pack.** `team-answers-pack.ts` and its test, on the five existing twin states, the edge fixture and the generated 300. Nothing uses it yet.

**4. Everyone drawn from one copy (nothing visible).**
- `team-answers.tsx`, moved verbatim with the edits in 3.4, and its test.
- `team-availability-view.tsx`.
- The e2e flight checks and React's errors in `team-availability.spec.ts`, the class-string check in `design.spec.ts`, and `e2e/flight.ts` if needed.
- Run the one-time byte-identical check and note its result.

**5. The window (visible).**
- `FIRST_SHOWN`, `useShowRest`, `ShowRest`, `rowTarget`, the table's `firstShownOfBoth` and its labels, and `data-team-row`.
- The three message keys.
- The twin's `crowd.ts` and `?state=many`, and `many` in the pack test.
- The component tests, and the `design.spec.ts` test and page.
- This is the only visible commit, and it can be reverted alone.

**6. Measuring the press.** The `answers` interaction, its words and its pin.
- Commits 2–6 can be pushed while the "before" runs. A push never starts the measuring, and the run measures the commit its label event named (`MEASURE_COMMIT`).
- Label again only after **all four jobs** of commit 1's run have finished: screens and clock, at 30 and at 300.
  - The concurrency group is `measure-<ref>-true` with cancel-in-progress, so labelling earlier cancels the "before".
  - Wait with `tooling/agent/ci/wait-jobs.sh` or `wait-many.sh`, started in the background only.
  - First note the before run's availability numbers at 30 and 300, and check the before gate.
- Then remove the `measure` label and add it again: this is the "after".
- Don't merge main between the before and the after, so only this PR's code lies between them. On main's 49 minutes the after's estimate is 2,932,000 ms, which fits. Merge main (with #320) once the after has run, then run `pnpm check`.

**7. Docs, after reading the run.**
- `docs/measure.md`;
- the f3 plan's list (item 3 built);
- the HANDOFF section 6 table and its item;
- ROADMAP item 82;
- `docs/agent/LOG.md`;
- the decisions page, with section 10 and the screenshots.

Every commit passes `pnpm check`. Commits 4–6 also pass `pnpm build`. Each message ends with the attribution line.

## 9. Risks

1. **The visible change is Orel's call.** A manager of a big team could miss that more people wait behind the press.
   - The counts are in the hero, its chip, the section header and each button.
   - The window is one constant, and reverting commit 5 removes it.
   - The pilot never sees it, so his call can wait for the first business over 41.
2. **The press draws about 230 answers at once on a phone,** about 8,900 elements.
   - The transition shows the busy button at once, but the commit itself blocks.
   - The new interaction measures it. Today the same work is paid on every load, by everyone.
   - Fallbacks: 40 more per press, or the lighter rows (section 10, item 2).
3. **One state per shape.** After a press, the other shape keeps its window. That is chosen so the hidden table never doubles the press's cost. Past 41 who haven't sent, the table draws as many rows as the lists but not the same people; data and wording of every drawn row are the same.
4. **Focus at the press** relies on three things: ShowRest being its own component, the hidden shape's copy of a row having no box, and new rows being drawn where the button was (`firstShownOfBoth` for the table). The e2e at three widths checks the focused row is in view.
5. **Hydration of the island.** It renders only from the pack.
   - The moments are worked out on the server. There is no Intl time zone, Date or width in the browser.
   - Nothing in the e2e listened for React's errors before; the new tests do (section 6).
6. **The words' source moves** to the client `WordingProvider`.
   - It is the same merge of `currentWording()`. Check once on the local stack with a business that renamed a role word.
   - When F8 trims the client's messages per route, this route must keep `app.availability.*`, `app.team.roles` and `app.team.noName`.
7. **The pack must be exact.**
   - It is guarded by the round trip over the twin's states and the edge fixture, by the component tests, and by the one-time byte-identical HTML.
   - It never throws on data the database may hold. It throws only on an unknown role (an enum) or a malformed pack.
8. **The pack carries all 299 people** although 69 are drawn: about 49 KB opened. That is the price of a press with no request.
9. **The bytes are estimates,** within about ±0.1 MB.
   - The floor is rounded from 4.5 MB, and the pack is modelled.
   - Names longer than the seed's, photos, notes and split days add to the pack.
10. **Week drift.** The before and after must be on the same day, within the same Israel week. The before gate catches a week with no answers.
11. **Merge order, conflicts and time.**
    - This PR overlaps #320 in `measure/screens.ts`, `words.ts`, `screens.test.ts`, `docs/measure.md`, HANDOFF section 6, the f3 plan, ROADMAP 82 and LOG, and in the e2e flight reader. Merge it after #320.
    - Resolve overlaps that are docs only locally, run `pnpm check`, then merge.
    - After #320 the press leaves 44 s of the 50-minute budget. If another PR adds time first, drop the interaction or raise the budget.
12. **Tailwind scans `.md` files.** This plan names only class tokens that already exist on main.
13. **Two issues were found and left alone,** because each would change the screen (section 10, item 4).

## 10. Defaults to put to Orel (decisions page, in plain words)

1. **A list longer than 41 people shows its first 40, and the rest are one press away.**
   - This applies to who hasn't sent, the answers, and the desktop table. The table shows as many as the phone's two lists, everyone who hasn't sent first.
   - Businesses with up to 41 people in a list see no change: every pilot business and the demo.
   - An opened list stays open while the screen is kept for going back.
   - The alternatives: 20, which is lighter at 300 (1.31 MB) but makes businesses of 25–40 press every week; 5, as the team's hours card shows its waiting entries; or everything, as today, which is 4.5 MB and about 60,000 px on a phone at 300.
2. **The press shows all the rest at once.** If the measured press is slow on the phone, there are two alternatives:
   - 40 more on each press;
   - lighter answer rows: no wrapper per day and one piece of text per range. At 300 the press would draw about 2,700 fewer elements on a phone, the page would load with about 700 fewer, and nothing on screen would change.
3. **Everyone is drawn from one compact copy. Nothing else on screen changes.** The phone and tablet list and the desktop table both stay.
4. **Found, not changed. Each could be its own small PR.**
   - **The hero's progress bar draws nothing for a big team:** past about 80 people owing on a phone, and about 265 on a desktop. Suggested: up to 40 people, a segment each as today; past that, one bar filled to the share who sent.
   - **The desktop table shows initials even for people with a photo.** The list shows their photos.
5. **The measuring takes one more press, on the phone:** about 4 seconds. Its budget stays at #320's 50 minutes.
6. **Next steps, in order:**
   - the team screen and the console with this pattern (steps 4 and 5);
   - the messages floor (F8): about −0.45 MB on every screen, which takes this one just under 1.0 MB;
   - a name search on this screen, if big teams need to find one person's answer.

## 11. What the critic's read changed

All five problems were checked in the code and found real.

1. **The window would have changed the screen for the pilot.** The pilot's businesses have 20–40 people (`docs/HANDOFF.md:40`), so with 20 a business of about 24 or more would press on the answers and the table every week, while the draft said the pilot looked unchanged. Fix: `FIRST_SHOWN` is 40, so every list of up to 41 draws whole and the pilot never sees the press. The numbers at 300 move from 1.31 to 1.43 MB and from about 2,800 to about 4,500 elements, still "fine" for elements (sections 1, 3.0, 3.4, 4, 7 and 10). Both choices go to Orel.
2. **On the desktop, the press put the focus out of view.** With each group windowed on its own, the first newly drawn row was the 21st not-sent person, about 1,600 px above the button, and `focusWhenGone` focuses with `preventScroll: true` (`packages/ui/focus-after.ts`). Fix: `firstShownOfBoth` windows the table over its own order, as many rows as the two lists draw, so new rows always start where the button was. Its button says what it adds, and names how many of those haven't sent when they are among them. The e2e checks the focused row `toBeInViewport()` (sections 3.2, 3.4, 3.6 and 6).
3. **No e2e listened for React's errors, and none checks touch targets.** `expectCleanPage` in both specs runs axe and the overflow check only, and `e2e/test.ts` adds no listener. Fix: the new tests collect page and console errors (none at all on the twin, none of React's on the real stack) and measure the new buttons' 44 px. The claims are gone from the plan. Step 2's plan (#320) makes the same claim about its checked pages; tell its session.
4. **Yoav's phone appears twice on main as E.164, not 5 times.** The other three copies are the display form `050-000-0004`. Fix: the e2e expects 2 and 3 on main, and 1 and 0 after (section 6).
5. **The pack's test named `many` two commits before it exists.** Fix: commit 3 covers the five existing states, the edge fixture and the generated 300; commit 5 adds `many` with `crowd.ts`.

Also corrected while checking:
- The twin's crowd is 80, not 47, so `?state=many` (43 missing, 44 sent) shows all three windows at 40. `staff` alone gives only 56 new name pairs, so the names pair the ten twin people's first and family names (90 pairs).
- The answers' button is reached with `.focus()` in the e2e, not by Tabbing past 40 call links.
- At 30 the window never shows, so the 30 measuring's elements stay about 2,300.
- The measuring time is counted from #320's 2,952,000 ms and 50 minutes, and main is not merged between the before and the after.
- The lighter rows' saving was understated: about 116 B and 3 elements a day, so about 27 KB and 700 elements at load with 40 drawn, and about 2,700 elements of the phone's press (sections 3.0 and 10).
- The plan's class tokens were checked with Tailwind's own scanner (`@tailwindcss/oxide` 4.3.5) against every tracked file: none is new, so commit 1 adds no CSS.
