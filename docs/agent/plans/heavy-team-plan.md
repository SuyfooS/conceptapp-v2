# PLAN: the heavy pages, step 4. The team

Written 6 December 2026 in a live session. It draws on three designs (island, fewer-shapes and disclose), on a reading of the code at `362e878d`, and on a critic's read of the first draft against the code (section 12). It also draws on two earlier plans:
- step 2's plan, merged as #320 (`66a8c4fb`): `docs/agent/plans/heavy-clock-team-plan.md`;
- step 3's plan, PR #322, still open: `origin/chat/heavy-availability:docs/agent/plans/heavy-availability-plan.md`.

Where the designs disagreed, the code decided. Section 11 lists what that changed.

This is item 4 of "The heavy pages" in `docs/agent/plans/f3-pay-pack-plan.md`.

- Worktree: `C:/Users/Suyfoo/Desktop/Projects/ConceptAppV2/.claude/worktrees/heavy-team`.
- Branch: `chat/heavy-team`, from main `362e878d`. Main has since gained #320 (`66a8c4fb`) and #321 (`8d89deaa`).
- One PR. Open it only after #322 is merged. Before commit 1 is pushed, merge `origin/main` into the branch, so the "before" already has #320's and #322's code (section 8).

**Before you start**
- Read CLAUDE.md, AGENTS.md and `docs/HANDOFF.md` section 6.
- Read `node_modules/next/dist/docs` before relying on how Next behaves, in particular `01-app/02-guides/preserving-ui-state.md`. This is Next 16.4.6 with cacheComponents, and React 19 with the React Compiler on.
- This PR uses four things from #322. If #322 changed any of them before merging, follow its merged shape:
  - `packages/domain/first-shown.ts` (`firstShown`);
  - `ScreenInteraction.from` in `measure/screens.ts`, and the pin on it in `measure/screens.test.ts` ("presses for every answer from 100 people");
  - the twin's crowd, `app/design/shell/schedule/availability/team/crowd.ts`;
  - `ShowRest`, `useShowRest` and `rowTarget` in `app/(app)/schedule/availability/team/team-answers.tsx`, which this PR copies.
- It uses #320's `e2e/flight.ts` (`flightOf`, `timesIn`) and must not change it.
- **The test business's ids and numbers never go into `app/`, `e2e/`, `packages/` or any other folder `tooling/measure-guards.test.ts` reads.** That test fails `pnpm check` on the seed's id prefix (`5ca1e300`) and on any number in its fictional `+1 NPA 555-01xx` block, comments and tests included. The seed-shaped example rows in this plan stay in this plan (`docs/` is not read). Tests generate look-alikes of the same length (section 6).
- Stage files by name, never with `git add -A`.
- Local Node is 20.11: put the portable Node 22 at the front of PATH, and run pnpm through corepack.

Units: 1 MB = 1024² B and 1 KB = 1024 B, as in `measure/budgets.ts`. Every MB figure here is MiB.

## 1. Goal

At 300 people, `/team` ("הצוות") opened by the owner is:
- **3.4 MB opened.** "Broken" starts above 3.0 MB, and "fine" ends at 1.0 MB.
- **14,527 elements**, 7,410 of them hidden.
- **Ready after 5.7 s** on the slowed phone.

On a phone the page is about 38,000 px tall (an estimate from row heights): 130 invites with two buttons each, then 301 members. The first member is about 17,000 px down.

This PR does two things:

