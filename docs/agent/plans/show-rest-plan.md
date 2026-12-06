# The heavy pages, a follow-up: one shared "show the rest" press

Written 2026-12-06 in a live session, from a reading of the code at `origin/main` `86774894` (#325). Orel chose this order for the night of 6 December 2026 (issue #1): this is the second of three small follow-ups of the heavy pages. The F3 plan lists it: "one shared press for the rest (`ShowRest`, its busy check and `useShowRest`, written again in each of steps 2 to 5) in `packages/ui`" (`docs/agent/plans/f3-pay-pack-plan.md`, "Follow-ups of steps 2 to 5"). Default 5 of step 5 told Orel the same: "One copy of the press and of its busy check for steps 2 to 5 is a follow-up of the same kind" (`heavy-console-plan.md`, section 10).

It follows the plans of steps 2 to 5: `heavy-clock-team-plan.md` (#320), `heavy-availability-plan.md` (#322), `heavy-team-plan.md` (#324), `heavy-console-plan.md` (#325).

- Worktree: `C:/Users/Suyfoo/Desktop/Projects/ConceptAppV2/.claude/worktrees/show-rest`.
- Branch: `chat/show-rest`, from `origin/main` `86774894`.
- One PR. Nothing a person sees, hears or measures changes.

**Before you start**
- Read CLAUDE.md, AGENTS.md, and `docs/HANDOFF.md` sections 5 and 6. The stack is Next 16 with cacheComponents, React 19 with the React Compiler on.
- Read `packages/ui/README.md` ("For a screen reader and the keyboard") and two neighbours: `packages/ui/undo-row.tsx` (words from the caller, `focusAfter`) and `packages/ui/use-focus-after.ts`.
- If `origin/main` moved past `86774894`, merge it first. The night's other follow-ups may touch `team-people.tsx` or `business-people.tsx` (the hidden form fields are one of them). Whichever of two overlapping PRs merges second merges main into its branch first.
- Stage files by name, never with `git add -A`. Local Node is 20.11: put the portable Node 22 first on PATH and run pnpm through corepack. Run `pnpm check` unpiped, and push in a separate step.

Units: 1 KB = 1024 B and 1 MB = 1024² B, as in `measure/budgets.ts`.

## 1. Goal

Steps 2 to 5 each wrote their own "show the rest" press and their own window over a long list. They are four copies of one thing: a Button that stays focusable while busy (`aria-disabled` and `aria-busy`, never `disabled`), a Spinner, a guard against a second press, `useFocusWhenGone`, and a `useState` plus `useTransition` window, three of them with a rule for drawing at once while a server action is on its way. The busy check for an invite link is written twice.

This PR puts the press and its window in `packages/ui` once:
- `ShowRest`, the press;
- `useShowRest`, the window, with an `atOnce` option;
- `drawTheRest`, the window's rule, exported for its test.

Each screen keeps a `ShowRest` of its own, now a few lines: its mark, its words, where the focus goes, where it sits. The busy check of the two screens that make invite links becomes one copy in `app/invite-share.tsx`. The press gets its entry on `/design` and in CLAUDE.md's list, as CLAUDE.md asks of a new `packages/ui` component.

The limits:
- **every screen's HTML byte-identical**, idle and busy: the `data-*-more` marks, the classes, the words, the aria, and the order of the attributes;
- **the focus goes where it went**, on every screen and in every shape;
- **the busy state and the draw at once stay**: `aria-disabled` and `aria-busy`, never `disabled`; at once while an approval (clock team) or an invite link (team, console) is on its way, never on availability;
- **the layer rules hold**: `packages/ui` imports only `@domain`. Everything that knows a screen (its marks, its words, the invite link's busy form) stays in `app/` and reaches the press and the hook as a prop or an option.

## 2. The four copies and their differences

The HTML in this table was rendered with `renderToString` in a scratch run against this worktree (nothing in the worktree changed).

| | Step 2: clock team | Step 3: availability | Step 4: team | Step 5: console |
|---|---|---|---|---|
| The press | `confirm-card.tsx:229-274` | `team-answers.tsx:565-612` | `team-people.tsx:821-874` | `business-people.tsx:276-322` |
| The window | inline, `confirm-card.tsx:109-120`: `useState(all)`, `useTransition`, and `!all && waiting.length > FIRST_SHOWN + 1` by hand | `useShowRest` at `team-answers.tsx:64-68`, untyped | `useShowRest` at `team-people.tsx:89-105`, typed `ShowRestState` (82) | `useShowRest` at `business-people.tsx:56-67`, untyped |
| How many drawn | `FIRST_SHOWN = 5`, not exported (31-32) | 40, `firstShown` / `firstShownOfBoth` | 40, `firstShown` | 40, `firstShown` |
| Windows | 1, in ConfirmCard | 3, one per component (243, 350, 451) | 4, all in TeamPeople (223-228), because the lists' unkeyed siblings swap | 2, in BusinessPeople (197-198) |
| Drawn at once when | `pending`, the card's own approvals (73, 216-217) | never | `linkOnItsWay(document)` (78-79, 101-102) | `linkOnItsWay(document)`, copied (44-45, 63-64) |
| Wrapper | ShowRest's own `div` with the hairline (257) | ShowRest's own `div` with the hairline (595) | lists: none, a direct child of the `section` (420-429, 533-542); table: the caller's `tr > td colSpan={columns}` (749-765 in `FileShown`, 792-804) | list: the caller's `li` with the hairline (219); table: the caller's `tr > td colSpan={5}` (256-257) |
| Variant | ghost | ghost | secondary | ghost |
| Width | `w-full` written in | `w-full` written in | `className`: `"w-full"` in the lists, none in the table | `w-full` written in |
| Mark | `data-confirm-more=""` | `data-team-more` = missing, sent, everyone | `data-team-more` = invites, members | `data-people-more` = list, table |
| Words | its own: `useTranslations("app.clock.team")`, `confirm.showRest` | `label` from the caller | `label` from the caller | `label` from the caller |
| Focus | `afterShowRest(ids, 5)` (`next-approval.ts:37-40`) | `[rowTarget(firstHidden)]` | `behind.map(rowTarget)` | `[target()]`, an Element by position |
| Its test renders it | in a provider (`confirm-card.test.ts:155-175`) | bare (`team-answers.test.ts:484-504`) | bare (`team-people.test.ts:558-587`) | bare (`business-people.test.ts:444-467`) |

**The same in all four:**
- `useRef<HTMLButtonElement>`, then `useFocusWhenGone(button, …)`;
- `<Button ref variant className data-* aria-disabled={showing || undefined} aria-busy={showing || undefined} onClick={() => { if (!showing) onShow(); }}>`, never `loading`, never `disabled`;
- children `{showing ? <Spinner /> : null}` then the words, which are the last child before `</button>`;
- no `aria-expanded`; Button's md size, `min-h-11 px-5 py-2 text-base` (`button.tsx:30`).

**The attribute order in the HTML is `type`, `class`, [`aria-busy`], `data-*`, [`aria-disabled`].** Button writes `type`, `className`, `disabled` and `aria-busy={loading || undefined}` before `{...props}` (`button.tsx:68-74`). The caller's `aria-busy` overrides the value but keeps Button's slot, and the caller's `data-*` comes before its `aria-disabled`. The shared press must pass them in that order.

## 3. The design

### 3.1 New: `packages/ui/show-rest.tsx` (`"use client"`)

One module with the press and its window, as `@ui/captcha` holds `CaptchaBox` and `useCaptcha`. It imports `react`, `./button`, `./spinner`, `./use-focus-after` and the type `FocusCandidate` from `./focus-after`, nothing else. It has no words of its own and no Hebrew.

```tsx
"use client";

import { useRef, useState, useTransition } from "react";
import { Button } from "./button";
import type { FocusCandidate } from "./focus-after";
import { Spinner } from "./spinner";
import { useFocusWhenGone } from "./use-focus-after";

/** The hairline row the press sits in under a card's rows: from `start-4`, as the rows' own. */
const PRESS_ROW =
  "relative px-4 pt-2 pb-3 before:absolute before:start-4 before:end-0 before:top-0 before:h-px before:bg-line";

export type ShowRestProps = {
  /** What a press draws, with how many: the screen's words, the press's only text. */
  label: string;
  /**
   * Drawing the rest: busy (`aria-busy`, its spinner) and dimmed, while it
   * keeps the focus (`aria-disabled`, never `disabled`, which would drop
   * the focus to the page). A press meanwhile does nothing.
   */
  showing: boolean;
  /** The press: the screen's window opens (`useShowRest`'s `show`). */
  onShow: () => void;
  /**
   * Where the focus goes when the press goes while it holds it, in order:
   * the first row it drew; the page's title after them. Read once it is
   * gone (`useFocusWhenGone`).
   */
  focusAfter: () => readonly FocusCandidate[];
  /**
   * In a row of its own, with the rows' hairline above it: a `div` under a
   * list or a table inside its card, an `li` as an item of the list.
   * Without it, the press alone: in a table's cell, or under a card.
   */
  row?: "div" | "li";
  /** `ghost` inside a card (the default), `secondary` on the page under one. */
  variant?: "ghost" | "secondary";
  /** The press's own classes, Button's: `w-full` to fill its row or card. */
  className?: string;
} & {
  /** Marks on the button, where a screen's checks and the measuring find it (`data-team-more`). */
  [mark: `data-${string}`]: string | undefined;
};

/**
 * The press under a long list's first rows that draws the rest, with how
 * many. A part of its own, so it watches the focus from whenever it
 * appears. Nothing folds again, so no `aria-expanded`.
 */
export function ShowRest({
  label,
  showing,
  onShow,
  focusAfter,
  row,
  variant = "ghost",
  className,
  ...marks
}: ShowRestProps) {
  const button = useRef<HTMLButtonElement>(null);
  useFocusWhenGone(button, focusAfter);
  const press = (
    <Button
      ref={button}
      variant={variant}
      className={className}
      {...marks}
      aria-disabled={showing || undefined}
      aria-busy={showing || undefined}
      onClick={() => {
        if (!showing) onShow();
      }}
    >
      {showing ? <Spinner /> : null}
      {label}
    </Button>
  );
  if (row === "li") return <li className={PRESS_ROW}>{press}</li>;
  if (row === "div") return <div className={PRESS_ROW}>{press}</div>;
  return press;
}

/** A long list's window: whether it is open, whether it is drawing the rest, and its press. */
export type ShowRestState = { open: boolean; showing: boolean; show: () => void };

export type ShowRestOptions = {
  /**
   * Asked as the press comes: true draws the rest at once, outside a
   * transition. For a screen whose server action may be on its way: a
   * transition started then joins the action's lane and waits for its
   * answer.
   */
  atOnce?: () => boolean;
};

/**
 * The window's rule: the rest drawn in a transition, so the press says it
 * is busy within a frame however many are behind it; at once while
 * `atOnce()` says so. Exported for its test.
 */
export function drawTheRest(
  draw: () => void,
  start: (draw: () => void) => void,
  atOnce?: () => boolean,
): void {
  if (atOnce?.()) draw();
  else start(draw);
}

/**
 * A long list's window: closed until pressed, then open for as long as the
 * screen is kept; busy while the rest are drawn. A screen with two shapes
 * holds one per shape, so a press on a phone never draws the table its
 * width hides.
 */
export function useShowRest({ atOnce }: ShowRestOptions = {}): ShowRestState {
  const [open, setOpen] = useState(false);
  const [showing, start] = useTransition();
  return {
    open,
    showing,
    show: () => drawTheRest(() => setOpen(true), start, atOnce),
  };
}
```

- `ShowRest` adds no component around Button and no element of its own beyond the `row` wrapper. Its JSX passes `ref`, `variant`, `className`, the marks, `aria-disabled`, `aria-busy` and `onClick` in the copies' order, so Button's `<button>` gets the same attributes in the same order.
- `show` is a plain function made each drawing, as in all three hooks today, with no `useCallback` and no ref. So `atOnce` is the one from the last drawing, and clock team's `() => pending` reads the `pending` of the drawing the press came from, as its inline `if (pending)` does today (`confirm-card.tsx:216`).
- `marks` is typed like PersonRow's (`person-row.tsx:93-98`), the one precedent in `packages/ui` for `data-*` from the caller.
- The `PRESS_ROW` class is byte-identical to the copies' (`confirm-card.tsx:257`, `team-answers.tsx:595`, `business-people.tsx:219`). Its tokens are logical (`start-4`, `end-0`), its colour a token (`bg-line`), and Button md is 44 px (`min-h-11`).

### 3.2 How each difference is carried

| Difference | Carried by | Values |
|---|---|---|
| The hairline wrapper | `row` | step 2 `"div"`, step 3 `"div"`, step 5's list `"li"`; none for step 4 and both tables |
| A table's row | the caller, unchanged | step 4's `tr > td colSpan={columns}` (in `FileShown` for the invites), step 5's `tr > td colSpan={5}` |
| Variant | `variant` | `"secondary"` on step 4; the default `"ghost"` elsewhere |
| Width | `className` | `"w-full"` everywhere except step 4's two table presses, which pass none, as today |
| The mark | a `data-*` prop | `data-confirm-more=""`, `data-team-more={which}`, `data-people-more={which}` |
| The words | `label` | step 2's ShowRest still reads `confirm.showRest` itself and passes the result |
| The focus | `focusAfter` | `afterShowRest(ids, 5)`, `[rowTarget(firstHidden)]`, `behind.map(rowTarget)`, `[target()]` |
| Drawn at once | `useShowRest({ atOnce })` | `() => pending` (step 2), none (step 3), `atOnceWhileLink` (steps 4 and 5, section 3.4) |
| Where the windows live | the caller, unchanged | step 4's four stay in TeamPeople |
| How many drawn | the caller, unchanged | `firstShown` / `firstShownOfBoth`; step 2's hand-made window becomes `firstShown(waiting, rest.open, 5)`, the same rule |

**Each screen keeps an exported `ShowRest` with its props unchanged.** It is now one `<ShowRestPress … />` (the shared press, imported as `ShowRest as ShowRestPress`), with only what is the screen's own. What it draws on its own is unchanged too, but for one form: step 5's `ShowRest({ which: "list" })` now draws its own `li` around the button (`row="li"`), which the call site drew before. On the screen the `li` is the same element in the same slot, so BusinessPeople's HTML doesn't change (section 4, item 3). Three reasons:
- the call sites keep their prop names, and step 4's four don't repeat its mark, variant and focus mapping each. There are ten (1 + 3 + 4 + 2). Eight don't change at all: steps 3 and 4, and step 5's table. Two do:
  - step 2's passes new values from the shared window: `count={w.hidden}`, `showing={rest.showing}` and `onShow={rest.show}`, under `w.firstHidden`. Its inline `onShow` with the `if (pending)` rule goes, and the rule moves to `useShowRest({ atOnce: () => pending })`;
  - step 5's list loses its `li`, which the press draws now;
- the callers' unit tests that render their `ShowRest` (busy, idle, bare or in a provider) stay unchanged. The one exception is the console's busy test (`business-people.test.ts:444-467`), which gains a check on what the part now draws (section 6);
- the two source checks keep their literals: `data-team-more={which}` and the `label={t("team.members.showRest", …)}` lines in `team-people.tsx` (`measure/agree.test.ts:857-866`).

### 3.3 The callers (commit 3)

**`app/(app)/clock/team/confirm-card.tsx`**
- Imports: `Spinner` goes; `firstShown` from `@domain/first-shown`, and `ShowRest as ShowRestPress` and `useShowRest` from `@ui/show-rest`, come in. `Button`, `useFocusWhenGone`, `useRef`, `useState` and `useTransition` stay (WaitingEntry, the approvals).
- Lines 109-120 become:

```tsx
  // Every entry drawn once "show the rest" was pressed, kept with the card.
  // Drawn in a transition, so the press says it is busy within a frame
  // however many are behind it. But one started while an approval is on its
  // way would wait for that approval, the server's answer and all (React
  // puts it in the action's lane): then they are drawn at once, outside one.
  const rest = useShowRest({ atOnce: () => pending });
  // The five oldest, the rest behind the press; a single entry left over is
  // drawn, never put behind a press that takes its place (`firstShown`).
  const w = firstShown(waiting, rest.open, FIRST_SHOWN);
```

- `shown.map(` at 182 becomes `w.shown.map(`. Lines 204-220 become:

```tsx
          {w.firstHidden ? (
            <ShowRest
              count={w.hidden}
              ids={ids}
              showing={rest.showing}
              onShow={rest.show}
            />
          ) : null}
```

- `firstShown(waiting, open, 5)` is the hand-made window exactly: everything when open or when `waiting.length <= 6`, else `waiting.slice(0, 5)`, `hidden = waiting.length - 5` and `firstHidden = waiting[5]` (`first-shown.ts:12-25`). `confirm-card.test.ts:138-153` pins 7, 6 and 5.
- `ShowRest` (229-274) keeps its props and its test, and becomes:

```tsx
/**
 * The press under the five oldest that draws the rest, with how many: the
 * shared press (`@ui/show-rest`), busy while it draws and keeping the focus.
 * Gone with the focus in it, the focus goes on to the first entry it drew,
 * where it was; gone because a list read again left too few to put any
 * behind it, to whichever entry now stands where it was (`afterShowRest`).
 * Exported for its test.
 */
export function ShowRest({ count, ids, showing, onShow }: { /* as today */ }) {
  const t = useTranslations("app.clock.team");
  return (
    <ShowRestPress
      row="div"
      className="w-full"
      data-confirm-more=""
      label={t("confirm.showRest", { count })}
      focusAfter={() => afterShowRest(ids, FIRST_SHOWN)}
      showing={showing}
      onShow={onShow}
    />
  );
}
```

**`app/(app)/schedule/availability/team/team-answers.tsx`**
- Imports: `Button`, `Spinner`, `useFocusWhenGone`, `useRef`, `useState` and `useTransition` go (only the copy used them); `ShowRest as ShowRestPress` and `useShowRest` from `@ui/show-rest` come in. `react` keeps `type ReactNode` and `useMemo`.
- The local `useShowRest` (59-68) goes. The three calls (243, 350, 451) stay word for word: `useShowRest()` with no option, so always a transition.
- `ShowRest` (565-612) keeps its props and doc (shortened to what is its own), and becomes:

```tsx
export function ShowRest({ which, label, firstHidden, showing, onShow }: { /* as today */ }) {
  return (
    <ShowRestPress
      row="div"
      className="w-full"
      data-team-more={which}
      label={label}
      focusAfter={() => [rowTarget(firstHidden)]}
      showing={showing}
      onShow={onShow}
    />
  );
}
```

- The three call sites (274-282, 415-423, 533-551) don't change.

**`app/(app)/team/team-people.tsx`**
- Imports: `Button`, `Spinner`, `useFocusWhenGone`, `useRef`, `useState` and `useTransition` go; `ShowRest as ShowRestPress`, `type ShowRestState` and `useShowRest` from `@ui/show-rest` come in; `atOnceWhileLink` joins the `@/app/invite-share` import (`import { atOnceWhileLink, type InviteShareSetup } from "@/app/invite-share";`).
- `linkOnItsWay` (73-79), `type ShowRestState` (81-82) and the local `useShowRest` (84-105) go.
- TeamPeople's four windows (223-228) become:

```tsx
  const rest = {
    listInvites: useShowRest(atOnceWhileLink),
    listMembers: useShowRest(atOnceWhileLink),
    tableInvites: useShowRest(atOnceWhileLink),
    tableMembers: useShowRest(atOnceWhileLink),
  };
```

- Members, Invites and Everyone keep `rest: ShowRestState`, `invitesRest: ShowRestState` and `membersRest: ShowRestState`, now the shared type.
- `ShowRest` (821-874) keeps its props and the part of its doc about `behind` (`UnlessCancelled`, `usePendingHere`), and becomes:

```tsx
export function ShowRest({ which, label, behind, showing, onShow, className }: { /* as today */ }) {
  return (
    <ShowRestPress
      variant="secondary"
      className={className}
      data-team-more={which}
      label={label}
      focusAfter={() => behind.map(rowTarget)}
      showing={showing}
      onShow={onShow}
    />
  );
}
```

- The four call sites (420-429, 533-542, 749-765, 792-804) don't change. The list presses stay direct children of the `section`, which `e2e/design.spec.ts:3848` and 11196 need (`section > [data-team-more=…]`).
- No comment in this file may write `useShowRest(` (section 6, the source check).

**`app/(admin)/admin/businesses/[slug]/business-people.tsx`**
- Imports: `Button`, `Spinner`, `useFocusWhenGone`, `useState` and `useTransition` go; `useRef`, `cn` and `type FocusCandidate` stay; `ShowRest as ShowRestPress` and `useShowRest` from `@ui/show-rest` come in; `atOnceWhileLink` joins the `@/app/invite-share` import.
- `linkOnItsWay` (36-45) and the local `useShowRest` (47-67) go. Lines 197-198 become `useShowRest(atOnceWhileLink)` each. No comment in this file may write `useShowRest(` (section 6, the new source check).
- The list's call site (218-228) loses its `li`, which the press draws now (`row="li"`):

```tsx
        {inList.firstHidden ? (
          <ShowRest
            which="list"
            label={more(inList.hidden)}
            target={() => list.current?.children[FIRST_SHOWN]}
            showing={listRest.showing}
            onShow={listRest.show}
          />
        ) : null}
```

- The table's call site (255-267) doesn't change.
- `ShowRest` (276-322) keeps its props and becomes:

```tsx
export function ShowRest({ which, label, target, showing, onShow }: { /* as today */ }) {
  return (
    <ShowRestPress
      // In the list, an item of its own between the members and the
      // invites; in the table, the caller's row across the columns.
      row={which === "list" ? "li" : undefined}
      className="w-full"
      data-people-more={which}
      label={label}
      focusAfter={() => [target()]}
      showing={showing}
      onShow={onShow}
    />
  );
}
```

- The `li` in the `ul`'s second slot is the same element in the same slot. Only the component that draws it changes, so the invites' slot keeps its rows and every InviteLink's state when the press goes, as today.
- So `ShowRest({ which: "list" })` drawn alone now starts with `<li class="relative px-4 pt-2 pb-3 before:…"><button`, where on commit 1 it started with `<button`. The table form still starts with `<button`. Section 4, item 3, and section 6 say how each is checked.

### 3.4 The busy check, one copy: `app/invite-share.tsx` (commit 3)

`linkOnItsWay` is written twice, the same two lines (`team-people.tsx:78-79`, `business-people.tsx:44-45`). It moves to `app/invite-share.tsx`, which both screens already load through their link presses (`invite-link.tsx:14`, `send-links.tsx:22`, `resend-link.tsx:17`), so it brings no new chunk. It stays in `app/`: it knows that a busy press in a form is an invite link on its way.

```tsx
import type { ShowRestOptions } from "@ui/show-rest";

/**
 * Whether an invite's link is on its way from the page: the press of a form
 * whose `useActionState` holds it busy (Button's `loading` says
 * `aria-busy`): the console's InviteLink, the team's ResendLink and
 * SendLinkRow. A "show the rest" press is in no form, so its own busy never
 * counts. Exported for its tests.
 */
export const linkOnItsWay = (page: ParentNode) =>
  page.querySelector('form [aria-busy="true"]') !== null;

/**
 * `useShowRest`'s option on a screen that makes invite links (the team, a
 * business in the console): the rest drawn at once while a link is on its
 * way, as a transition started then would wait for that action, the
 * server's answer and all (React puts it in the action's lane).
 */
export const atOnceWhileLink: ShowRestOptions = {
  atOnce: () => linkOnItsWay(document),
};
```

- `invite-share.tsx` is `"use client"` and already exports a value beside its component (`clearOfTabBar`, line 45, imported by `send-links.tsx:22`). Only client files import the two new values, so `tooling/client-values.test.ts` has nothing to say.
- `document` is read only when the press comes, never while drawing, as today.

### 3.5 The gallery entry (commit 2)

**New: `app/design/gallery-show-rest.tsx`** (`"use client"`), in the manner of `gallery-undo.tsx`, exporting `GalleryShowRest`. It shows the press closed, busy and in a list, each form the screens use. Nothing is stored, and a reload starts closed.

```tsx
const PEOPLE = ["person1", "person2", "person3"] as const;
type Demo = "inside" | "under";
/** A person's row in one demo: where its press puts the focus. */
const personRow = (demo: Demo, key: string) =>
  `[data-gallery-person="${demo}-${key}"]`;

export function GalleryShowRest() {
  const t = useTranslations("design");
  const more = useTranslations("app.team.members");
  const inside = useShowRest();
  const under = useShowRest();
  const a = firstShown(PEOPLE, inside.open, 1);
  const b = firstShown(PEOPLE, under.open, 1);
  const rows = (demo: Demo, keys: readonly (typeof PEOPLE)[number][]) =>
    keys.map((key) => (
      <PersonRow
        key={key}
        data-gallery-person={`${demo}-${key}`}
        name={t(key)}
        title={t(key)}
        subtitle={t("sheetRole")}
      />
    ));
  const after = (demo: Demo) => () =>
    PEOPLE.slice(1).map((key) => personRow(demo, key));
  return (
    <div className="flex flex-col gap-3">
      {/* Inside its card, as an item of the list (the console's list). */}
      <PersonList aria-label={t("people")}>
        {rows("inside", a.shown)}
        {a.firstHidden ? (
          <ShowRest
            row="li"
            className="w-full"
            data-gallery-more="inside"
            label={more("showRest", { count: a.hidden })}
            focusAfter={after("inside")}
            showing={inside.showing}
            onShow={inside.show}
          />
        ) : null}
      </PersonList>
      {/* Under its card (the team's lists). */}
      <PersonList aria-label={t("people")}>{rows("under", b.shown)}</PersonList>
      {b.firstHidden ? (
        <ShowRest
          variant="secondary"
          className="w-full"
          data-gallery-more="under"
          label={more("showRest", { count: b.hidden })}
          focusAfter={after("under")}
          showing={under.showing}
          onShow={under.show}
        />
      ) : null}
      {/* Busy, as while it draws, in a card's row under a list (the team's
          hours, availability). */}
      <ListGroup>
        <ul aria-label={t("people")}>
          <PersonRow name={t("person1")} title={t("person1")} subtitle={t("sheetRole")} />
        </ul>
        <ShowRest
          row="div"
          className="w-full"
          data-gallery-more="busy"
          label={more("showRest", { count: 2 })}
          focusAfter={() => []}
          showing
          onShow={() => {}}
        />
      </ListGroup>
    </div>
  );
}
```

- **`firstShown(PEOPLE, open, 1)`** draws 1 of 3 and puts 2 behind the press ("הצגת עוד 2 אנשים" / "Show 2 more people"). Pressed, the press is busy for the transition, the other two are drawn, and the focus goes to the second person. The other demo keeps its own window.
- **The words** come from `app.team.members.showRest` (`he.json:1555`, `en.json:1555`) and the gallery's own `design.person1`–`person3`, `design.sheetRole` and `design.people`. The gallery switches he and en on the spot (`gallery.tsx:210-217`), so both languages show.
- **One new message**, the section's title: `design.showRest`, he "הצגת השאר", en "Show the rest", after `design.personRow`. Every screen carries all of `he.json` (F8, `i18n/request.ts`), so a key costs every screen its bytes: one short key, about 40 B, instead of a set of demo words.
- **`app/design/gallery.tsx`**: `import { GalleryShowRest } from "./gallery-show-rest";` beside `./gallery-undo` (line 98), and a section after `personRow` (899-921):

```tsx
        <Section title={t("showRest")}>
          <GalleryShowRest />
        </Section>
```

- **Every class is already in the app's source** (`flex flex-col gap-3`, and the components' own), so the stylesheet doesn't change (section 4).
- No Hebrew literal: the names and words come from the messages, and the keys (`person1`, `inside`) are ASCII.

### 3.6 Docs that go with the component (commit 2)

- **CLAUDE.md**, the "Built so far" list: after "PersonList," add "ShowRest with useShowRest (a long list's first rows and one press for the rest: busy while it draws with the focus kept, then the focus on the first row drawn),".
- **`packages/ui/README.md`**, "For a screen reader and the keyboard": a paragraph on `@ui/show-rest`:
  - the press is busy with `aria-disabled` and `aria-busy`, never `disabled`, so it keeps the focus; a press meanwhile does nothing;
  - gone holding the focus, it sends it where `focusAfter` says, else the page's title;
  - `row` gives it the rows' hairline row (`div` or `li`); `variant` and `className` give its look;
  - its words and marks come from the screen;
  - `useShowRest` draws the rest in a transition, or at once while `atOnce()` says so (an approval, or an invite link on its way);
  - one window per shape.

## 4. What changes on screen: nothing

No word, class, attribute, element or focus move changes on any screen. The only new thing anyone sees is the gallery's section on `/design`.

**How it is proven**
1. **The copies' trees, kept as a test** (`packages/ui/show-rest.test.ts`, section 6). The test writes the press as the four copies wrote it (Button with the mark, `aria-disabled`, `aria-busy`, the Spinner and the label, in the copies' wrapper). For each of the six forms, idle and busy, `renderToString` of `ShowRest` equals it byte for byte:
   - step 2, `div`, ghost, `w-full`, `data-confirm-more=""`;
   - step 3, `div`, ghost, `w-full`, `data-team-more="sent"`;
   - step 4's lists, bare, secondary, `w-full`, `data-team-more="members"`;
   - step 4's table, bare, secondary, no class;
   - step 5's list, `li`, ghost, `w-full`, `data-people-more="list"`;
   - step 5's table, bare, ghost, `w-full`, `data-people-more="table"`.
2. **The callers' tests, unchanged but for the few lines of section 6.** They pin the markup around each press, the words as its last child, the busy state, the focus candidates in order, step 4's windows in TeamPeople and, after this PR, that every window on `/team` and the console passes `atOnceWhileLink`.
3. **A one-time `renderToString` comparison**, not committed, in a scratch vitest run as steps 2 to 5 did. The four islands are rendered on commit 1 and on commit 3, into files, and compared with `cmp`. The states:
   - ConfirmCard with 8, 7, 6 and 5 waiting (`demoManyToConfirm`);
   - TeamAnswers on the twin's states and `many`;
   - TeamView with 42 members, and with 43 members and 43 invites;
   - BusinessPeople with 42 members and 2 invites, and the twin's `many`: the step 5 list press is compared here, inside the island, where its `li` is the same element in the same slot;
   - each screen's ShowRest, idle and busy, byte for byte, except step 5's list form. That one is known ahead to differ: on commit 3 it draws its own `li` (section 3.3). For it, commit 3's output must equal `<li class="relative px-4 pt-2 pb-3 before:absolute before:start-4 before:end-0 before:top-0 before:h-px before:bg-line">`, then commit 1's bare output (`"step5 list idle"` and `"step5 list busy"` in the scratch run start with `<button type="button" …`), then `</li>`. Any other difference is a bug.

   The result goes in commit 3's message.
4. **`<main>` byte for byte, in the browser.** Build commit 1 and commit 3 the local way (a build without env, `next start` on 3100, headless shell 1248). At 390, 820 and 1440, after hydration, take `main.outerHTML`:
   - `/design/shell/clock/team?waiting=many` (eight waiting) and `/design/shell/clock/team`;
   - `/design/shell/schedule/availability/team?state=many` and without the state;
   - `/design/shell/team?state=many` and without the state;
   - `/design/console/businesses/demo-restaurant?people=many` and without it.

   Take it once idle, and once after `focus()` on the visible press and Enter, when the rest are drawn and the first row drawn carries `tabindex="-1"` and `data-focus-landing`. Before and after must be equal with no normalising: no form or action moves in this PR. Any difference is a bug.
5. **The session's computed-style snapshot.** Use the script steps 1 to 5 used: about 75 properties per element, and per `::before` and `::after`, at 390, 820 and 1440. Run it over every `/design` page in `e2e/screens.spec.ts` and `e2e/design.spec.ts`'s `PAGES`, the four crowd states above among them. Expected: no difference, except on `/design` itself, where the new section moves what is under it.
6. **The stylesheet.** The CSS files of commit 1's and commit 3's builds have the same names (content hashes) and bytes. No class is added or lost: the hairline's tokens move from three app files to `packages/ui/show-rest.tsx`, which Tailwind scans (`app/globals.css:10-17` excludes only docs, e2e, measure, tooling, supabase, `.md` and tests).
7. **E2E at three widths in CI**, every existing test of the four presses unchanged (section 6), plus the gallery's.
8. **The measuring** (section 7): the same sizes and elements on every screen, within noise.

## 5. Scope

**Changed or added**
- New: `packages/ui/show-rest.tsx` and `packages/ui/show-rest.test.ts`; `app/design/gallery-show-rest.tsx`.
- Changed:
  - `confirm-card.tsx`, `team-answers.tsx`, `team-people.tsx`, `business-people.tsx` (section 3.3). Two of the ten call sites change with them: step 2's passes the shared window's values (`count={w.hidden}`, `showing={rest.showing}`, `onShow={rest.show}`, not its prop names), and step 5's list loses its `li`;
  - `app/invite-share.tsx` (`linkOnItsWay`, `atOnceWhileLink`);
  - `app/design/gallery.tsx` (one import, one section);
  - `messages/he.json` and `messages/en.json` (`design.showRest`);
  - `team-people.test.ts` (an import and the source check) and `business-people.test.ts` (an import, the busy test's start of each form, and a source check of its own);
  - `e2e/design.spec.ts` (the gallery's test);
  - CLAUDE.md and `packages/ui/README.md`; the docs of commit 4.

**Not touched**
- Eight of the ten call sites: steps 3 and 4 (3 + 4) and step 5's table. Every screen's markup, words, marks, row marks (`data-confirm-target`, `data-team-row`) and focus targets.
- `rowTarget` (written twice, `team-answers.tsx:56-57` and `team-people.tsx:70-71`) and `entryTarget` (`next-approval.ts:7-8`). Each builds its screen's own mark, with its own test. Moving them is no copy of the press, and nothing a person meets.
- `@domain/first-shown`, `Button`, `Spinner`, `focus-after.ts`, `use-focus-after.ts`, `PersonRow`, `PersonList`.
- Which presses draw at once. Clock team still checks only its own approvals, not StationsCard's transition on the same page (`stations-card.tsx:49-50`), and availability never draws at once (risk 6).
- The look of `/team`'s press (secondary, under the card; a pill as wide as its words in the table). It stays as it is (section 10).
- The hidden form fields on `/team` and the console (another follow-up), the messages floor (F8), `measure/` (no selector, screen or budget changes), `e2e/flight.ts`.

## 6. Tests

### Unit: `packages/ui/show-rest.test.ts` (commit 2)

It renders with `createElement` and `renderToString`, as `packages/**/*.test.ts` must (`vitest.config.mts`, node environment), with no `NextIntlClientProvider`: the press reads no messages. Labels are ASCII. It mocks:
- `./button` with `importOriginal`, to keep the props each Button was drawn with (as `undo-row.test.ts:24-38`);
- `./use-focus-after`, to keep the `(ref, candidates)` each press gave `useFocusWhenGone`.

The tests:
- **The six forms, idle and busy, equal the copies' trees byte for byte** (section 4, item 1). The copies' wrapper class is written in the test as a literal, so a change to `PRESS_ROW` fails here.
- **The attribute order**: the button starts with `/^<button type="button" class="[^"]*"( aria-busy="true")? data-[a-z-]+="[^"]*"( aria-disabled="true")?>/`.
- **Busy:**
  - `aria-disabled="true"` and `aria-busy="true"`, and no ` disabled=`;
  - `<svg viewBox="0 0 24 24" aria-hidden="true"` first;
  - the label right before `</button>`.
- **Idle:** no ` aria-busy=`, ` aria-disabled=` or `<svg`. Never `aria-expanded`.
- **Size and width:** `min-h-11` in every form; `w-full` only where `className` gives it.
- **The press:** the kept `onClick` calls `onShow` once when idle, and never when busy.
- **The focus:** one `useFocusWhenGone` per press, on a ref, with the caller's `focusAfter`. Calling it gives the caller's list.
- **Marks:** two `data-*` props both land on the button, before `aria-disabled`. Nothing else is drawn on the wrapper.
- **`drawTheRest`:**
  - with `atOnce` true, `draw` runs once and `start` never;
  - with `atOnce` false or absent, `start` runs once, with a function that calls `draw`;
  - `atOnce` is asked once per press and never before one.
- **`useShowRest`** drawn on the server, through a probe part: `open` and `showing` are false.

Tooling checks this file meets in `pnpm check`:
- `tooling/boundaries.test.ts`: `packages/ui` imports only `@domain`, here nothing outside itself and react;
- `tooling/hebrew-literals.ts`: no Hebrew in strings or JSX;
- `tooling/messages.test.ts`: he and en parity for `design.showRest`.

### The callers' tests (commit 3)

**Unchanged, and still green:**
- `confirm-card.test.ts`, all of it:
  - 96-99, nothing waiting;
  - 106-136, eight waiting: five drawn, the words as the button's last child, one `data-confirm-more`, no aria while idle, after `</ul>`;
  - 138-153, 7, 6 and 5 waiting;
  - 155-175, ShowRest busy in a provider.
- `next-approval.test.ts:62-85`.
- `team-answers.test.ts`, all of it:
  - 412-449, the press texts;
  - 451-482, `^<div class="[^"]*"><button[^>]*$` right after `</ul>` and `</table>`, `min-h-11`, `w-full`, no aria while idle;
  - 484-504, ShowRest busy, bare;
  - 506-595.
- `team-people.test.ts`, all but changes 1 and 2 below:
  - 398-556, presses after the rows, `<td colSpan="(\d+)"[^>]*><button`;
  - 558-587, ShowRest busy and idle, bare;
  - 594-621, the candidates in the order `[listInvites, listMembers, tableInvites, tableMembers]` through the mocked `@ui/use-focus-after`;
  - 623-721.
- `business-people.test.ts`, all but the changes below:
  - 344-377, the list's `li` at item 40, and the table's `^<td colSpan="5" class="[^"]*"><button`;
  - 379-399, the exact `li` and `td` strings;
  - 444-467, ShowRest busy for list and table, bare: its assertions stay, and it gains one (change 4 below);
  - 533-579, `linkOnItsWay` on a stand-in page.
- `packages/ui/person-row.test.ts`, `packages/domain/first-shown.test.ts`.
- `measure/agree.test.ts:857-866`, which still finds `data-team-more={which}` and both `label={t("team.members.showRest", …)}` lines in `team-people.tsx`. `measure/screens.test.ts` too.

**Changed, the assertions as they were plus what the move needs:**
1. `team-people.test.ts:60-62`: `linkOnItsWay` is imported from `@/app/invite-share`, not `./team-people`.
2. `team-people.test.ts:731-745`, the source check. Today the at-once rule sits inside team-people's own `useShowRest`, so all four windows get it by construction. After the move each call has to pass `atOnceWhileLink`, and a call without it would pass every unit test and every e2e (the held-link e2e runs only the console). So the check counts two things in `team-people.tsx`:
   - every call, `/useShowRest\(/g` (the local `function useShowRest(` is gone, so the lookbehind goes too): exactly 4 in the file, all 4 in TeamPeople, 0 in Members, Invites and Everyone;
   - the calls with the option, `/useShowRest\(atOnceWhileLink\)/g`: exactly 4 in the file and 4 in TeamPeople.

   So it still fails if a window moves into Members, Invites or Everyone, and now also if any of the four loses `atOnceWhileLink`. `ShowRestState` is still named in each of the three (743-745).
3. `business-people.test.ts:20-22`: `linkOnItsWay` is imported from `@/app/invite-share`.
4. `business-people.test.ts:444-467`, the busy test of the bare part: besides its assertions, the list form starts with `<li class="relative px-4 pt-2 pb-3 before:absolute before:start-4 before:end-0 before:top-0 before:h-px before:bg-line"><button` and the table form with `<button`. `pressElement` (302-308) cuts the `<button>` out with a regex, so without this the test would no longer say which form the part draws.
5. `business-people.test.ts`, a new source check beside it, in the manner of team-people's: `readFileSync(join(__dirname, "business-people.tsx"))` (with `node:fs` and `node:path` imported, as `team-people.test.ts:1-2`), then `/useShowRest\(/g` counts exactly 2 in the file, both in BusinessPeople, and `/useShowRest\(atOnceWhileLink\)/g` 2 as well. Until now the console's held-link e2e (`design.spec.ts:8044-8089`) was its only cover.

After the move, both screens' tests test the one `linkOnItsWay`. Both stay, as each says what its screen's forms look like. With changes 2 and 5, all six windows that should draw at once while a link is on its way are pinned to `atOnceWhileLink` in the source; `atOnceWhileLink` itself is the two lines of section 3.4, run by the console's held-link e2e.

**One check of the mock.** `team-people.test.ts:36-40` mocks `@ui/use-focus-after`. The shared press imports `./use-focus-after`, which resolves to the same file, so Vitest gives it the mock. If it didn't, 594-621 would fail (no candidates kept). That test is the proof.

### E2E

**New, `e2e/design.spec.ts`, beside "the gallery's undo row …" (3508), in the 390, 820 and 1440 projects: "the gallery's show-the-rest press draws the rest and gives the focus to the first it drew".** It collects `pageerror` and console errors and expects none. On `/design`:
- **The words:** `[data-gallery-more="inside"]` reads `heT("app.team.members.showRest", { count: 2 })` and is at least 44 px tall. One `[data-gallery-person^="inside-"]` row is drawn.
- **Keyboard:** `focus()` it and press Enter. The press goes, three rows are drawn, `[data-gallery-person="inside-person2"]` is focused and in the viewport, and the "under" demo still has its one row and its press.
- **Mouse:** a click on `[data-gallery-more="under"]` draws its three rows.
- **Busy:** `[data-gallery-more="busy"]` has `aria-busy="true"` and `aria-disabled="true"`, no `disabled`, and takes the focus. Enter changes nothing.
- **English:** after switching the gallery to English (as its other tests do), the busy press `[data-gallery-more="busy"]` reads `en.json`'s "Show 2 more people" (`app.team.members.showRest`, count 2). Not the inside press: the keyboard step pressed it away, and the language switch keeps the gallery's state (`gallery.tsx:210-217`: `<NextIntlClientProvider locale={lang} …><GalleryBody …/>`, no `key` on `lang`), so it is still gone. The busy press is always drawn and says the same words with the same count.
- **A reload starts closed:** after a reload, the gallery is in Hebrew again, and the inside and under presses are back with one row each.

`/design` is `PAGES[0]` (`design.spec.ts:39-40`), so axe and the overflow check run on the new section in light and dark (704-713).

**Unchanged, and still green at three widths:**
- the clean-page runs of the four crowd states (`design.spec.ts:105-107`, 161-163, 234-237; `screens.spec.ts:34-36`);
- availability, 2581-2726;
- team, 3826-~4005 and 11185-11224;
- clock team, 4897-5037, with the busy probe at 4985-5016 ({disabled: false, body: false}), and the at-once test at 5045-5115;
- the console, 7923-8037, with the busy probe at 7982-8022 ({disabled: false, busy: true, body: false}), and the held link at 8044-8089, which now runs through the shared `atOnceWhileLink` that `/team` uses too;
- `e2e/clock-code.spec.ts:676-679`.

### Checks before every push

- `pnpm check`, unpiped.
- `pnpm build` on commits 2 and 3. A new `"use client"` module and the gallery's import touch the build.
- `e2e/design.spec.ts` and `e2e/screens.spec.ts` locally on the twins: a build without env, `next start` on 3100, headless shell 1248.

## 7. The measuring

### Before and after

- **Before:** the run on commit 1 (this plan alone), with the label `measure`. Gate: the four screens at their sizes since steps 2 to 5 at 300, within the day's noise:
  - clock team about 1.6 MB and 6,503 elements;
  - availability about 1.4 MB and 4,651;
  - team about 1.4 MB and 3,317;
  - the console about 1.7 MB and 7,013.

  These are the after-runs of #320, #322, #324 and #325 in `docs/measure.md`. Clock team shows the month, so its size moves with the date. That is why before and after run on the same day.
- **After:** the run on commit 3, the same day. Gates:
  - every screen's `documentDecoded` within ±1 KB of the before run. The screens whose numbers depend on the hour the database was built are left out: today, pay, schedule and the activity log (`docs/measure.md`, step 5);
  - elements within ±3 on every screen;
  - the four screens' `jsSent` within ±2 KB, and every other screen's within ±1 KB;
  - the measured presses still found and counted: `clock.team.rest` (`measure/screens.ts:592`), `team.rest` (443) and availability's `answers`, with their selectors unchanged;
  - the writes run still presses the clock team's press until it is gone (`measure/writes.measure.ts:765`, `[data-confirm-more]`), and the agreement check still counts the team's members with the press (`measure/agree.ts:503`, `main [data-team-more="members"]`).

| At 30 and 300, every width | Before, expected | After, expected |
|---|---|---|
| Every screen, opened (`documentDecoded`) | as on main | **about +0.05 KB**: `design.showRest` in `he.json`, which every screen carries (F8) |
| The four screens, opened | as on main | about +0.05 to +0.3 KB: the message, and at most one more chunk in the island's chunk list in the flight and in the head's script tags |
| `<main>` markup | | **identical** (section 4) |
| Elements | | the same; +1 on the four if a chunk's script tag comes |
| `jsSent`, the four screens | team 345, availability 334, the console 275 KB (#324, #322, #325); clock team as the before says | each within ±1 KB: a few hundred bytes either way |
| `jsSent`, every other screen | | unchanged |
| Times | | not compared: the CPU check varied by 12 to 50% between the steps' runs |

### What moves

- **Each of the four islands' own JavaScript loses its copy:**
  - its ShowRest body (Button, Spinner, `useFocusWhenGone`, the guard and the hairline wrapper, with the React Compiler's cache for each);
  - three of them lose their `useShowRest`;
  - `/team` and the console lose `linkOnItsWay`.

  Each keeps a ShowRest of a few lines.
- **`packages/ui/show-rest.tsx` is one module in the build,** shared by the four routes and `/design`. The bundler decides whether it is a chunk of its own or goes into a shared one. Button, Spinner and the focus helpers it imports are already in all four.
- **`linkOnItsWay` and `atOnceWhileLink` join `app/invite-share.tsx`,** already in the JavaScript of `/team` and the console.
- **Clock team gains `@domain/first-shown`** (a few dozen bytes), already in the other three.
- **The flight** of the four may name one more chunk for its island. `<main>` doesn't move.
- **`/design` grows by the gallery's demo.** It is not a measured screen.

**No new metric and no new screen.** The press is already measured on clock team, team and availability (the console's press is not, default 4 of step 5).

## 8. Commits, in order

1. **"Docs: the plan for one shared show-the-rest press (heavy pages, a follow-up)"**: this file alone. It changes no sizes.
   - Push it alone and open the PR as a draft.
   - Add the label `measure`: this is the before run. Check the before gate and keep the run id.
2. **"UI: one press for the rest of a long list, with its window (`@ui/show-rest`)"**:
   - `packages/ui/show-rest.tsx` and `show-rest.test.ts`;
   - `app/design/gallery-show-rest.tsx` and its section in `gallery.tsx`;
   - `design.showRest` in he and en;
   - the gallery's e2e test;
   - CLAUDE.md's list and `packages/ui/README.md`.

   No screen uses the press yet.
3. **"Heavy pages: the four presses through the shared one, and one busy check"**:
   - the four callers (section 3.3);
   - `app/invite-share.tsx` (section 3.4);
   - the test changes of section 6 (the two imports, team-people's source check, and business-people's busy test and new source check).

   Run the one-time `renderToString` comparison, the `<main>` comparison, the computed-style snapshot and the CSS check against commit 1, and put the results in the commit message. Push commits 2 and 3 together once the before run is done. Remove the label and add it again: this is the after run. Check the after gates.
4. **"Docs: one shared show-the-rest press, measured"**, after the after run. Don't add the label again. Update:
   - `docs/measure.md`: a section "## הדפים הכבדים, המשך: לחיצה אחת משותפת להצגת השאר (#PR)" in the shape of steps 2 to 5 (what changed, how it is known that nothing else did, what the measuring sees with both run ids);
   - `docs/agent/plans/f3-pay-pack-plan.md`: the shared press struck through in "Follow-ups of steps 2 to 5", with the result;
   - `docs/HANDOFF.md` section 6, item 1, which lists "one shared press for steps 2 to 5";
   - `docs/ROADMAP.md` item 82: one sentence, as for steps 2 to 5;
   - `docs/agent/LOG.md`;
   - `docs/agent/pages/decisions.html`: section 10's default.

The PR description gets the before and after table, the run ids, the proofs' results and section 10.

## 9. Risks

1. **A byte of difference in a screen's HTML.** This would come from the attribute order, a wrapper, or a `useId` shifted by the new part. It is caught three times: the copies' trees in the unit test, the callers' tests, and the `renderToString` and `<main>` comparisons. The new part renders one child and forks no tree, so no `useId` should move. If one does, the comparisons show it.
2. **The mock of `@ui/use-focus-after` must reach `./use-focus-after`.** Both resolve to one file, so Vitest mocks both. `team-people.test.ts:594-621` fails loudly if not. The fix then is in the test (mock the file by its path), not in `packages/ui`'s imports.
3. **A stale `atOnce`.** `show` is made each drawing and reads the options of that drawing, as the three inline copies do. A `useCallback` or a ref around it would read an old `pending` on clock team. The e2e at `design.spec.ts:5045-5115` (clock team) and 8044-8089 (the console) catch it.
4. **The source checks' regexes.** `team-people.test.ts` counts every `useShowRest(` and every `useShowRest(atOnceWhileLink)`. Its intent is unchanged: it still fails if a window moves into Members, Invites or Everyone, and now also if a window loses its option. `business-people.test.ts` gets the same check for its two. A comment in either file that wrote `useShowRest(` would count. Section 3.3 says not to.
5. **`/team`'s at-once path has no e2e of its own.** The team twin offers no invite in a demo business (`design.spec.ts:4016`). The console's held-link e2e (8044-8089) runs only business-people's two windows. So the option itself is pinned in the source: the source checks of section 6 (changes 2 and 5) ask for `useShowRest(atOnceWhileLink)` at all six windows, and fail if one is called without it. `atOnceWhileLink` is shared, so the console's e2e runs the same function `/team` uses, and `linkOnItsWay`'s unit tests stay on both screens.
6. **Two gaps that were there before, unchanged:**
   - clock team draws at once only for its own approvals, so a press while StationsCard's transition runs (`stations-card.tsx:49-50`) still goes in a transition and can wait for it;
   - `linkOnItsWay` sees only presses with `loading` inside a form.

   Neither is in scope, and neither changes.
7. **The messages floor.** `design.showRest` adds about 40 B to every screen. It is the only new key: the demo's words reuse `app.team.members.showRest`.
8. **The night's other follow-ups.** If one touches `team-people.tsx`, `business-people.tsx`, `invite-share.tsx` or the messages, the second to merge merges main first, runs `pnpm check`, and merges, as in the LOG-conflicts note.
9. **Noise in the measuring.** Both runs on the same day. Compare sizes and elements, not times.

## 10. Defaults to put to Orel (decisions page, in plain words)

1. **Nothing changes on screen.** The "show the rest" press on the team's hours, availability, the team and the console is now one piece of code, written once. Every screen looks, reads and moves exactly as before, and the gallery shows the press on its own.

   The press keeps its two looks: a quiet press inside the card on the team's hours, availability and the console; a filled pill under the list on the team (and as wide as its words in the team's desktop table). One look everywhere would be a small visible change of its own. Say if you want it.

## 11. Facts checked in the code

- **The copies:**
  - `confirm-card.tsx:31-32` (`FIRST_SHOWN = 5`), 73 (`pending`), 109-123 (window and `ids`), 182, 204-220, 229-274;
  - `team-answers.tsx:53-68`, 243-244, 274-282, 350-351, 415-423, 451-454, 533-551, 565-612;
  - `team-people.tsx:67-105`, 223-228, 393-397, 420-429, 480-491, 533-542, 621-645, 749-765, 792-804, 821-874;
  - `business-people.tsx:34-67`, 197-203, 218-228, 253-268, 290-322.
- **Imports each copy alone uses**, counted per file: `<Spinner` once in each; `<Button` once in `team-answers.tsx`, `team-people.tsx` and `business-people.tsx` (three in `confirm-card.tsx`); `useFocusWhenGone(` once in each of those three (twice in `confirm-card.tsx`, WaitingEntry's at 302); `useRef<` once in `team-answers.tsx` and `team-people.tsx`.
- **`@ui/button`:**
  - `buttonVariants` ghost (26) and secondary (24–25), md `min-h-11 px-5 py-2 text-base` (30), and `aria-disabled:pointer-events-none aria-disabled:opacity-50` (16);
  - `type ?? "button"`, `disabled={disabled || loading}` and `aria-busy={loading || undefined}` before `{...props}` (68-74); the default variant is `primary` (34), so the press passes its variant.
- **`@ui/spinner`:** the svg with `size-5 animate-spin` (4-29).
- **`@ui/use-focus-after`:** `useFocusWhenGone(ref, candidates?)` keeps the latest candidates (27-31), attaches once per ref (33-46), and acts a microtask after the removal only if the press held the focus.
- **`@ui/focus-after`:**
  - `FocusCandidate = Element | null | undefined | string` (13);
  - `focusFirst` acts only when the focus is lost, falling back to `PAGE_TITLE` `main h1` (10, 151-175);
  - `focusWhenGone` adds `preventScroll` (221-226).
- **`packages/ui` precedents:**
  - `PersonRow`'s `[mark: \`data-${string}\`]` and `...marks` (`person-row.tsx:93-98`, 112; spread on its element at 129);
  - `UndoRow`'s `focusAfter?: () => readonly FocusCandidate[]` (`undo-row.tsx:45`, 114), and its words through `useTranslations("ui.undoRow")` (109). The press needs no such words: its label comes from the caller;
  - `use-sheet-write.ts` exports its pure part (`sheetWrites`) beside its hook, for its test.
- **`@domain/first-shown`:** `firstShown` (12-25) and `firstShownOfBoth` (36-61). Step 2's hand-made window is `firstShown(waiting, all, 5)`.
- **The busy forms:** `invite-link.tsx:58` and 82-87; `resend-link.tsx:102` and 150-155; `send-links.tsx:418` and 511-522. All three use `useActionState` and a Button with `loading`.
- **`app/invite-share.tsx`:** `"use client"`, exports `clearOfTabBar` (45), and is imported by `invite-link.tsx:14`, `send-links.tsx:22` and `resend-link.tsx:17`. `team-people.tsx:25` and `business-people.tsx:21` import its type `InviteShareSetup`.
- **`afterShowRest`:** `next-approval.ts:37-40`. `StationsCard`'s transitions are at `stations-card.tsx:49-50`.
- **Layer rules:**
  - `biome.json`'s override for `packages/ui/**` (from line 114): "packages/ui may import only @domain.";
  - `tooling/boundaries.test.ts:330-333`;
  - `tooling/client-values.test.ts` looks only at server files that import values from client files.
- **Tailwind:** `app/globals.css:10-17` excludes docs, e2e, measure, tooling, supabase, `.md` and tests, so `packages/ui` and `app/design` are scanned.
- **Messages:**
  - every screen gets all of `he.json` (`i18n/request.ts`; `app/layout.tsx:80`);
  - `design` starts at `he.json:198`, `personRow` at 304, `people` at 298, `person1`–`person3` at 344-346, `sheetRole` at 360;
  - no `design.showRest` yet;
  - `app.team.members.showRest` is at `he.json:1555` and `en.json:1555`.
- **The gallery:** `Gallery` gives its own provider and switches he and en (`gallery.tsx:210-217`); `Section` (198-205); `personRow` (899-921); `GalleryUndoRows` from `./gallery-undo` (98, 1913-1915); `/design` is `PAGES[0]` of `e2e/design.spec.ts` (39-40), checked by axe and for overflow in light and dark (704-713).
- **The source checks:** `team-people.test.ts:723-746` (`(?<!function )useShowRest\(\)` and `ShowRestState`); `measure/agree.test.ts:857-866` (`data-team-more={which}`, two `label=` lines). No other test, measure or tooling file reads the four files.
- **The e2e selectors on the presses**, all in `e2e/design.spec.ts` (no other e2e file names a mark):
  - `[data-confirm-more]` (4922, 4986, 5056);
  - `[data-team-more="${which}"]` (2595), `[data-team-more="missing"], [data-team-more="sent"]` (2691);
  - `section > [data-team-more=…]` (3848, 11196), `table [data-team-more=…]` (3850, 11195), `tableRows.nth(42)` and `.nth(83)` `.locator("[data-team-more]")` (3894, 3897);
  - `[data-people-more=…]` (7891, 7983).
- **The measuring's selectors on the presses:**
  - `measure/screens.ts`: `team.rest` (key 443, press `[data-team-more="members"]` 457), `clock.team.rest` (key 592, ready and press `[data-confirm-more]` 597 and 603) and `availability` (key 802, press `[data-team-more="sent"]` 821); `measure/screens.test.ts:225`, 498 and 585 pin those ready and press selectors;
  - `measure/writes.measure.ts:765`: `[data-confirm-more]`, which the writes run presses until it is gone;
  - `measure/agree.ts:503`: `main a[href^="/team/${PREFIX}"], main [data-team-more="members"]`, with `measure/agree.test.ts:305`, 592, 675 and 798; `agree.ts:495-518` parses the team press's text as the plural message.

  None of them breaks: the marks, their values and where the presses sit are unchanged.
- **Main:** `origin/main` is `86774894` (#325), the branch's base. `docs/measure.md` holds the after-runs of #320, #322, #324 and #325 quoted in section 7.

## 12. What the critic's read changed

A critic read this plan against the code at `86774894`. Each issue was checked again in the code. All five were real.

1. **Step 5's list part alone gains the `li` (medium).** Real. Today the call site draws the `li` (`business-people.tsx:218-228`) and ShowRest draws a bare Button (290-322); the scratch run's `"step5 list idle"` and `"step5 list busy"` start with `<button type="button"`. With `row="li"`, ShowRest({ which: "list" }) alone starts with the `li` on commit 3, so the one-time comparison of "each screen's ShowRest" could not be byte-equal. The busy test (`business-people.test.ts:444-467`) still passed only because `pressElement` (302-308) cuts the `<button>` out. Done:
   - section 4, item 3: step 5's list press is compared inside BusinessPeople, where the `li` is the same element in the same slot. Its bare part is said ahead to differ, by exactly the `li` around commit 1's output;
   - sections 3.2 and 3.3 say the part's props are unchanged, but this one form now draws its own `li`;
   - section 6, change 4: the busy test asserts the list form starts with the `PRESS_ROW` `li` and the table form with `<button`.
2. **The loosened source check no longer pins the at-once option (medium).** Real. `team-people.tsx:89-105` calls `linkOnItsWay(document)` inside the local hook, so all four windows get it by construction. The planned regex `/(?<!function )useShowRest\(/g` would also count `useShowRest()`. The held-link e2e (8044-8089) runs only the console, and `team-people.test.ts:684-721` tests `linkOnItsWay` alone. Done:
   - section 6, change 2: the check counts every `useShowRest(` (4, all in TeamPeople, none in Members, Invites or Everyone) and every `useShowRest(atOnceWhileLink)` (4, in TeamPeople). Both are kept, so a fifth call with no option in Members fails too;
   - change 5 is a new check of the same kind in `business-people.test.ts` (2 and 2);
   - section 3.3 forbids `useShowRest(` in a comment in either file;
   - risks 4 and 5 now rest on these checks.
3. **The English step read a press already gone (low).** Real. `gallery.tsx:210-217` puts `GalleryBody` under the provider with no `key` on `lang`, so the windows' state survives the switch, and the keyboard step had pressed `inside` away. Done: the English step reads the always-drawn `[data-gallery-more="busy"]`, the same `app.team.members.showRest` words with count 2 ("Show 2 more people"). The reload step now also says the gallery is back in Hebrew with both presses.
4. **The scope contradicted itself on the call sites (low).** Real. There are ten (1 + 3 + 4 + 2), not nine. Step 2's changes its values (`count={w.hidden}`, `showing={rest.showing}`, `onShow={rest.show}`, its inline `if (pending)` gone into `useShowRest({ atOnce: () => pending })`), and step 5's list loses its `li`. Done: sections 3.2 and 5 say eight are unchanged (steps 3 and 4, step 5's table), step 2's changes its values, not its prop names, and step 5's list loses its `li`.
5. **The selector list was incomplete, one line off (low).** Real. Missing from section 11 were:
   - `design.spec.ts:2691`, 3894, 3897 and 11195;
   - `measure/writes.measure.ts:765`;
   - `measure/agree.ts:503` with `agree.test.ts:305`, 592, 675 and 798;
   - `measure/screens.test.ts:225`, 498 and 585, and the press lines in `screens.ts` (457, 597, 603, 821).

   `...marks` is at `person-row.tsx:112`, not 110. Done: section 11 lists them all (no other e2e file names a mark), with person-row at 112 (spread at 129). Section 7's after gate now also checks the writes run's press and the agreement check's selector. None breaks: the marks don't change.

Also changed with them: section 4, item 2, section 5's list of test files, and commit 3 in section 8 now name the test changes in place of "three lines".