1. **Everyone is drawn from one compact copy, and nothing visible changes.** One client island draws the phone and tablet lists and the desktop table from one packed copy of the team. This is F3's pattern (#316) and steps 2–3's (#320, #322). Each person and each invite goes to the browser once, as a short row. Today a member goes 4 times (2 shapes × HTML and flight tree) and an invite about 13 times.
2. **A list of more than 41 shows its first 40, and the rest are one press away. This is the one visible change.** It is step 3's rule and step 3's number. The pilot's businesses have 20–40 people, so no pilot business, not the demo restaurant, and no existing twin state ever sees the press.

**Expected at 300**
- **About 1.53 MB opened (1.45–1.6)** and **about 3,400 elements**. That is under the 6,000 line of "fine" for elements.
- The page's own part goes from 2.22 MB to about 0.35 MB.
- The ~1.18 MB left is the frame plus the messages floor that every screen carries (F8, its own PR).
- After F8 (about −0.45 MB) this screen would be about 1.1 MB.

## 2. The cause, measured

The source is run 47587843013, on #320's branch (6 December 2026). The team screen there is unchanged from main. It measures "הצוות, הבעלים" at 300 people, at 820:

- **3.4 MB opened**: the flight with the messages is 1.9 MB, and the markup without the data is 1.3 MB.
- 322 KB as sent (gzip).
- **14,527 elements, 7,410 hidden**: the shapes of the other widths.
- Ready after 5.7 s on the slowed phone.
- The press (opening worker 100's page) takes 1.5 s to the screen, with an INP of 96 ms.
- At 30 people: 1.3 MB opened, 1,702 elements, 849 hidden.

**How it was counted.** A reader rendered the page's own part Next's way, without a browser:
- the data: `shape()` at 300 and 30 through `getTeam`'s mapping and the real `buildTeam`;
- the flight: Next 16.4.6's compiled flight server;
- the markup: the flight decoded with the compiled flight client, then `react-dom/server` under `NextIntlClientProvider`.

Each part, measured three ways (cut from the whole, emptied, rendered alone), agrees within 0.2–2.8%.

**The page's own part: 2,330,699 B (2.22 MB)**
- Markup: 1,188,288 B, with 12,770 elements, 6,902 of them hidden at 390 and 820.
- Flight: 996,668 B decoded, or 1,142,411 B as 407 push scripts.
- The rest of the 3.4 MB is the frame plus `he.json` in the flight (F8), not this screen's.
  - At 300: 3,565,158 − 2,330,699 = 1,234,459 B, which is **1.18 MB (1.13–1.23)**, since 3.4 is rounded.
  - At 30 it is 1.07 MB.

| Part (code at 362e878d) | Markup | Flight, decoded | Elements | Hidden at 820 |
|---|---|---|---|---|
| Header, `PageHeader` (`team-view.tsx:280`) | 1,943 | 1,105 | 13 | 0 |
| Lists, `FileColumns … xl:hidden` (`:376-393`) | 558,450 | 463,982 | 6,376 | 522 |
| – of which invites, 130 rows (`Invites` :596) | 409,444 | 205,532 | 3,662 | |
| – of which members, 301 rows (`Members` :522) | 148,927 | 258,335 | 2,713 | |
| Table, `hidden xl:block` (`:394`, `Everyone` :714) | 627,550 | 524,199 | 6,380 | 6,380 |
| – of which invite rows, 130 (`:796-820`) | 420,070 | 211,613 | 3,640 | |
| – of which member rows, 301 (`:822-856`) | 205,546 | 310,143 | 2,709 | |
| Providers (`TeamBody` :351: PendingLinks, InviteCancels, InviteLinks) | ~345 | ~7,400 | | |

**Per row, in each shape**
- An invite row is 3,139 B (lists) or 3,231 B (table) of markup, 28 elements, and 1,490 / 1,628 B of flight. It holds:
  - a form with React's 4 hidden `$ACTION_*` inputs (about 390 B);
  - "קישור חדש" with lucide `Link2`;
  - "מחיקת ההזמנה" with `Trash2`;
  - two Button class strings of about 495 B each.
- A member row is 494 B or 683 B of markup, 9 elements, and 858 / 1,030 B of flight. The flight is 1.7 times the HTML it makes.

**Why each person costs so much.** The rows are server JSX inside client providers, so each shape travels twice: as HTML and as a server element tree in the flight.
- Across the flight:
  - className strings: 293,280 B (29%);
  - 862 avatar spans: 106,666 B;
  - 259 path references to the one shared `share` object: 50,339 B;
  - 602 `FileShown` wrappers: about 24 KB.
- Across the markup:
  - class attributes: 553,298 B (47%);
  - 260 forms: 385,060 B, including 1,040 hidden inputs (101,400 B);
  - 826 SVGs: 240,540 B.

**The data at 300** (`shape({people: 300})`, viewer the owner)
- 301 active members: the owner, 4 managers, 295 workers and the accountant. Ten of the workers are shift leads, holding the named role "אחראי/ת משמרת"; their base role is worker, so they sort among the workers. `buildTeam` orders by role (owner, manager, worker, accountant), then by name in Hebrew (`packages/domain/team.ts:108-122,172`). The accountant is last.
- 130 invites: 100 open and 30 expired, all to workers; none waiting for a link. `buildTeam` orders them pending, then open, then expired (`STATE_ORDER`, `:136`), so the 30 expired are the last 30.
- No photos, and no hiring file: `employee_files` is off in the general template.
- The owner may resend and delete every invite, so there are 260 forms across both shapes.
- At 30: 31 members (the owner, 1 manager, 28 workers, the accountant) and 13 invites (10 open, 3 expired).

**What the owner feels today**
- On a phone, 130 invites come before the first member: about 17,000 px of scrolling. About 563 tab stops on the page.
- On a desktop, a table of 431 rows.
- Every new link or deletion calls `refresh()`, which brings back the page's whole flight, with about 0.95 MB of it trees.

## 3. The design

### 3.0 The choice

At 300, with the floor taken as 1.18 MB:

| | island | fewer-shapes | disclose | **this plan** |
|---|---|---|---|---|
| Opened | about 2.27 MB (2.35 without its forms commit) | about 2.2 MB | about 1.53 MB (its 1.45 used a 1.1 floor) | **about 1.53 MB** |
| Page's own part | about 1.09–1.17 MB, as big as the floor | about 1.0 MB | about 0.35 MB | **about 0.35 MB** |
| Elements | about 12,100–13,100 | about 6,700 live after load (about 13,100 in the HTML) | about 3,400 | **about 3,400** |
| What the owner feels | Unchanged. A 38,000 px phone page; the first member about 17,000 px down | Unchanged at load. A hitch the first time the window crosses 1280; idle hydration can hold a first tap | Lists over 41: 40 and a press | Same as disclose, with the press kept outside the card so a press never remounts a row, and the windows held above the shapes so none closes by itself |
| Visible changes | None, but its forms commit changes what a press does before the script runs, and without JS | None | One | **One** |
| Risk and size | Medium, about 1,350 lines | High: Activity's hydration path is new in the repo, plus a new packages/ui icon component and the table's cell CSS moved; about 1,600–1,900 | Medium-large: about 1,800, plus measuring | **Medium-large: about 1,950 with tests and measuring** |
| CLAUDE.md | Fits | Keeps "render each shape" in the HTML but drops one shape from the live DOM; a new ui component for −0.09 MB | Fits | **Fits** |
| Accessibility | Unchanged | Unchanged | One press per list; focus on the first new row | **Same as disclose, checked in view at three widths** |
| Pattern of steps 2–5 | The island, no window | The island plus Activity, new | Step 3's window and island | **Step 3's window, steps 2–3's island** |

**Why not island alone.**
- It leaves 2.3 MB and about 13,000 elements, close to "broken" (15,000).
- The page's own part stays as big as the floor.
- The phone page stays 38,000 px. That is step 2's "practically unusable" argument (its section 3.0), and it holds here too.

**Why not fewer-shapes.**
- Its element cut comes from dropping a shape from the live DOM after hydration with `<Activity>`. That path is unverified in this repo. It holds the kept shape at idle priority, which a first tap would have to force. And the phone still downloads and parses both shapes.
- Its byte cuts (lean icons, the table's cell styles written once) are worth about 0.17 MB today. After the window they are worth about 0.04 MB, for a new packages/ui component and a pixel risk.

**Taken from disclose: the shape.**
- The pack, one island, and a window of 40 per list using `firstShown` from #322.
- Each group of the table windowed on its own, with **its press as the row after its own last drawn row**. So whatever a press draws appears where it was. Step 3's `firstShownOfBoth` would draw 80 invites and no member at 1440, because the table lists invites first.
- The data-* mark on PersonRow's `li` for the focus.
- The twin's `?state=many` from #322's crowd.
- The measuring:
  - the person press moved to a manager the window always draws;
  - the agreement reading the members' press;
  - `team.rest`.
- The hiring file's words made on the server as nodes (section 3.5).

**Taken from island**
- Commit 4's guard: `<main>`'s HTML byte-identical to main's before the window. Section 11 adds one normalisation it missed.
- Role labels made on the server, in the business's words, and packed once each.
- The access bits computed on the server by today's own functions.
- The prop `fileHref` (a function) becoming a string.
- The e2e checks: one person's id once in the flight; React's hydration errors; and a wording test across both sources of words.

**Taken from fewer-shapes**
- `FileShown` around each member replaced by filtering in the island's loop (−602 client references).
- The privacy pins: no phone for a files-only reader, and no invites when the viewer doesn't see them.

**Not taken**
- **Island's commit 5** (forms without the hidden inputs). After the window it saves about 31 KB and 320 hidden elements at 300 (80 forms). In exchange it changes what a press does before hydration and with JavaScript off. Not worth it here.
- **Fewer-shapes' lean icons, table classes and Activity**, for the reasons above.
- **Button's class string written once.** That is an app-wide packages/ui PR. After the window it is worth about 0.08 MB here.

### 3.1 Changed: `packages/ui/person-row.tsx` (commit 2)

The window's focus lands on a row's `li`. PersonRow passes nothing to its `li` today (`:95-130`). It gains data-* marks:

```ts
export type PersonRowProps = {
  // …as today…
} & {
  /** Marks on the row's `li`, as a screen's focus finds it (`data-team-row`). */
  [mark: `data-${string}`]: string | undefined;
};

export function PersonRow({ name, photo, title, subtitle, trailing, below, href, onClick, className, ...marks }: PersonRowProps) {
  // …
  return <li {...marks} className={cn("person-row row-line-lead", href ? "p-0" : "px-4 py-2.5", className)}>…</li>;
}
```

- No class or element changes, so no new gallery entry.
- Add one line to `packages/ui/README.md` on PersonRow.
- Add a test, `packages/ui/person-row.test.ts`: a mark reaches the `li`, and nothing else changes in the HTML.

### 3.2 New: `app/(app)/team/people-pack.ts` (commit 3)

The file is pure and shared: no `"use client"` and no `server-only`.

Imports:
- types from `@domain/team` (`InviteState`, `Team`) and `@domain/file-holders` (`FileTag`);
- `import type { ListsEvery } from "../clock/pay/pay-pack"`. It must be type-only.

It has its own small `placeOf` and `atPlace`, copied from `pay-pack.ts:167-194`, with the error text "team pack: …".

```ts
export const INVITE_STATES = ["pending", "open", "expired"] as const satisfies readonly InviteState[];
const _everyState: ListsEvery<typeof INVITE_STATES, InviteState> = true;
/** A member's file tags (`fileFilterTags`, worked out on the server), as bits by place. */
export const FILE_TAGS = ["missing", "form101"] as const satisfies readonly FileTag[];
const _everyTag: ListsEvery<typeof FILE_TAGS, FileTag> = true;

/** What the viewer does with an invite, decided on the server with today's functions. */
export const SENDS = 1;     // a link, new or first: `resendable` (team-view.tsx:457)
export const CANCELS = 2;   // deleting it: `canCancelInvite(viewer, role)`
export const ROLE_GONE = 4; // its named role was removed since: `roleGone` (:449)

/** [userId, name, phone (E.164; null for none), label (place in labels), tags (bits), photo (left off while null)] */
export type PackedMember = [userId: string, name: string | null, phone: string | null, label: number, tags: number, photo?: string];
/** [id, name, phone (E.164), label, state (place in INVITE_STATES), can (bits)] */
export type PackedInvite = [id: string, name: string | null, phone: string, label: number, state: number, can: number];
/** `labels`: each role as the server says it (`roleLabel`), in the business's words, once. */
export type PeoplePack = { labels: string[]; members: PackedMember[]; invites: PackedInvite[] };

export type ShownMember = { userId: string; name: string | null; phone: string | null; label: string; tags: FileTag[]; photo: string | null };
export type ShownInvite = { id: string; name: string | null; phone: string; label: string; state: InviteState; sends: boolean; cancels: boolean; roleGone: boolean };
export type People = { members: ShownMember[]; invites: ShownInvite[]; counts: Team["counts"] };

export function packPeople(input: { members: readonly ShownMember[]; invites: readonly ShownInvite[] }): PeoplePack;
/** Typed object literals in the pack's order; counts as buildTeam counts them. Throws on an unknown place. */
export function unpackPeople(pack: PeoplePack): People;
```

- Order is kept exactly. The server's `buildTeam` sorts, using `localeCompare(…, "he")`. The browser never sorts.
- **Never packed:** `addressForm`, named-role ids or the archived flag (only the bit), `expiresAt`, `linkPending`, perms, `ownerOnly`, `named`, or the viewer.
- No uuid check: the twin's ids are slugs.
- A new required field fails the typecheck in unpack's typed literals. A new optional field would be dropped silently until it is packed. The file's comment says so, as `pay-pack.ts`'s does.
- **Its comments name no example row from the test business** (the measure guard; see "Before you start"). Describe a row by its fields, as above.
- **Size at 300**, modelled on the seed's ids, names and numbers (this example stays in this plan):
  - a member is about 84 B, for example `["5ca1e300-…-000000000035","נועם בדיקה 017","+12015550135",3,0]`;
  - an invite is about 93 B;
  - with 5 labels, about **37,000 B decoded** and about 40,000 B escaped in the push scripts.
  - At 30: about 3,900 B.

### 3.3 Changed: `app/(app)/team/file-filter.tsx` (commit 4)

```ts
/** The filter's choice, "all" outside one (no file shows). */
export function useFileChoice(): FileChoice {
  return use(FilterContext)?.choice ?? "all";
}
```

`FileShown` and `FileColumns` read it. Nothing else changes. `FileShown` renders its children or null and draws no element of its own. It stays around the invite sections, the pending count and the import row.

### 3.4 New: `app/(app)/team/team-people.tsx` (`"use client"`, commit 4)

```ts
type Resend = (inviteId: string, prev: ResendState, form: FormData) => Promise<ResendState>;
export type FileWords = { line: ReactNode; details: ReactNode; form101: ReactNode; changed: ReactNode };

export function TeamPeople(props: {
  pack: PeoplePack;
  /** The hiring file's words by member (pack order), made on the server; null without the module. */
  fileWords: readonly (FileWords | null)[] | null;
  /** The table's file columns: null without the module. */
  files: { year: number; form101: boolean; changed: boolean } | null;
  invites: boolean; edits: boolean; filesOnly: boolean;
  peopleHref: string;
  /** After a files-only reader's `/<id>/file`: "" or the twin's "?as=accountant". */
  fileQuery: string;
  importHref?: string;
  business: string; toNumber: boolean;
  resend: Resend; firstLink: Resend; cancel: CancelInvite | null;
})
```

**Moved verbatim** from `team-view.tsx`:
- `TeamBody` (:351-401), whose body becomes TeamPeople's;
- `pendingRows` (:410-430);
- `name` and `phone` (:432-434);
- `InviteBadge` (:436-446);
- `inviteActions` (:476-504);
- `memberHref` (:507-510);
- `fileLine` (:513-520);
- `Members` (:522-548);
- `invitesNote`, `closedNote` and `noInvites` (:556-585);
- `Invites` (:596-656);
- `ImportEntry` (:663-675);
- the `th` and `td` constants (:677-678);
- `NameCell` (:680-712);
- `Everyone` (:714-873).

The providers move with them, so they stay around both shapes: `InviteCancels > InviteLinks > PendingLinks`.

**The only edits inside the moved code (commit 4):**
- `t = useTranslations("app")`, read once in TeamPeople and passed in the view. It runs under the (app) layout's `WordingProvider` (`app/(app)/layout.tsx:189`), which is the same `mergeWording` of `currentWording()` that `translator()` uses. On `/design` it runs under the root provider's `he.json`.
- `const team = useMemo(() => withFiles(unpackPeople(pack), fileWords), [pack, fileWords])`. `withFiles` zips `file: fileWords?.[at] ?? null` onto each member.
  - The comment says why a memo is enough: every row's state (held, linked, deleted, sent, a refusal) is keyed by id in `InviteCancels`, `InviteLinks` and `PendingLinks`. No effect depends on the list's identity. This is step 3's rule.
- `roleLabel(t, x.role, x.namedRole)` becomes `x.label`.
- `resendable(view, i)` becomes `i.sends`, `canCancelInvite(viewer, i.role)` becomes `i.cancels`, and `roleGone(i)` becomes `i.roleGone`.
- `<FileShown key={m.userId} tags={tags(m.userId)}>` around each member, in both shapes, becomes a filter at the top of `Members` and `Everyone`:

  ```ts
  const choice = useFileChoice();
  const rows = team.members.filter((m) => choice === "all" || m.tags.includes(choice));
  ```

  The key moves to the `PersonRow` and the `<tr>`. FileShown drew no element, so the DOM is the same.
- `fileLine` draws `<span className="block text-pretty">{m.file.line}</span>` when `m.file` is set.
- The table's cells become `m.file?.details`, `m.file?.form101` and `m.file?.changed`.
- `memberHref`: `filesOnly ? \`${peopleHref}/${id}/file${fileQuery}\` : \`${peopleHref}/${id}\``.
- `files` (TeamFiles) becomes the `files` prop. `changed` = `files?.changed`, and the column header keeps `t("team.file.columns.form101", { year: files.year })`. ICU writes a plain `{year}` as `String(value)`, the same in Node and the browser.
- `share = { business, toNumber }` is made once in TeamPeople. The React Compiler memoises it.
- `PendingLinks` gets `rows={filesOnly ? [] : pendingRows(view)}` and `invites={team.invites.map((i) => i.id)}`, both from the pack. That drops today's second copy of every id (5,240 B).

**What does not change:** keys, classes, element order, text-node separators, the `data-invite-cancel`, `data-pending-links` and `data-pending-create` hooks, the section titles, and every focus and announce path (`focusAfter`, `inviteCancelTarget`, UndoRow `autoFocus`, `focusOrSay`, `nextToLink` inside `[data-pending-links]`). TeamBody's two orders (invites first while any, else members first, `:382-392`) stay as they are; section 3.6 holds the windows above them.

**Determinism**
- Invite states come from the server (`buildTeam`'s `new Date()`).
- `displayIsraeliMobile` and the avatar's initials and hue are pure.
- The plurals are ICU.
- No `Date`, no Intl date or list code, and no width. The file's dates and lists stay on the server (section 3.5).

### 3.5 Changed: `app/(app)/team/team-view.tsx` (stays a server component; about 873 → 330 lines)

**These stay as they are:** `TeamView`'s reads and flags, `PageBody`, `PageHeader` (title, the subtitle's counts, "הזמנה לצוות"), the read-only and files-only lines, `FileFilter`, `FileFilterChoice` and `FileFiltered` with counts from `fileFilterTags`, and the files-only `EmptyState`.

**`roleGone` and `resendable` stay here.** It builds the pack's input with today's functions:

```ts
const people = packPeople({
  members: team.members.map((m) => ({
    userId: m.userId, name: m.name,
    // The database gives a files-only reader no numbers (`public.team_phones`); pinned here too.
    phone: filesOnly ? null : m.phone,
    label: roleLabel(t, m.role, m.namedRole),
    tags: tagsOf.get(m.userId) ?? [],
    photo: m.photo ?? null,
  })),
  invites: filesOnly ? [] : team.invites.map((i) => ({
    id: i.id, name: i.name, phone: i.phone, state: i.state,
    label: roleLabel(t, i.role, i.namedRole),
    sends: resendable(view, i), cancels: canCancelInvite(viewer, i.role), roleGone: roleGone(i),
  })),
});
```

**The hiring file's words stay made on the server, as nodes, with today's functions.** `file-lines.tsx` does not change. They use `format.list`, dates in the business's zone, and `t.rich` with `<ltr>`, so the browser runs none of it.

```ts
const fileWords = files
  ? team.members.map((m) => {
      const status = files.byPerson[m.userId];
      if (!status) return null;
      const cells = fileCells(t, format, status);
      return {
        line: fileLineWords(t, format, status, files),
        details: cells.details,
        form101: cells.form101,
        changed: files.reader === "holder" ? changedCell(t, format, status, files.timeZone) : null,
      };
    })
  : null;
```

They cost about 0.3–0.5 KB a member in the flight while the module is on, once instead of twice as today. The 300 seed has the module off.

**It renders** `<TeamPeople pack={people} fileWords={fileWords} files={files && { year: files.year, form101: files.form101, changed: files.reader === "holder" }} … />` where `TeamBody` was.

**The prop `fileHref?: (userId) => string` becomes `fileQuery?: string`** (default `""`), because a function can't cross to the island.
- The twin's `page.tsx:101` passes `peopleHref="/design/shell/team"` and `fileQuery="?as=accountant"`.
- `team-view.test.ts:64`, `:95` and `:214` change to match. The test at `:214` passes `peopleHref` through `extra`.
- `page.tsx` and the view-as twin pass neither, so they don't change.

**Untouched:** `page.tsx`, `actions.ts`, `[person]/`, `pending-links.ts`, `invite-cancel.tsx`, `resend-link.tsx`, `send-links.tsx`, `invite-focus.ts`, `team-freshness.tsx`, `role-label.ts`, `file-status.ts`, `file-access.ts`, `packages/db/team.ts` and `packages/domain/team.ts`.

### 3.6 The window (commit 5, the only visible change)

These are copied from #322's `team-answers.tsx` as merged, into `team-people.tsx`:

```ts
/** Drawn at first in each list and in each group of the table; the rest one press away. A list of up to 41 is drawn whole. */
export const FIRST_SHOWN = 40;
/** Where the focus goes once a press drew a row: its copy on screen. */
export const rowTarget = (id: string) => `[data-team-row="${id.replace(/["\\]/g, "\\$&")}"]`;
type ShowRestState = { open: boolean; showing: boolean; show: () => void };
function useShowRest(): ShowRestState { /* useState(false) + useTransition, as #322 */ }
/** The press: a component of its own, as useFocusWhenGone attaches once per ref, at mount. */
function ShowRest({ which, label, firstHidden, showing, onShow, className }: {
  which: "invites" | "members"; label: string; firstHidden: string;
  showing: boolean; onShow: () => void; className?: string;
}) {
  const button = useRef<HTMLButtonElement>(null);
  useFocusWhenGone(button, () => [rowTarget(firstHidden)]);
  return (
    <Button ref={button} variant="secondary" className={className} data-team-more={which}
      aria-disabled={showing || undefined} aria-busy={showing || undefined}
      onClick={() => { if (!showing) onShow(); }}>
      {showing ? <Spinner /> : null}
      {label}
    </Button>
  );
}
```

**There are four windows: the lists' invites, the lists' members, the table's invites and the table's members.** So a press on a phone never draws the hidden table.

**All four are held in `TeamPeople`, above TeamBody's two orders, and passed down as a `rest` prop.** `Members`, `Invites` and `Everyone` call no `useShowRest()` of their own.

```tsx
export function TeamPeople(props: …) {
  // …t, team, share…
  // The windows live here, not in Members or Invites. TeamBody draws
  // Invites then Members while any invite is listed, else Members then
  // Invites: two unkeyed siblings that React remounts when the invites go
  // from some to none, or back. A window inside them would close again then.
  const rest = {
    listInvites: useShowRest(),
    listMembers: useShowRest(),
    tableInvites: useShowRest(),
    tableMembers: useShowRest(),
  };
  // …providers, then <Invites {...view} rest={rest.listInvites} />,
  // <Members {...view} rest={rest.listMembers} /> and
  // <Everyone {...view} invitesRest={rest.tableInvites} membersRest={rest.tableMembers} />
}
```

**Lists** (Invites, over `listed` = the open and expired; Members, over the filtered `rows`):

```tsx
// In Members, with `rest` from TeamPeople:
const w = firstShown(rows, rest.open, FIRST_SHOWN);
// …
<PersonList aria-label={t("team.members.title")}>
  {w.shown.map((m) => <PersonRow key={m.userId} data-team-row={m.userId} … />)}
</PersonList>
{w.firstHidden ? (
  <ShowRest which="members" className="w-full" label={t("team.members.showRest", { count: w.hidden })}
    firstHidden={w.firstHidden.userId} showing={rest.showing} onShow={rest.show} />
) : null}
```

- **The press sits under the card,** in `PageSection`'s `gap-3`. In Invites it sits after `WhileAnyListed` and before `ListedUndo` and the note.
- It is never a wrapper around the rows. If the list were drawn as a different element while windowed, a press would remount the 40 drawn rows: a ResendLink's own state and the focus with them.
- The id lists for `WhileAnyListed`, `UnlessAllPendingHere`, `ListedUndo` and `InviteCancelUndo` stay **every** listed id, not only the drawn ones.

**Table** (Everyone): `shownInvites` and the filtered members each get `firstShown`, with the table's own two windows.
- A group's press is a row right after its last drawn row:

  ```tsx
  {wi.firstHidden ? (
    <FileShown tags={[]}>
      <tr>
        <td colSpan={columns} className={td}>
          <ShowRest which="invites" label={t("team.invites.showRest", { count: wi.hidden })}
            firstHidden={wi.firstHidden.id} showing={invitesRest.showing} onShow={invitesRest.show} />
        </td>
      </tr>
    </FileShown>
  ) : null}
  ```

- `columns` = 1 (name) + `phones` + 1 (role) + `blank.length` + (`filesOnly` ? 0 : 1) + `links`, the same flags as the head.
- `NameCell` gains `row?: string`, which becomes `data-team-row` on its `th scope="row"`.
- The pending rows (`PendingTableRows`) are not windowed and not marked.

**The press**
- The spinner shows within a frame, through `aria-busy`. Then the rest are drawn in a transition, with no request: every row is already in the pack.
- When the button goes, the focus moves to the first newly drawn row: its `li`, or its row header (a `tabindex="-1"` landing). That row is drawn where the button was, so it is in view although `focusWhenGone` doesn't scroll.
- No `aria-expanded`: nothing folds back.

**State**
- Windows start closed on the server and the client alike, so hydration matches.
- An opened window stays open while the screen is kept: across `refresh()`, across the invites going from some to none or back (the windows are above the swap), and on Back under cacheComponents' Activity.
- `TeamView`'s `key` (person and business) resets it. So does the one server-side change of the tree around TeamPeople: the filter's wrapper appearing when the first file status does (`filtered`, `team-view.tsx:259,308`). That is today's behaviour for every state under TeamBody too.
- **Deleting a drawn invite** hides it (`UnlessCancelled`). The 41st slides in after the action's `refresh()`, as an approval does in step 2.

**Filter:** under a choice, the invites go as today, and members are filtered **before** the window. So the press counts what the choice shows.

**The invites' order is today's, so at 300 the expired invites are behind the press.** `buildTeam` lists open before expired. With 100 open, the first 40 drawn are open ones, and all 30 expired are among the 90 behind "הצגת עוד 90 הזמנות". The note under the press still says "ל-30 הזמנות פג התוקף…". This holds for any business with more than 40 open invites. It is part of default 1 (section 10), with its alternative and its cost. The twin's `?state=many` shows it: Ron, its expired invite, is behind the press.

### 3.7 Messages (commit 5)

| Key | he | en |
|---|---|---|
| `app.team.invites.showRest` | `{count, plural, one {הצגת עוד הזמנה אחת} other {הצגת עוד # הזמנות}}` | `{count, plural, one {Show one more invite} other {Show # more invites}}` |
| `app.team.members.showRest` | `{count, plural, one {הצגת עוד אדם אחד} other {הצגת עוד # אנשים}}` | `{count, plural, one {Show one more person} other {Show # more people}}` |

The `one` forms never show, because the +1 rule means the count is at least 2. ICU still needs them. Hebrew's `two` falls back to `other`.

These are the only new keys. They add about 200 B to every screen's messages floor.

### 3.8 The twin (commit 5)

- **New file `app/design/shell/team/many.ts`**, with no Hebrew literals. Its names come from #322's crowd.
  - `manyMembers` = `crowd.slice(0, 40)`.
  - `manyInvites` = `crowd.slice(40, 80)` as open worker invites: id `invite-${userId}`, the crowd's phone, `expiresAt` teamToday + 7 days.
- **`page.tsx`:** `?state=many` builds `buildTeam([...teamMembers, ...manyMembers], [...teamInvites, ...manyInvites], teamToday)` as the owner, with today's stand-ins.
  - The twin has 8 members, so 48 members: 40 drawn, and "הצגת עוד 8 אנשים".
  - Listed invites: dana, the 40, and ron, which makes 42. That gives 40 drawn and "הצגת עוד 2 הזמנות". Ron, the expired one, is among the 2 hidden.
  - The 2 pending (ido and lior) are drawn whole.
  - The page's comment says what the state shows, including that the expired invite is behind the press.
- **Changed: `app/design/shell/team/[person]/page.tsx`.** It finds the person in `teamMembers` only (`:90-91`) and otherwise calls `notFound()`, so every crowd row would open the not-found screen. It now looks the person up in `[...teamMembers, ...manyMembers]`. A crowd member has no `teamProfiles` entry, so the page draws the defaults it already has (`profile?.bio ?? null`, cover "glow", the default `since`). No existing state changes.
- No existing state of either page changes.

### 3.9 Data flow

1. `page.tsx`: the same reads and access checks. `cancel` is bound only when `seesTeam && canWrite && canEditTeam`.
2. `TeamView` (server) decides the words and rules, packs once, and makes the file words.
3. It passes `TeamPeople` the pack, the file words, the flags and three server references.
4. The island unpacks once, and every shape reads the same objects. Data and wording are identical across shapes. The four windows live in the island, above the shapes.
5. The actions are unchanged:
   - `resendInviteAction` and `firstLinkAction`: `isUuid`, `inviter()`, issue, `refresh()`;
   - `cancelInviteAction`, bound on the server: `z.uuid`, `changer()`, `refresh()`.
6. Each answer now brings the pack (about 45 KB) instead of the trees (about 1.0 MB decoded).

### 3.10 Per device (owner, 300)

- **Phone (<768):**
  1. The header, with "הזמנה לצוות" full width.
  2. The filter, when files show.
  3. "עוד לא קיבלו קישור", when any wait.
  4. "הזמנות": the first 40 open invites, each with its badge, "קישור חדש" and "מחיקת ההזמנה"; under the card "הצגת עוד 90 הזמנות" (the other 60 open and all 30 expired); the line "ל-30 הזמנות פג התוקף…"; "הזמנה מרשימה".
  5. "בצוות": the owner, the 4 managers, then the first 35 workers by name (the shift leads are workers, so any of them sort among these by name); "הצגת עוד 261 אנשים". The accountant is last, behind the press.
  - About 8,500 px instead of about 38,000. The members start about 5,600 px down.
- **Tablet (768–1279):** the same DOM in two columns, invites and members, each with its own press. Under a filter choice, or for the accountant, one list across, capped.
- **Desktop (≥1280):** `InviteCancelUndo` and `PendingCount`, then the table "כל האנשים בעסק":
  - the pending rows;
  - the same 40 invites, then a row with "הצגת עוד 90 הזמנות";
  - the same 40 members, then a row with "הצגת עוד 261 אנשים";
  - then the note and the import row.
- The shapes are still switched by CSS (`xl:hidden`, `hidden xl:block`), as CLAUDE.md asks.

## 4. What changes on screen

**One change, for Orel to decide.** It shows only in a list of more than 41. The pilot, the demo restaurant and every existing twin state see nothing different.

- A list of more than 41 invites, or of more than 41 people, shows its first 40. Under it is one button that says how many are left: "הצגת עוד 261 אנשים".
- Pressing it shows all the rest at once, from what the page already holds, with no loading. The button shows it is busy for a moment, and then goes.
- On a computer, the table does the same. Each part of the table, the invites and the people, has its own button, right after its last row.
- Opened lists stay open while the screen is kept for going back, for example after opening someone's page, and when the last invite is deleted. A fresh visit starts again at 40.
- **The invites keep their order: waiting ones first, expired ones last.** So when more than 40 invites are waiting, the expired ones, the ones that need a new link, are behind the press. The line under it still says how many expired. This is part of the default, with its alternative (section 10).
- **The people keep their order too:** the owner, the managers, then the staff by name. The accountant is last, so at 300 behind the press.
- **What stays the same:**
  - every drawn row: words, order, avatar, badge, "קישור חדש", "מחיקת ההזמנה" with its undo, the links, touch targets of at least 44 px;
  - the header and its counts;
  - "עוד לא קיבלו קישור", which is always whole.
- **Honest limit:** to find one person in a team of 300 you press once, then scroll. Find-in-page sees only the drawn rows until the press.

**Screen readers and the keyboard**
- The headings, list names, table caption, column headers and the row header per person are unchanged.
- Each list says how many it draws. The subtitle and the button give the totals.
- The button's name says what it does and how many. It has no `aria-expanded`.
- Pressing it with the keyboard or a screen reader puts the focus on the first newly drawn row (its list item, or its row header in the table), where the button was. Nothing extra is announced.
- The existing focus moves are unchanged: "ביטול" after a delete and back; WhatsApp after a new link, or said aloud; the walk to the next "יצירת קישור".
- Tab stops on a phone at 300 fall from about 563 to about 124.
- No motion is added beyond Button's existing spinner.

## 5. Scope

**In this PR**
- `app/(app)/team/`:
  - new: `people-pack.ts`, `people-pack.test.ts`, `team-people.tsx`, `team-people.test.ts`;
  - changed: `team-view.tsx`, `file-filter.tsx` (`useFileChoice`), `team-view.test.ts` (`fileQuery` only).
  - Tests are `.test.ts` with `createElement`, as `vitest.config.mts` includes only `*.test.ts`. Follow `team-view.test.ts`'s harness. Vitest runs in `node`, with no DOM.
- `packages/ui/person-row.tsx`, a new `packages/ui/person-row.test.ts`, and one line in `packages/ui/README.md`.
- `messages/he.json` and `messages/en.json`: two keys.
- The twin: `app/design/shell/team/page.tsx` (`fileQuery`, `?state=many`), the new `many.ts`, and `app/design/shell/team/[person]/page.tsx` (the crowd's pages).
- e2e: `e2e/team.spec.ts`, `e2e/design.spec.ts`, `e2e/wording.spec.ts`.
- `measure/`:
  - commit 1: `screens.ts` (the `team` press target) and `screens.test.ts`;
  - commit 6: `screens.ts` (`team.rest`), `words.ts`, `compare.ts`, `agree.ts`, `screens.test.ts` (including #322's pin on `from`), `agree.test.ts`.
- Docs, in the last commit:
  - `docs/measure.md`: the section "הדפים הכבדים, שלב 4: הצוות" and the screen table;
  - item 4 of the f3 plan's heavy-pages list;
  - the `docs/HANDOFF.md` section 6 table and item;
  - `docs/ROADMAP.md` item 82;
  - `docs/agent/LOG.md`;
  - this plan, which goes in commit 1;
  - the decisions page.

**Do not touch**
- `page.tsx`, `actions.ts`, `app/(app)/team/[person]/`, `resend-link.tsx`, `send-links.tsx`, `invite-cancel.tsx`, `pending-links.ts`, `invite-focus.ts`, `file-lines.tsx`, `file-status.ts`, `team-freshness.tsx` and `role-label.ts`.
- `packages/db`, `packages/domain` (only `first-shown` from #322 is read), `app/globals.css`, and Button.
- `e2e/flight.ts`: keep it byte-identical to #320's.
- `.github/workflows/measure.yml`: it stays at 50 and 64 (section 7).
- `measure/baseline.json`, `tooling/measure-guards.test.ts` and CLAUDE.md.
- **Not in this PR:** F8; a name search; windowing "עוד לא קיבלו קישור"; the forms' hidden inputs; Button's classes; dropping a shape after load; a separate window for the expired invites (default 1's alternative).

## 6. Tests and proof

### Unit: `people-pack.test.ts` (commit 3)

- **Round trip:** `unpackPeople(packPeople(x))` deep-equals `x` plus counts. The cases:
  - the twin's teams as TeamView would pack them: owner; manager with `ownerOnly: ["manager"]`; `?state=view`; demo (no invites); the accountant (files-only: no invites, phones null);
  - file tags for holder and team, with and without complete;
  - an edge fixture:
    - names that are null, or contain `"`, `\`, a leading `$`, `<`, `&` or `׳`;
    - a photo;
    - every role, a named role, and an archived one;
    - pending, open and expired invites;
    - a member with no phone;
    - every `can` combination;
    - an empty team.
- Order is kept. The result is identical after `JSON.parse(JSON.stringify(pack))`. `pack(unpack(pack))` equals `pack`.
- Each userId and invite id appears exactly once in the pack's JSON, and the labels are deduped.
- The counts equal `buildTeam`'s for the same team.
- **Privacy pin:** no `addressForm`, named-role id, `archived`, `expiresAt`, `linkPending` or perms key, and no ISO time. A files-only pack has no phone and no invite.
- An unknown label, state or tag place throws.
- **Size guard:** a generated 300 (301 members, 130 invites) stays at or under 90 B a member and 100 B an invite as JSON, and at or under 40,000 B. The model gives about 84, 93 and 37,000.
  - **Generate look-alikes, never the seed's own values** (`tooling/measure-guards.test.ts` reads this file too). Do as #320's `app/(app)/clock/team/team-pack.test.ts` does:
    - uuids of the same length under another prefix, for example `` `72000000-${block}-4000-a000-${String(n).padStart(12, "0")}` `` (not `5ca1e300`, and not step 2's `71000000`);
    - numbers of the seed's length outside its `555-01xx` block, for example `` `+12015559${String(n % 1000).padStart(3, "0")}` `` (12 characters, like `+12015550135`; `5559…` never matches the guard's `55501\d\d`);
    - names shaped like the seed's: a first name, a family name and a three-digit number.
  - A test may not import `measure/` either, so the data is generated here.

### Component: `team-people.test.ts`

It renders `TeamView` with `renderToString` under `NextIntlClientProvider` (he), with `next/link` mocked, as `team-view.test.ts` does.

**Commit 4 (nothing visible)**
- Two `/team/<id>` links per member (list and table) and one `tbody tr` per person.
- `data-invite-cancel` twice per deletable invite.
- `xl:hidden` on FileColumns, and `hidden xl:block` on the table's wrapper.
- A named role reads "שם (בסיס)" in both shapes. An archived named role's invite has its line, no new link, and its delete, in both shapes.
- A manager with `ownerOnly: ["manager"]` gets no "קישור חדש" for a manager invite, and still its delete.
- Files-only: no phone anywhere, no invites, and rows lead to `/team/<id>/file`, or to `?as=accountant` with `fileQuery`.
- `fileFilter: "missing"` draws only those members in both shapes, and no invites.
- File lines and cells, including change_due's ltr date, match `team-view.test.ts`'s expectations.

**Commit 5 (the window)**
- 42 members: 40 `li[data-team-row]` in the members list and 40 member rows in the table, with one `[data-team-more="members"]` per shape reading "הצגת עוד 2 אנשים", over the same 40 ids.
- 41 members: all drawn, no press. 0 members: no press.
- 42 listed invites and 2 pending: 40 listed rows and "הצגת עוד 2 הזמנות" in the lists, with the pending drawn whole. The table has 2 pending rows, 40 invite rows, the press row, then the members.
- 41 open and 3 expired invites: the 3 expired are not drawn in either shape, and the press says 4. (This pins today's order inside the window, as default 1 describes it.)
- A press row's `colSpan` equals the head's `th[scope=col]` count: 5 for the owner, 8 for a holder with files, 4 read-only, 5 for the accountant.
- A choice over 50 members, 45 of them missing, gives 40 drawn and "הצגת עוד 5 אנשים".
- `data-team-row` is on every list `li` and every table `th[scope=row]`, and on no pending row.
- No `aria-expanded`.
- **The windows are held above the swap.** Vitest has no DOM, so state can't be driven here. A pin reads `team-people.tsx` and checks that `useShowRest()` is called exactly four times, all inside `TeamPeople`'s own body, and that `Members`, `Invites` and `Everyone` call it nowhere (they take `rest` as a prop). The pin's comment says why: TeamBody's two orders remount those components when the invites go from some to none. The twin's stand-in actions never remove an invite, and the real stack's seed is too small for a window, so no e2e can make that swap with a window open.

**`team-view.test.ts`** stays green unchanged except for `fileQuery`. It is the guard on the words in every shape. The `person-row.test.ts` mark test is in commit 2.

**One-time, not kept (commit 4):** `TeamView` copied from main against the branch's, through `renderToString`, must give **byte-identical HTML** on:
- every twin state: default, `?state=demo`, `?state=view`, `?file=holder|manager|accountant`, with and without `&complete=1`, and `?resend=refused`;
- the view-as twin, manager and named;
- a manager with `ownerOnly`;
- an archived named-role invite;
- generated 30 and 300 (look-alike ids and numbers, as in the unit test, in a scratch file outside the repo).

Report it in the PR. At commit 5, the only difference allowed is the `data-team-row="…"` attributes, for lists of 41 or fewer.

### E2E

`pnpm e2e` runs at 390, 820 and 1440 against `pnpm build` and the local stack.

**`e2e/team.spec.ts`**, a new owner test (commit 4), using `flightOf` and `timesIn` from `e2e/flight.ts` unchanged:
- `html = await (await page.goto("/team")).text()`, then `flight = flightOf(html)`.
- First, on main, record:
  - how often one seeded member's uuid appears in the flight (not the viewer, and one the tests leave alone): expect about 4;
  - OPEN's invite id: expect about 13;
  - its E.164 and `050-000-0901` forms.
- After:
  - the member's uuid once;
  - OPEN's id once;
  - its E.164 once;
  - `050-000-0901` 0 times in the flight.
- The flight holds neither `px-5 py-3 border-line border-t` nor `person-row-link`. Check on main that both come from this view only, by comparing with `/home`'s flight.
- At 390 and 820 the visible list link opens `/team/<id>`, and at 1440 the table's link does.
- From before the load to the end: no `pageerror`, and no console error matching `/Minified React error #4(18|19|21|22|23|25)|hydrat/i`.
- `expectCleanPage`.

**`e2e/wording.spec.ts`** (commit 4): one test, as the demo's manager (`MANAGER`, as the file's other tests), checking both sources of words in the shape each width shows:
- Add an open invite with `inviteToDemo({ name, phone: "+972500000951", role: "worker" })` (a number no other spec uses), then set two of the demo's words:
  - `app.team.roles.worker`: a label made on the server, inside the pack;
  - `app.team.state.open`: a word the island draws, in both shapes (`InviteBadge`, in the invites list and in the table's status column).
- Open `/team` and check that both sentences are visible (`.filter({ visible: true })`) at every width: the role on a worker's row and on the invite's, the state on the invite's badge.
- In `finally`: clear both words with `setDemoWording(key, null, base)` and remove the invite with `removeDemoInvites(["+972500000951"])`.
- Not `app.team.state.member`: only the desktop table draws it (`team-view.tsx:851`), so at 390 and 820 it is in the hidden shape alone.

**`e2e/design.spec.ts`**
- Commit 4: `/design/shell/team`'s flight has no `px-5 py-3 border-line border-t`.
- Commit 5: add `/design/shell/team?state=many` and `/design/shell/team/crowd-01` to the checked pages at `:223-266` (axe, overflow, touch targets, a clean console). Add a new test on `?state=many`, which listens for `pageerror` and console errors throughout:
  - **At 390 and 820:**
    - The invites list shows 40 rows and "הצגת עוד 2 הזמנות". The members list shows 40 and "הצגת עוד 8 אנשים". Each visible press is at least 44 px tall.
    - `.focus()` on the members' press, then Enter, draws 48. The press is gone, and the focus is on the 41st member's `li`, which is `toBeInViewport()`.
    - No document, RSC or action request to `/design/shell/team` follows the press.
    - A mouse press on the invites' button draws 42 rows, Ron's expired badge among them.
    - A crowd member's row opens their twin page, not the not-found screen.
  - **At 1440:** the table has 2 pending rows, 40 invites, the invites' press row, 40 members and the members' press row. Enter on each draws the rest, with the focus on the first new row header, in view.
  - A reload brings back 40 and 40.

**Must stay green unchanged**
- `team.spec`.
- `team-a11y.spec` `:89`, `:142`, `:170`, `:236`, `:269`, `:293` and `:319`: the undo focus, new-link focus, said elsewhere, refusals, crossing shapes, and one person at a time.
- `team-pending-links`, `team-changes`, `team-invite` and `team-import`.
- `employee-file-holders` (the lines and filter on `/team`) and `file-a11y`.
- `view-as`, `roles`, `profile`, `enter`, `first-steps`, `business-switch` and `console-people-import`.
- The real-stack seed is small, so nothing is windowed there.

### Checks before every push

1. `pnpm lint:fix`.
2. `pnpm check`, unpiped: Biome, typecheck, vitest, and the Hebrew-literal, boundary, parity and measure-guard checks.
3. `pnpm build`, for commits 4–6.

Push in a separate step.

### Proof that nothing else looks different

The session does this, not the build agent.

- Build `origin/main` and the branch, and run `next start` on 3100 with headless shell 1248.
- **Computed styles:** run step 1's comparison of every `/design` twin at 390, 820 and 1440. It reads about 75 properties of every element and of its `::before` and `::after`. It must include the team twin's states (default, demo, view, the three `file=`, `&complete=1`, `resend=refused`), its person pages, and the view-as twin.
  - Expected: no difference on any page present in both builds.
  - `?state=many` and the crowd's person pages are new, so they are only screenshotted, at the three widths, for the PR and the decisions page.
- **`<main>`'s HTML,** with the flight scripts stripped and the values of the forms' `$ACTION_*` hidden inputs normalised. Those differ between builds and with the component path (section 11).
  - At commit 4: byte-identical on the twins, and on the local stack's `/team` at 300 (`pnpm measure:seed`, then `pnpm measure:clean` afterwards).
  - At the tip: identical on the twins once `data-team-row` is stripped. At 300, the only differences are the rows past each 40th, the presses and `data-team-row`.
- **Locally, once:** a new link's action answer at 300 is about 0.9 MB smaller decoded.

## 7. The measuring

### Before and after

- **Before:** commit 1 alone, labelled `measure`. **After:** commit 6, labelled again on the same day, with main not merged in between.
- **Gate before:** team at 300 shows at least 3.3 MB opened and at least 14,000 elements. Otherwise the data differs, so stop.
- **Gate after:** if team at 300 shows more than 1.75 MB opened, a flight over 1.1 MB, or more than 4,500 elements, stop and re-read before writing the docs.

| team, owner, 300, 820 | Before (expected) | After (expected) |
|---|---|---|
| documentDecoded (opened) | about 3.4 MB | **about 1.53 MB** (1.45–1.6) |
| flightDecoded | about 1.9 MB | about 0.99 MB: messages and frame about 0.95, the page about 0.04 |
| markupDecoded | about 1.3 MB | about 0.47 MB: the frame 0.17, the page 0.30 |
| documentSent (gzip) | about 322 KB | about 255–285 KB. Step 2 saved 51 KB for 1.78 MB; the repeated rows compressed well |
| domNodes | about 14,527 | **about 3,400** (3,350–3,800) |
| hiddenNodes | about 7,410 | about 1,800: the table's about 1,517, 160 inputs of the drawn forms, the frame's 121 |
| jsSent | read it | +5–10 KB (the island, the pack's unpack, `firstShown`) |
| Ready on the slowed phone | about 5.7 s | lower, but not promised: the server's part is untouched |
| The "person" press (now a manager's page) | read it (new target) | about the same or faster |
| `team.rest` (new, phone, from 100) | none | read it. Past about 1 s, it feeds Orel's default 2 |

**The arithmetic.** Markup of the page's part, after:
- the header: 1,943;
- the providers: about 345;
- the FileColumns wrapper: 79;
- the lists' invites: 1,334 (the section, title, note and import) + 40 × 3,139 = 125,560 + the press about 700 + `data-team-row` 40 × 53 = 2,120, which makes **129,714**;
- the lists' members: 270 + 40 × 494 = 19,760 + 700 + 2,120, which makes **22,850**;
- the table: 1,934 (wrapper, head, notes) + 40 × 3,231 = 129,240 + 40 × 683 = 27,320 + 80 × 53 = 4,240 + two press rows about 1,700, which makes **164,434**;
- **in all about 319,500 B**, from 1,188,288.

Flight of the page's part, after:
- the pack: about 37,000 decoded;
- the header: 1,105;
- the root row, about 20 client references, 3 server references, the island's props and FileFilter: about 3,000;
- in all **about 41,100 decoded, or about 44,500 escaped.** With about 15 script wrappers of 43 B, **about 45,200 B**, from 1,142,411.

Totals:
- The page's part: about 364,700 B (0.35 MB), so −1,966,000 B (−1.87 MB).
- **Opened: 3,565,158 − 2,330,699 + 364,700 = 1,599,159 B, which is 1.53 MB.** It is 1.48–1.58 for the rounding of 3.4, and ±0.05 more for the model.
- flightDecoded: 1.9 − (996,668 − 41,100) / 1,048,576 = 1.9 − 0.91, about 0.99 MB.
- markupDecoded: 1.3 − (1,188,288 − 319,500) / 1,048,576 = 1.3 − 0.83, about 0.47 MB.

Elements:
- the page's part: the header 13 + the lists (1,120 + 22 + 1 = 1,143, and 360 + 4 + 1 = 365) + FileColumns 1 + the table (31 + 1,120 + 360 + 2 × 3 = 1,517), about 3,040;
- plus about 15 scripts and the frame's 309: **about 3,360**.
- The run had 1,041 elements at 300 (387 hidden) that the reader could not place. If part of them is DOM that scales with rows, add up to about 440. Hence 3,350–3,800.

By commit:
- Commit 4 alone: the flight goes to about 45 KB, and the markup is unchanged. That gives about 2.35 MB and about 13,100 elements.
- Commit 5 brings it to about 1.53 MB and about 3,400.

**Default 1's alternative, for the decisions page (not built).** Drawing every expired invite, with the open ones windowed on their own, adds the 30 expired rows to each shape at 300: 30 × (3,139 + 3,231) = 191,100 B and 30 × 28 × 2 = 1,680 elements. That is about **1.71 MB and about 5,080 elements**, and on a phone the people start about 30 invite rows further down.

**At 30** (31 members and 13 invites, so nothing is windowed):
- Markup 125,206 + `data-team-row` 88 × 53 = about 129,900.
- The page's flight goes from 120,487 B as scripts to about 8,850.
- The page's part goes from 245,693 to about 138,750 B (−0.10 MB).
- **Opened 1.3 → about 1.2 MB.** Elements 1,702 → about 1,670 (35 scripts become about 3). Hidden about 840–850.

**Expected not to move:** every other screen's sizes, apart from about 200 B of messages each.

### Measuring changes

**1. Commit 1 (no size change):** the `team` screen's press opens a manager the window always draws (the `team` screen in `measure/screens.ts`, about `:412-428` once #322 is in).

```ts
interaction: {
  name: "person",
  make: ({ run }) => ({
    // A manager's page, the scheduler's: among the first rows in every
    // shape, where the window of 40 always draws it (the heavy pages,
    // step 4). The worker's own pages stay `team.person`'s.
    press: (page) => click(page, `main a[href="/team/${run.viewers.scheduler.id}"]`),
    shown: { at: `/team/${run.viewers.scheduler.id}`, selector: CONTENT },
  }),
},
```

- Why: worker 100, "שירה-רבקה בדיקה-ארוכה 100", sorts near the end of 295 workers by name. Behind the window the press would time out as a note.
- The scheduler is `managers[0]` (`measure/scale/shape.ts:708`). Managers sort right after the owner, so the scheduler is among rows 2–5 at every size (1 manager at 30, 4 at 300).
- `team.person` keeps `run.targets.person`.
- `screens.test.ts` pins the new target.
- The before, measured on this commit, uses the same target as the after. That is the reason for a same-day before.

**2. Commit 6: the agreement** (`measure/agree.ts`, the `team` entry, about `:495`). Today the desktop's distinct member links must equal the database's 301 active members. With 40 drawn that would be a hard failure. So it now reads the press too. `visibleIn` collects only visible matches, so at 1440 it reads the table's press, not the hidden list's:

```ts
collect: () => ({ selector: `main a[href^="/team/${PREFIX}"], main [data-team-more="members"]` }),
shown: (seen, words) => {
  const links = seen.filter((one) => one.href !== null);
  if (links.length === 0) return counted(seen);
  const drawn = new Set(links.map((one) => one.href)).size;
  const press = seen.find((one) => one.href === null);
  if (!press) return { total: drawn };
  const rest = pluralCount(words.app.team.members.showRest, press.text);
  return rest === null
    ? { total: null, note: "the press under the people said no number" }
    : { total: drawn + rest };
},
```

- At 300 that gives 40 + 261 = 301. At 30 it is 31 links and no press.
- `agree.test.ts` covers three cases:
  - 301 links and no press gives 301;
  - 40 links plus "הצגת עוד 261 אנשים" gives 301;
  - an unreadable press gives null with the note.

**3. Commit 6: `team.rest`**, right after `team`:

```ts
// The team, then everyone: each list draws its first 40 and a press for the
// rest (the heavy pages, step 4). Ready as the team is, at its last member
// link drawn, committed with the press in the same part, so the press comes
// after the page's script listens.
{
  key: "team.rest",
  viewer: "owner",
  weight: "screen",
  widths: ["phone"],
  path: () => "/team",
  ready: () => ({ selector: `a[href^="/team/${PREFIX}"]` }),
  actions: 0,
  opens: "nothing",
  interaction: {
    name: "teamRest",
    // From 100 people: at 30 the 31 members are drawn whole.
    from: 100,
    make: () => ({
      press: (page) => click(page, '[data-team-more="members"]'),
      shown: { selector: "main li[data-team-row]", more: true },
    }),
  },
},
```

- **Not ready on the press.** At 30 there is none, so the screen would never be ready.
- **`measure/words.ts`:**
  - the screen: he "הצוות, כל האנשים", en "the team, everyone";
  - the interaction `teamRest`: he "הצגת כל האנשים בצוות", en "showing everyone on the team". `everyone` is already `documents.send`'s.
- **`measure/compare.ts`:** `QUANTITY` gets `"team.rest": "memberships"`, as `team`'s (and as `clock.team.rest` follows `clock.team`). It is not in `DATED`.
- **`screens.test.ts`:**
  - the key list (`:135-`) gets `"team.rest"`;
  - `team.rest`'s ready and phone-only pinned;
  - **#322's pin "presses for every answer from 100 people" changes.** It expects `interaction.from` to be undefined on every screen but `"availability"`. Its exception list becomes `["availability", "team.rest"]`, with its comment ("Every other press is made at every size") kept true.
  - `team.rest` is pinned as that test pins `availability`: `from` is 100; `pressedAt(spec, "phone", 30)` is false; it is true at 100, 300 and 600; false on the tablet and the desktop; and `pressedAt(spec, "phone")` (the estimate's, with no size) is true.
  - The same shape check as `availability`'s: the shape's active members at 30 (31: the 30 staff and the accountant) hold none back (`firstShown(members, false, 40).hidden` is 0), and at 100 (101) some (61). Count them as `activeMembers` does: staff who haven't left, plus the accountant.
- **`docs/measure.md`:** a row in the screen table (about `:239`).

**The run's time**
- After #320 `runEstimate(SCREENS, 3)` is 2,952,000 ms, and after #322 it is 2,956,000.
- `team.rest` adds 24,000: one throttled phone load of 20,000 and its press of 4,000 (`ESTIMATE_MS`). The estimate counts a press at every size, and a phone-only screen has no desktop agreement. That makes **2,980,000 ≤ 3,000,000**, the screens job's 50 minutes.
- So `.github/workflows/measure.yml` stays at #320's budget 50 and timeout 64. The budget test (`screens.test.ts`, "is estimated inside measure.yml's budget…", about `:775`) must stay green.
- **The PR must come after #320 and #322.** Count from main's own number once both are in. If the test fails there, raise to 51 and 65 (≤ 70) in commit 6, with the comment, or drop `team.rest`.

The numbers go in the PR description and in the new `docs/measure.md` section, with both run ids.

## 8. Commits, in order

0. **Before commit 1:** with #322 merged, run `git merge origin/main`. There are no conflicts: this branch has no commits yet. Check that `e2e/flight.ts` is #320's.

1. **The plan and the measuring target only.**
   - Contents: `docs/agent/plans/heavy-team-plan.md`, the `team` press on the scheduler, and its pin in `screens.test.ts`.
   - No app change, so no size change.
   - Push it alone, open the PR as a draft, and add the `measure` label: this is the same-day "before". Note the run's id.

2. **PersonRow's marks:** `packages/ui/person-row.tsx`, its test and the README line. Nothing uses them yet.

3. **`people-pack.ts` and its test,** with look-alike ids and numbers. Nothing uses them yet.

4. **Everyone drawn from one copy (nothing visible).**
   - `team-people.tsx`, `team-view.tsx`, `useFileChoice`, and the `fileQuery` prop with the twin's page and `team-view.test.ts`.
   - `team-people.test.ts` (commit 4's cases).
   - The e2e flight and React-error test in `team.spec.ts`, the class-string check in `design.spec.ts`, and the `wording.spec.ts` test.
   - The one-time byte-identical check, reported in the PR.

5. **The window (the only visible commit).**
   - `FIRST_SHOWN`, `useShowRest` (four windows, held in `TeamPeople`), `ShowRest`, `rowTarget`, `data-team-row`, and the table's press rows.
   - The two message keys.
   - The twin's `?state=many`, `many.ts`, and the twin's person page finding the crowd.
   - `team-people.test.ts` (commit 5's cases, the window pin included) and the `design.spec.ts` pages and test.
   - It can be reverted together with commit 6, whose agreement reads its message key.

6. **Measuring the press and the agreement.**
   - `team.rest` with its words, `compare.ts`, the screen-test list, #322's `from` pin amended, `agree.ts` and `agree.test.ts`.
   - Commits 2–6 may be pushed while the before runs. A push never starts the measuring, and the run measures the commit its label event named.
   - **Label again only after all four jobs of commit 1's run have finished** (screens and clock, at 30 and at 300). The concurrency group `measure-<ref>-true` cancels in progress.
     - Wait with `tooling/agent/ci/wait-jobs.sh` or `wait-many.sh`, started in the background.
     - First note the before's team numbers at 30 and 300.
   - Then remove the `measure` label and add it again: this is the "after".

7. **Docs, after reading the run.**
   - `docs/measure.md`: "הדפים הכבדים, שלב 4: הצוות", the screen table, the run ids and the day;
   - item 4 of the f3 plan's list, marked built;
   - the HANDOFF section 6 table and item;
   - ROADMAP item 82;
   - `docs/agent/LOG.md`;
   - the decisions page, with the defaults below and the screenshots of `?state=many`. Who is drawn first is described as in section 3.10: the owner, the managers, then the staff by name, the shift leads among them; the accountant last.

Every commit passes `pnpm check`. Commits 4, 5 and 6 also pass `pnpm build`. Each message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## 9. Risks

1. **The visible change is Orel's call.** An owner of a big team could miss rows behind the press, though the subtitle and each button give the counts.
   - **At 300 the expired invites, the ones that need a new link, are all behind the invites' press,** after 60 more open ones, while the line under the press asks the owner to act on them. This holds for any business with more than 40 open invites. Default 1 names it, with its alternative (about +0.18 MB and +1,700 elements at 300).
   - Find-in-page misses undrawn rows until the press.
   - It is one constant, and reverting commits 5 and 6 removes it.
   - A name search is the natural follow-up: the pack is already in the page, so it needs no request.
2. **The measuring breaks without commits 1 and 6.**
   - Without commit 1, the person press times out on worker 100.
   - Without commit 6, the desktop agreement fails hard (40 against 301).
   - The before must be commit 1's run, on the same day as the after.
3. **The run's time.** 2,980,000 of 3,000,000 ms leaves 20 s. If #322's merged estimate is higher, or anything else lands first, go to 51 and 65, or drop `team.rest`, and say which in the PR.
4. **Merge order.** This PR depends on:
   - #320: `e2e/flight.ts`, and the budget of 50 and timeout of 64;
   - #322: `firstShown`, `ScreenInteraction.from` and its pin, and the crowd.

   It overlaps them in `measure/screens.ts`, `words.ts`, `compare.ts`, `screens.test.ts`, `e2e/design.spec.ts` and the docs. It must not land before #322.
5. **Two sources of words.**
   - Role labels and the file's words are made by the server's `translator(currentWording())`.
   - Everything else comes from the client's `WordingProvider`. Both use the same `mergeWording`.
   - `wording.spec.ts`'s new test guards it with one word of each, both visible at every width.
   - When F8 trims messages per route, `/team` must keep `app.team.*` (state, columns, link, cancel, pending, invites, members, file.filter, import.entry, import.entryHint, noName and the two `showRest`).
6. **Hydration.** The island renders only from the pack and server-made nodes, with no `Date`, Intl date or list code, or width. React 19 recovers from a mismatch silently, so the new e2e tests listen for React's errors.
7. **Byte-identical HTML is commit 4's guard.**
   - React's `$ACTION_KEY` value is a hash of the component path, and the island adds components to it. The action ids may differ between builds. So the `$ACTION_*` input values must be normalised before comparing.
   - Any other difference means something moved that shouldn't have: stop.
8. **Structure must not change with the window.**
   - The press sits under the card, or as its own table row. The rows are never wrapped differently while windowed.
   - Otherwise a press would remount the 40 drawn rows: a ResendLink's own state and the focus with them. `InviteLinks` would still keep a made link.
9. **Where the windows live.** TeamBody's two orders remount `Invites` and `Members` when the invites cross zero. The windows are held in `TeamPeople` for that reason, and a pin keeps them there; no test can drive the swap with a window open (no DOM in vitest, no window on the real stack's seed, no removal on the twin). One server-side change still resets them: the filter's wrapper appearing with the first file status, as it resets every state under TeamBody today.
10. **Focus.** It relies on three things, the same as step 3:
    - ShowRest being its own component;
    - the other shape's copy having no box (`firstOnScreen`);
    - new rows being drawn where the press was.

    The e2e checks `toBeInViewport()` at three widths.
11. **A press draws a lot at once:** about 2,350 elements for 261 members, or about 2,520 with 90 forms for the invites, on a phone. `team.rest` measures the members' press only. The invites' press is unmeasured.
12. **"עוד לא קיבלו קישור" is not windowed.** A business onboarded through the console's wizard with hundreds waiting would still draw them all. The 300 seed has none.
13. **The file's words travel for every member while the module is on:** about 0.15 MB at 300, unmeasured, because the seed has the module off. Packing them as text is the follow-up.
14. **What stays:** the forms' hidden inputs (80 forms × 4 at 300, about 31 KB) and both shapes in the HTML. Elements stay above 3,000 because both shapes are drawn.
15. **Deleting while windowed** shows 39 rows until the action's `refresh()`, then the 41st slides in.
16. **API changes:**
    - `TeamView`'s `fileHref` becomes `fileQuery`. Only the twin uses it; a later caller needing another shape needs a new prop.
    - `PersonRow` gains data-* marks. Step 1's computed-style comparison covers it.
17. **The measure guard.** Any seed id prefix or `555-01xx` number that slips into `app/` or `e2e/` (a test's data, a comment) turns `pnpm check` red. Tests use look-alikes (section 6).
18. **The estimates are about ±0.1 MB.** The floor comes from a rounded 3.4 MB, and the pack is modelled. The run's 1,041 untraced elements make the element count 3,350–3,800.
19. **Kept state:** an opened list stays open on Back, by design (`preserving-ui-state.md`). This goes on the decisions page.
20. **CSS scanning.** Since #321 the class scanner reads the app's own files, not the docs. This plan still names only class tokens that already exist.

## 10. Defaults to put to Orel (decisions page, in plain words)

1. **On the team screen, a list of more than 41 shows its first 40, and the rest are one press away.** This applies to the invites and to the people, on every device. Nobody in the pilot sees it.
   - The lists keep their order. The people: the owner, the managers, then the staff by name; the accountant last. The invites: those still waiting for the person to join first, the expired ones last.
   - **So in a business with more than 40 waiting invites, the expired ones, which need a new link, are behind the press.** The line under the press still says how many expired.
   - Alternatives:
     - always show the expired invites, with only the waiting ones behind a press: about 0.18 MB more at 300, and on a phone the people start about 30 rows further down;
     - everything, as today: a page about 38,000 px long on a phone at 300 people;
     - a smaller first part.
2. **The press shows all the rest at once.** The alternative is 40 more on each press, if the measured press is slow on the phone.
3. **Opened lists stay open while the screen is kept for going back.** A fresh visit starts again at 40.
4. **"עוד לא קיבלו קישור" always stays whole.** It is the list you work through one person at a time.
5. **The measuring:** "opening one person" now opens a manager's page instead of a worker's, and one more phone screen is measured (showing everyone). The job's time stays at 50 minutes.
6. **Next, not in this PR:**
   - a search by name or number above the team, from 42 people;
   - the messages floor (F8, about −0.45 MB on every screen);
   - Button's styles written once (an app-wide PR).

   Also not taken here:
   - buttons that work with JavaScript turned off stay (about 31 KB at 300);
   - drawing only the device's own shape after the page loads.

## 11. Checked in the code while choosing

1. **The floor is 1.18 MB at 300** (3,565,158 − 2,330,699 B), not 1.1. So the window's result is about 1.53 MB, not disclose's 1.45, and the island's about 2.27–2.35.
2. **Commit 4's HTML is byte-identical only once the `$ACTION_*` input values are normalised.** React writes `$ACTION_KEY` as a hash of the component key path, which includes the new client components' names. Action ids can differ between builds. The island design's guard missed this.
3. **The twin has 8 members** (`app/design/shell/data.ts:212-238`), not 10. So `?state=many` reads "הצגת עוד 8 אנשים". Ron, the expired invite, is behind the invites' press there.
4. **The press is outside the card, not inside as in steps 2–3.** `PersonList` is the card itself (a `ul`), so putting the press inside would need a different wrapper while windowed. That would remount the drawn rows on a press.
5. **`team.rest` can't be ready on the press**, because there is none at 30. It is ready on the member link, as `team` is, and its press uses #322's `from: 100`.
6. **The interaction name `everyone` is taken** (`documents.send`), so it is `teamRest`.
7. **`team.person` and the person press read `run.targets.person`.** Only the `team` screen's press moves to `run.viewers.scheduler.id`. Managers sort second, after the owner (`ROLE_ORDER`, `packages/domain/team.ts:108`).
8. **The agreement can read the press.** `agree.ts` already returns `{ total, note }`, has `pluralCount` (`:154`), and collects only visible matches (`visibleIn`). The change is confined to `team`'s entry.
9. **A files-only reader gets no phones from the database** (`public.team_phones` needs `team.view`, migration `20261115001300_roles_team.sql:84-97`). So nulling them in the pack changes nothing on screen.
10. **`{year}` in `team.file.columns.form101` is a plain ICU argument,** written as `String(value)`. Moving it to the island can't change "2026".
11. **`file-lines.tsx` is used only by `team-view.tsx`.** Making the file's words on the server as nodes keeps it untouched, rather than island's ±90-line `fileFacts` rewrite. The bytes it would save don't show at 300, because the seed has the module off.
12. **#320 is merged on main as `66a8c4fb`,** with `e2e/flight.ts` and the 50/64 budget. #322 is open, and has merged #320 and #321 into its branch. Its `firstShownOfBoth` is not used here: the team's table lists invites first.

## 12. What the critic's read changed

The critic read the first draft against the code and raised seven problems. Each was checked in the code and is real; none was dismissed.

1. **The pack's size test would have failed `tooling/measure-guards.test.ts`.** That test reads every file under `app/` (and `e2e/`, `packages/`…), tests and comments included, and fails on the seed's id prefix and on any `+1 NPA 555-01xx` number; the draft asked for "seed-shaped uuids … and `+1201555…` numbers", and `+12015550135` matches. Now: the test generates look-alikes of the same length under another prefix and outside the block, as #320's `team-pack.test.ts` does; the seed's example rows stay in this plan; "Before you start", section 3.2, section 6 and risk 17 say so.
2. **#322's pin "every other press is made at every size" would have failed with `team.rest`'s `from: 100`.** Its loop expects `from` undefined on every screen but `"availability"`. Now: commit 6 makes the exception list `["availability", "team.rest"]` and pins `team.rest` as `availability` is pinned, with the shape check (31 members hold none back at 30, 101 hold 61 back at 100) (section 7).
3. **The wording test checked `app.team.state.member`, which only the desktop table draws** (`team-view.tsx:851`), so at 390 and 820 it sits in the hidden shape. Now: the island's word is `app.team.state.open`, drawn on an invite's badge in both shapes, with an open invite added through `inviteToDemo` on an unused number and removed afterwards; the server's word stays `app.team.roles.worker` (section 6).
4. **At 300 every expired invite is behind the press, while the line under it asks the owner to act on them.** `buildTeam` lists open before expired, so the first 40 drawn are open ones. The build keeps today's order and one window per list (step 3's rule, the smallest page), and the consequence is now said plainly: in section 3.6, section 4, risk 1 and default 1, with the alternative (only the waiting ones behind a press, the expired always drawn) and its cost, about +0.18 MB and +1,700 elements at 300. A component test pins the order inside the window, and the twin's `?state=many` shows it.
5. **An opened list would have closed again when the invites go from some to none, or back.** TeamBody's two orders are unkeyed siblings, which React remounts when the count crosses zero, and the draft's windows lived inside `Members` and `Invites`. Now: the four windows are held in `TeamPeople`, above the swap, and passed down as props; a pin in `team-people.test.ts` keeps them there, since no test can drive the swap (section 3.6, section 6, risk 9).
6. **The twin's `?state=many` linked 40 crowd members to the not-found screen.** The twin's person page finds people in `teamMembers` only (`[person]/page.tsx:90-91`). Now: it also looks in `manyMembers`, drawing the defaults it already has for someone with no profile; `design.spec.ts` opens a crowd member's page and adds `/design/shell/team/crowd-01` to the checked pages (sections 3.8, 5, 6).
7. **The description of who is drawn first was wrong.** In the seed the shift leads are workers holding a named role (`measure/scale/shape.ts:1050-1061`), so they sort by name among the 295 workers, not as a group after the managers. Now: the 40 are the owner, the 4 managers and the first 35 workers by name, and the accountant is last, behind the press (sections 2, 3.10, 4, the docs in commit 7, and the decisions page).
