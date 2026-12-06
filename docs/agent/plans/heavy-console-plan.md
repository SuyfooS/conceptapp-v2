# Heavy pages, step 5: the console's page of a business

Written 2026-12-06 in a live session. It draws on three designs (island, window and split), on a trace of the page at 300, on a reading of the code at `66a8c4fb` and at `origin/main` `792d4559`, and on a critic's read of a first draft against the code. The critic found three problems. All three were real and are fixed below. Checking them turned up a fourth, about step 4, also fixed (section 12).

It follows these plans:
- step 2 (#320): `docs/agent/plans/heavy-clock-team-plan.md`;
- step 3 (#322): `docs/agent/plans/heavy-availability-plan.md`;
- step 4, the team, not merged yet: `docs/agent/plans/heavy-team-plan.md` on `chat/heavy-team` (its worktree `.claude/worktrees/heavy-team`, plan `25d90092`, code up to `662479f6`). This plan uses none of step 4's code. Section 3.8 says where the two differ and why.

This is item 5 of "The heavy pages" in `docs/agent/plans/f3-pay-pack-plan.md`.

- Worktree: `C:/Users/Suyfoo/Desktop/Projects/ConceptAppV2/.claude/worktrees/heavy-console`.
- Branch: `chat/heavy-console`. It sits at `66a8c4fb` (#320, with #321 under it) and has no commits of its own. Main is now `792d4559` (#322).
- One PR. It doesn't wait for step 4. Whichever of the two merges second merges main into its branch first. They overlap only in docs and messages (risk 10).

**Before you start**
- Read CLAUDE.md, AGENTS.md, and `docs/HANDOFF.md` sections 5 and 6.
- Read `node_modules/next/dist/docs/01-app/02-guides/preserving-ui-state.md` before relying on how Next keeps state. The stack is Next 16.4.6 with cacheComponents (Activity keeps up to 3 screens for Back) and React 19 with the React Compiler on.
- This PR follows four things on main. Use their merged shape:
  - `firstShown` in `packages/domain/first-shown.ts` (#322), with its +1 rule;
  - step 3's `useShowRest` and `ShowRest` in `app/(app)/schedule/availability/team/team-answers.tsx`. This PR copies their shape;
  - step 2's rule of a plain update while an action is on its way (`app/(app)/clock/team/confirm-card.tsx`, `onShow`, about line 209);
  - `flightOf` and `timesIn` in `e2e/flight.ts` (#320). Don't change that file.
- **The test business's ids and numbers never go into `app/`, `e2e/`, `packages/` or any other folder that `tooling/measure-guards.test.ts` reads.** That includes tests and comments. The guard fails `pnpm check` on:
  - the seed's id prefix;
  - any number in the seed's `+1 NPA 555-01xx` block;
  - any number in the import's own block (`050-000-6100` to `6399`, in any of its forms).

  The figures in this plan stay in this plan, because `docs/` is not read. Tests use look-alikes (section 6).
- Stage files by name, never with `git add -A`.
- Local Node is 20.11. Put the portable Node 22 at the front of PATH and run pnpm through corepack. Run `pnpm check` unpiped, and push in a separate step.

Units: 1 MB = 1024² B and 1 KB = 1024 B, as in `measure/budgets.ts`. Every MB figure here is MiB.

## 1. Goal

At 300 people, the console's page of a business (`/admin/businesses/[slug]`, used by the ConceptApp team) is **3.0 MB** opened, which is the line where "broken" starts. It has **12,658 elements**, over the 6,000 where "slow" starts. About 1.95 MB of it is the people section.

The target is about **1.7 MB** opened and about **7,100 elements**, with these limits:
- **one visible change, and only past 41 members:** the first 40 members, then a press for the rest, then every invite as today;
- no new wait: the press draws from what the page already holds, with no request, and it never waits behind an invite link on its way;
- every action exactly as fast as today;
- the invites, which are what the team acts on, always drawn, and reached sooner than today.

The pilot's businesses (20 to 40 people) see no change. Only their page gets smaller.

Section 9 (risks 1 and 2) and section 10 say what stays out of reach in this PR, and why.

## 2. The cause, measured

From a trace of the 300 document (platform admin; the page is the same at every width). "The page's part" is the people section with everything it draws, plus the page's own cards. The rest of the document is the floor every screen carries: the frame, the head and the messages (F8).

| | Bytes | MB |
|---|---|---|
| Opened, the whole document (run 47587843013) | | 3.0 |
| The page's part: markup | 974,192 | 0.929 |
| The page's part: flight, decoded / as escaped in the document | 944,837 / 1,067,940 | 0.901 / 1.018 |
| The page's part, opened (markup + escaped flight) | 2,042,132 | **1.948** |
| So the floor | | 3.0 − 1.948 = **1.05** (1.00–1.10, since 3.0 is rounded) |

**Inside the page's part.** The flight is escaped at 1.131 times its decoded size (1,037,474 / 917,365).

| | Markup | Flight (decoded / escaped) | Elements |
|---|---|---|---|
| Outside the list and the table (title, count, import, checklist, view-as, roles and access rows) | 28,759 | 27,472 / 30,466 | (inside the 1,048 below) |
| The list's and the table's own wrappers (card, caption, thead) | (in the rows' figures) | 11,805 / about 13,350 | |
| 301 members, both shapes | 407,843 = 301 × 1,355 (list 523 + table 832) | 604,261 = 301 × 2,007 / about 301 × 2,270 | 6,020 = 301 × 20 |
| 130 invites (100 waiting, 30 expired), both shapes | 537,590 = 130 × 4,135 (list 2,017 + table 2,118) | 301,299 = 130 × 2,318 / about 130 × 2,621 | 5,590 = 130 × 43 |
| Everything else in the document, push scripts included | | | 1,048 |
| **Total elements** | | | **12,658** |

The list and the table together are 917,365 B of flight decoded (398,634 + 518,731).

Per person, both shapes, opened: about 3.6 KB for a member (1,355 markup + 2,270 flight) and 6.8 KB for an invite (4,135 + 2,621).

**Why it is heavy.** This is the cause steps 2 and 3 fixed on other screens:
1. **Every person is drawn on the server once per shape.** There is the `PersonList` that is `xl:hidden` (`business-view.tsx:683-706`) and the table that is `hidden xl:block` (`:707-768`).
2. **Every row travels twice.** Both shapes sit inside `PageSection`, a `"use client"` component, so each row goes out as markup and again as a flight element tree. The table's cell classes repeat in that tree for every row, among them the 236-character class of the name cell's link (`:749`).
3. **Each invite has one `InviteLink` per shape.** It is a client component, so its props travel once per shape: `inviteId`, `name`, `phone`, `share` (a path reference after the first), `words`, `renew`.
4. **Identifiers repeat in the row keys.** A member's key is `member-<E.164>-<name>`, so the number goes out twice per member. An invite's id goes out four times: two keys and two props.
5. **About 355 more push scripts.** The trace found one `self.__next_f.push` element per 2.4 to 2.8 KB of flight. About 0.95 MB of row flight is about 355 elements, plus about 15 KB of wrapper text.

**Why the window matters too.** `admin_business` lists every member before every invite (`order by p.place, p.role, p.name, p.phone`: members 0, open or pending 1, expired 2; `supabase/migrations/20261128000200_invite_links_pending.sql:290`). So at 300:
- on a phone, about 301 × 64 px ≈ **19,300 px** of members come before the first invite and its link press;
- on desktop, about 301 × 68 px ≈ 20,500 px.

The 261 members past the 40th cost 261 × 1,355 = 353,655 B of markup (0.337 MB) and 261 × 20 = 5,220 elements.

**The test business at 300**, rebuilt from `measure/scale/shape.ts` by two of the designs:
- 301 members: 1 owner, 4 managers, 295 workers and 1 accountant. The 60 who left are not listed, because their memberships are inactive.
- 130 invites, all workers: 100 invited and 30 expired. None is pending, because the seed never sets `link_pending`.
- Every member has a page link: `getStaffByNumber` maps all 301, and the business is not a demo one.
- At 30 there are 31 members and 13 invites (44 rows per shape). At 600 there are 601 and 200.

## 3. The design

### 3.0 The choice

All three designs were scored against the same measured parts. "Window" draws the invites first and puts members past 40 behind a press, still drawn on the server. "Split" draws one shape at every width, drops the desktop table, and gives members and invites a card each. This plan recomputed each design's numbers from section 2. Scores run from 1 (bad) to 5 (good).

| | Island alone | Window | Split | **Chosen: island + a window over members only** |
|---|---|---|---|---|
| Bytes at 300 | 3: about 2.05 MB, about 12,300 elements | 3: about 2.3 MB, about 7,300 | 5: about 1.45 MB, about 4,800 | **4: about 1.70 MB, about 7,100** |
| What the person feels | 5: identical | 3: two changes (invites first, and a press) | 2: no table on desktop, a new layout | **4: one press, for members past 40; invites reached sooner** |
| PR risk and size | 4: a verbatim move of about 150 lines | 3: a reorder plus windowing | 2: a new layout, many tests rewritten | **4: the move plus a small window** |
| Fit with CLAUDE.md and the design target | 5 | 4 | 2: CLAUDE.md asks for "the full picture (tables…)" on desktop | **5** |
| Accessibility | 5 | 4: the reading order changes | 3: a new structure | **4: one list item more until pressed; the focus handled** |
| Same pattern as steps 2 to 4 | 5: F3's island | 3 | 2 | **5: F3's island plus step 3's window** |

**The choice: the island, plus a window over the members only, in today's order.** The press sits between the members and the invites.
- **The island** does most of the work, with nothing visible. The page's flight goes from about 1.02 MB to about 0.07 MB.
- **The window** takes the elements from about 12,300 to about 7,100. It also brings the invites up from about 19,300 px to about 2,600 px on a phone.
- **Only the members are windowed.** The checklist sends the team to `#people` for the owner's waiting or expired invite and for invites waiting. Those must never be behind a press.
- **Window's invites-first order is not taken.** It would be a second visible change.
- **Split is not taken.** It drops the desktop table and changes several things on screen.

### 3.1 New: `app/(admin)/admin/businesses/[slug]/people-pack.ts` (commit 2)

The file is pure, for the server and the browser alike, in the shape of `app/(app)/clock/team/team-pack.ts`. It packs the people by position: every field on every row.

```ts
import type { SetupPerson } from "@db/admin";
import { ROLES } from "@domain/modules";
import type { ListsEvery } from "@/app/(app)/clock/pay/pay-pack";

/*
 * A business's people as the console's page sends them to the browser (the
 * heavy pages, step 5, F3's pattern): one compact copy that its one client
 * part reads back. Members and invites apart, each in the order the page
 * read them; admin_business lists every member before every invite
 * (`order by p.place`), so drawing the members and then the invites is
 * today's order. Nothing is worked out here: names, numbers (E.164) and ids
 * stay the strings they were. `expiresAt` is not sent: the screen never
 * reads it. A new field of SetupPerson that the screen draws is dropped
 * here until it is packed.
 */

type InviteStatus = Exclude<SetupPerson["status"], "member">;

/** An invite's status, by its place here. */
export const INVITE_STATUSES = [
  "invited",
  "pending",
  "expired",
] as const satisfies readonly InviteStatus[];
const _everyStatus: ListsEvery<typeof INVITE_STATUSES, InviteStatus> = true;
const _everyRole: ListsEvery<typeof ROLES, SetupPerson["role"]> = true;

/**
 * A member: their name ("" when nobody wrote one), role (a place in ROLES),
 * number or null, and, when they have one, their page after `pages`. Three
 * entries without a page: never an `undefined` that React would send.
 */
export type PackedMember =
  | [name: string, role: number, phone: string | null]
  | [name: string, role: number, phone: string | null, page: string];

/** An invite: its id (the row's key and the action's argument), name, role, number, status (a place in INVITE_STATUSES). */
export type PackedInvite = [
  inviteId: string,
  name: string,
  role: number,
  phone: string | null,
  status: number,
];

export type PeoplePack = {
  /** What every member's page starts with; "" when they share no folder; null when nobody has one. */
  pages: string | null;
  members: PackedMember[];
  invites: PackedInvite[];
};

/** A row as the client part draws it. */
export type PersonShown = Pick<
  SetupPerson,
  "name" | "phone" | "role" | "status" | "inviteId"
> & { href: string | null };

export function packPeople(
  people: readonly SetupPerson[],
  personHref?: (person: SetupPerson) => string | null,
): PeoplePack { /* … */ }

export function unpackPeople(pack: PeoplePack): {
  members: PersonShown[];
  invites: PersonShown[];
} { /* … */ }
```

**`packPeople`**
- **It classifies by `inviteId`:** null means a member, anything else an invite. It throws on a member whose status isn't `"member"`, and on an invite whose status is `"member"`.
- **It calls `personHref` once per member, and never for an invite.** Both callers already return null for every invite:
  - the real page (`page.tsx:110-122`) answers only for `status === "member"`;
  - the twin's `demoPersonHref` finds the person among the members, by identity.

  Today `page(p)` is called twice for every person. The result is the same.
- **`pages` is the folder of the first href,** up to and including its last `/`, for example `/admin/businesses/<slug>/people/`.
  - If every href starts with that folder, each member's page is the rest of its href (the uuid).
  - If any href doesn't, `pages` is `""` and each page is the whole href, so no link can be lost.
  - If no member has an href, `pages` is null.
- **It throws on a role or status that has no place.**

**`unpackPeople`**
- A member's `href` is `pages + page`. It throws on a page when `pages` is null, and on a place out of range.
- Both groups keep their order.

**Size.** Two of the designs weighed this layout on the 300 shape: **36,645 B decoded, 39,241 B escaped** in the document (members 24,744 decoded, invites 11,831). That is about 82 B per member and 91 B per invite. At 30 it is 3,814 B decoded and 4,088 B escaped. Sending full hrefs instead of `pages` plus the rest would cost about 10.8 KB more at 300.

### 3.2 New: `app/(admin)/admin/businesses/[slug]/business-people.tsx` (`"use client"`)

**Commit 3: the island, with nothing visible.** This is a verbatim move from `People` in `business-view.tsx:574-768`:
- the constants `th` and `td`;
- the helpers `name`, `phone`, `status`, `key` and `invite`, with their comments;
- the `PersonList` and the table, with their classes and words.

`t` becomes `useTranslations("admin")`, and the keys stay as they are (`setup.people.*`, `memberRoles.*`). The console renders Hebrew only (`i18n/request.ts`), on the server and in the browser alike. `page(person)` becomes `person.href ?? undefined`, and the rows take a `PersonShown`.

```tsx
"use client";

export function BusinessPeople({
  pack,
  share,
  issue,
}: {
  pack: PeoplePack;
  /** Where each link goes on WhatsApp (`InviteShare`). */
  share: InviteShareSetup;
  /** `inviteLinkAction`, or the design demo's stand-in. */
  issue: ComponentProps<typeof InviteLink>["issue"];
}) {
  const t = useTranslations("admin");
  // A memo is enough: a row's own state (a link made, a refusal) lives in
  // its InviteLink, keyed by the invite. Nothing depends on the lists'
  // identity.
  const { members, invites } = useMemo(() => unpackPeople(pack), [pack]);
  // …name, phone, status, key, invite: moved as they were…
  return (
    <>
      <PersonList aria-label={t("setup.people.listLabel")} className="xl:hidden">
        {members.map(listRow)}
        {invites.map(listRow)}
      </PersonList>
      <div className="hidden overflow-hidden rounded-card bg-surface shadow-card xl:block">
        <table className="w-full border-collapse">
          {/* caption and thead as they were */}
          <tbody>
            {members.map(tableRow)}
            {invites.map(tableRow)}
          </tbody>
        </table>
      </div>
    </>
  );
}
```

- **Two arrays in two child slots, members then invites.** The HTML is the same as today's single `people.map`, because elements get no separators between them.
- **A row that moves within the invites keeps its key and its slot.** So a renewed invite that moves up keeps its new link on screen after the refresh, as the comment on `key` already says. A claimed invite moves to the members and loses its link panel, which is right.
- `InviteLink` is unchanged, in the same wrapper `div` whatever the invite's status.

**Commit 4: the window.** The shape is copied from step 3's `team-answers.tsx`. The busy check is copied from step 4's `team-people.tsx`.

```tsx
/** Members drawn at first in each shape; the rest one press away. Up to 41 are drawn whole (`firstShown`). */
export const FIRST_SHOWN = 40;

/**
 * Whether a link is on its way from the page: the press of a form that
 * InviteLink's useActionState holds busy (Button's `loading` says
 * `aria-busy`). Step 4's check on /team (`linkOnItsWay`), copied, as nothing
 * here may wait for step 4's code. Exported for its test.
 */
export const linkOnItsWay = (page: ParentNode) =>
  page.querySelector('form [aria-busy="true"]') !== null;

/**
 * A shape's window: closed until pressed, then open for as long as the
 * screen is kept; busy while the rest are drawn. Drawn in a transition, so
 * the press says it is busy within a frame. But a transition started while
 * an invite's link is on its way would wait for that action, the server's
 * answer and all (React puts it in the action's lane). Then the rest are
 * drawn at once, outside one: step 2's rule.
 */
function useShowRest() {
  const [open, setOpen] = useState(false);
  const [showing, start] = useTransition();
  return {
    open,
    showing,
    show: () => {
      if (linkOnItsWay(document)) setOpen(true);
      else start(() => setOpen(true));
    },
  };
}

/**
 * The press between a shape's first 40 members and the invites, with how
 * many more. If it goes while it has the focus, the focus goes on to the
 * first member it drew, where it was. While busy drawing, it keeps the
 * focus: `aria-disabled`, never `disabled`, and a press meanwhile does
 * nothing. It is a part of its own, because useFocusWhenGone attaches once
 * per ref. Nothing folds again, so there is no `aria-expanded`. Exported for
 * its test.
 */
export function ShowRest({
  which,
  label,
  target,
  showing,
  onShow,
}: {
  which: "list" | "table";
  label: string;
  /** The first member it draws, in this shape, read once it is gone. */
  target: () => FocusCandidate;
  showing: boolean;
  onShow: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  useFocusWhenGone(button, () => [target()]);
  return (
    <Button
      ref={button}
      variant="ghost"
      className="w-full"
      data-people-more={which}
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
}
```

In `BusinessPeople`:

```tsx
// One window per shape, so a press on a phone never draws the hidden table.
const listRest = useShowRest();
const tableRest = useShowRest();
const inList = firstShown(members, listRest.open, FIRST_SHOWN);
const inTable = firstShown(members, tableRest.open, FIRST_SHOWN);
const list = useRef<HTMLUListElement>(null);
const body = useRef<HTMLTableSectionElement>(null);
const more = (count: number) => t("setup.people.showRest", { count });

<PersonList ref={list} aria-label={t("setup.people.listLabel")} className="xl:hidden">
  {inList.shown.map(listRow)}
  {inList.firstHidden ? (
    <li className="relative px-4 pt-2 pb-3 before:absolute before:start-4 before:end-0 before:top-0 before:h-px before:bg-line">
      <ShowRest
        which="list"
        label={more(inList.hidden)}
        target={() => list.current?.children[FIRST_SHOWN]}
        showing={listRest.showing}
        onShow={listRest.show}
      />
    </li>
  ) : null}
  {invites.map(listRow)}
</PersonList>
// …
<tbody ref={body}>
  {inTable.shown.map(tableRow)}
  {inTable.firstHidden ? (
    <tr>
      <td colSpan={5} className={cn(td, "py-2")}>
        <ShowRest
          which="table"
          label={more(inTable.hidden)}
          target={() => body.current?.rows[FIRST_SHOWN]?.cells[0]}
          showing={tableRest.showing}
          onShow={tableRest.show}
        />
      </td>
    </tr>
  ) : null}
  {invites.map(tableRow)}
</tbody>
```

**The press**
- In the list, its wrapper is the one steps 2 and 3 use: a hairline from `start-4`, and the ghost button full width. Every class in it is already in the app's source. In the table it is a row across all five columns, with `td`'s own top line.
- **The focus target is found by position, so PersonRow needs no mark** and `packages/ui` isn't touched:
  - in the list, the 41st child `li`;
  - in the table, the 41st row's `th scope="row"`.

  `target` reads the refs only when it is called, a microtask after the commit that removed the press, never during a render. `focusWhenGone` lands on the row with `tabindex="-1"` and `preventScroll`. The row is drawn where the button was, so it is in view. `FocusCandidate` takes an `Element` (`packages/ui/focus-after.ts:13`).
- **The `ShowRest` slot sits between two keyed arrays.** When the press goes, the invites' slot keeps its rows and every InviteLink's state, a made link included.

**State**
- **Both windows start closed on the server and in the browser, so hydration matches.**
- **An opened window stays open while the screen is kept:** across the `refresh()` after a link is made, and on Back under Activity.
- **Another business (another `[slug]`) starts closed,** because Next keys the page by its param.
- **A plain update, not a transition, while a link is on its way** (`linkOnItsWay`). So the press never waits for the server.
- **If the list is read again with 41 or fewer members, it draws them all.** The press goes. If the focus was in it, the focus goes to whatever row now stands 41st.

**The +1 rule** comes from `firstShown`. Up to 41 members everything is drawn. From 42, 40 are drawn and at least 2 sit behind the press.

### 3.3 Changed: `app/(admin)/admin/businesses/[slug]/business-view.tsx` (commit 3; stays a server component)

`People` keeps its server part: the `PageSection` with the title, the count and "הוספה מרשימה", the empty card, and the roles and access rows. Only the rows move:

```tsx
{people.length === 0 ? (
  <Card tone="flat" padding="lg">
    <CardText>{t("setup.people.empty")}</CardText>
  </Card>
) : (
  <BusinessPeople
    pack={packPeople(people, personHref)}
    share={share}
    issue={issue}
  />
)}
```

- `name`, `page`, `phone`, `status`, `key`, `invite`, `th` and `td` leave the file. Nothing else in it uses them.
- Imports that nothing uses any more go too: `displayIsraeliMobile`, `PersonAvatar`, `PersonList`, `PersonRow` and `cn`. `Badge` and `Link` stay (the checklist and the import link use them). Biome says which.
- `type Issue` stays `ComponentProps<typeof InviteLink>["issue"]`, through a type-only import.
- `WordingProvider` stays around `People`, so the island and its InviteLinks still read the business's own sentence.
- `page.tsx`, `page.test.ts`, the twin's page props and `invite-link.tsx` don't change. The `personHref` closure stays on the server: `packPeople` calls it while packing.

### 3.4 Messages (commit 4)

| Key | he | en |
|---|---|---|
| `admin.setup.people.showRest` | `{count, plural, one {הצגת עוד אחד מהצוות} other {הצגת עוד # מהצוות}}` | `{count, plural, one {Show one more on the team} other {Show # more on the team}}` |

- The `one` form never shows, because the +1 rule means at least 2. ICU still needs it, and Hebrew's `two` falls back to `other`.
- **"מהצוות", not step 4's "אנשים".** Here the invites follow right after the press, and "בצוות" is the word the status column uses for a member. So "מהצוות" says that only people who joined are behind the press. On `/team` the members' list holds members only, so "אנשים" is clear there.
- It adds about 0.1 KB to every screen's messages floor.

### 3.5 The twin (commit 4)

**New: `app/design/console/businesses/[slug]/crowd.ts`.** It holds 42 more workers for `?people=many`, in the manner of step 3's crowd:
- **The names pair the first and family names of the console demo's seven named people,** each split at its first space, so "בן דוד" stays one family name. The seven real pairs are left out, which leaves 7 × 7 − 7 = exactly 42 names that are nobody's.
- **There are no Hebrew literals.** The names are read from `setups` in `app/design/console/data.ts`.
- **Numbers run from `+972543000001` to `+972543000042`.** No demo person has one, and none is in a guarded block.
- Each is a worker: `status: "member"`, `inviteId: null`, `expiresAt: null`.

**Changed: `app/design/console/businesses/[slug]/page.tsx`.**
- `searchParams` gains `people?: string`.
- On `demo-restaurant` with `?people=many`, the business it passes has `people` = its 3 members, then the crowd, then its 2 invites. That is 45 members: 40 drawn, then "הצגת עוד 5 מהצוות", then Dana's and the nameless invite.
- `demoPersonHref` finds nobody of the crowd in `setups`, so the crowd has no pages. The 3 real members keep theirs, inside the first 40.
- The comment at the top gains a line for `?people=many`.

The demo's other pages and data don't change.

### 3.6 Data flow

1. `page.tsx` reads `BusinessSetup` and builds `personHref`, as today, with the same access checks.
2. `BusinessView` (server) passes `people` and `personHref` to `People` (server).
3. `People` calls `packPeople` once. The flight carries one `PeoplePack`, `share` once, and the action as one `$h` reference.
4. `BusinessPeople` (client) unpacks once, in a `useMemo`, and draws both shapes from the same `PersonShown` objects. So the data and the words are identical across shapes by construction.
5. A made link calls the action (`inviteLinkAction`, with its `staff.invite` check unchanged), which refreshes the page. A new pack arrives and the memo runs again. The windows, and every InviteLink's state, stay.

### 3.7 Per device (admin, 300)

- **Phone (< 768 px):** one column, with the people after the checklist. The list holds 40 members (about 2,600 px), the press, then the 130 invites with their link presses. Today there are about 19,300 px of members first.
- **Tablet (768 to 1279 px):** the people beside the checklist (`md:col-start-2 md:row-span-2`), the same list.
- **Desktop (≥ 1280 px):** the table across both columns: 40 member rows, the press row, then the invites.
- Each shape has its own window. A press never draws the shape its width hides.

### 3.8 Where this differs from step 4, and why

The two screens share InviteShare and an invite's link press. Neither PR changes `app/invite-share.tsx`.

| | Step 4 (`/team`) | Step 5 (console) | Why |
|---|---|---|---|
| Where the press sits | Under the card, `variant="secondary"`, in a list; a row across the columns in the table | Inside the card, `ghost`, between members and invites: an `li`, or a table row | Here the invites go on in the same card after the members. A press under the card would sit after them, far from where the rows appear. This is the look of steps 2 and 3. |
| Order | Invites first (`/team`'s own) | Members first (the console's own) | Each keeps its screen's order. Changing it would be a second visible change. |
| What is windowed | Invites and members, four windows | Members only, two windows | The checklist sends the team to the console's invites, the owner's among them. |
| The focus target | Marks on `PersonRow` (`data-team-row`, step 4's commit 2) | Found by position (the list's `children`, the `tbody`'s `rows`) | Nothing here depends on step 4's code, and `packages/ui` stays untouched. |
| A press while a link is on its way | A plain update, through `linkOnItsWay(document)` | The same check, copied | The same rule. One copy can go once both are in (section 10's follow-ups). |
| The link press per row | `ResendLink`, with providers keyed by id | `InviteLink` per row, keyed by the invite | Both keep a made link across a refresh. |
| The forms' hidden `$ACTION_*` inputs | Kept | Kept | Dropping them is one follow-up for both screens (default 5). |
| `FIRST_SHOWN` and the +1 rule | 40, `firstShown` | 40, `firstShown` | The same. |

## 4. What changes on screen

**One change, and only for a business with more than 41 members.**
- The list (phone and tablet) and the table (desktop) draw the first 40 members.
- Then comes "הצגת עוד # מהצוות": full width, inside the card, with a hairline above, as on the team's hours and availability. On desktop it is a row of the table.
- Then come all the invites, as today.

When it is pressed:
- the rest of the members are drawn in place at once, with no request;
- the focus goes to the first one drawn;
- the section stays open while the screen is kept.

Everything else stays as it is:
- the count beside the title ("# אנשים") still counts everyone;
- the order, the words, the rows, the table, the link presses and the checklist;
- the twin's four businesses, which have 3 members at most, look exactly as today.

This is default 1 in section 10.

## 5. Scope

**Changed or added**
- New: `people-pack.ts` and its test, `business-people.tsx` and its test, `app/design/console/businesses/[slug]/crowd.ts`.
- Changed:
  - `business-view.tsx`;
  - `messages/he.json` and `messages/en.json` (one key);
  - the twin's `page.tsx`;
  - `e2e/design.spec.ts`, `e2e/screens.spec.ts`, `e2e/console-people.spec.ts`, `e2e/console-phone-change.spec.ts`, and `e2e/db.ts` (one small read, `demoInviteId`);
  - `measure/screens.ts`, entry 6's comment only.
- Docs in commit 5.

**Not touched**
- `invite-link.tsx`, `page.tsx` and `page.test.ts`, `actions.ts`, `@db/admin`, and the SQL. `expiresAt` stays in `SetupPerson`; it just isn't packed.
- `packages/ui`: `PersonRow`, `PersonList`, `Button`, `Spinner` and the focus helpers.
- `app/invite-share.tsx`.
- The checklist, the view-as card, the wording rows and the page's other cards.
- The forms' hidden `$ACTION_*` inputs, the `Link2` icon and Button's class strings. Each is a follow-up (section 10).
- The messages floor (F8).
- `measure/budgets.ts`, the screens' list (no new screen, section 7) and `e2e/flight.ts`.
- Anything of step 4's.

## 6. Tests and proof

### Unit: `people-pack.test.ts` (commit 2)

Fixtures use look-alikes:
- uuids `73000000-0000-4000-8000-000000000NNN`;
- numbers such as `+12015558NNN` and `+97252555NNNN`;
- names built at run time, for example `String.fromCharCode(0x5d0 + (i % 27))` repeated, never typed Hebrew.

The tests:
- **Round trip:** `unpackPeople(packPeople(p, h))` gives back name, phone, role, status, inviteId and href for every person. Each group keeps its order. Members followed by invites equal the input when the input lists members first, as `admin_business` does.
- **Each of the twin's four setups** round-trips, with `demoPersonHref` as `personHref`.
- **`pages`:**
  - hrefs all in one folder give that folder, and each page is the rest;
  - hrefs in two folders give `""` and whole hrefs;
  - no hrefs give `null` and 3-entry members;
  - a member without an href is 3 entries long, with no `undefined` anywhere (`JSON.stringify` round-trips).
- `personHref` is never called for an invite, and is called once per member.
- `expiresAt` is not in `JSON.stringify(pack)`. Each invite id appears there exactly once.
- **Throws:** on an unknown role, on a member with an invite's status or an invite with a member's, and on a malformed pack (a page with `pages: null`, a place out of range).
- **Size guard:** 301 members and 130 invites, measured with `new TextEncoder().encode(JSON.stringify(pack)).length`, take at most 90 B per member and 100 B per invite.
- The `ListsEvery` guards fail the typecheck if a role or status is added and not listed. That is a typecheck guarantee, not a runtime test.

### Component: `business-people.test.ts` (commit 3, then commit 4)

These are written as `.test.ts` files, with `createElement` and `renderToString` inside `NextIntlClientProvider` with the `he` messages, and `next/link` mocked as in `confirm-card.test.ts`, as steps 2 and 3 did.

Commit 3:
- Every member, then every invite, in both shapes. `xl:hidden` on the list, and `hidden xl:block` on the table's wrapper.
- Two page links per member that has one (list and table). None for an invite. None when `pages` is null.
- One `tbody tr` per person, the caption, and the list's `aria-label`.
- The statuses' badges, a member's ink-2 word, and the InviteLink press twice per invite with its `createFor` or `renewFor` label. The owner's and the team's pending hints.

Commit 4:
- **41 members:** all drawn, no `[data-people-more]`.
- **42 members and 2 invites:**
  - in each shape, 40 members, then `[data-people-more="list"]` / `="table"` reading "הצגת עוד 2 מהצוות", then both invites;
  - the table's press is a `tr` with one `td colspan="5"`.
- **`ShowRest` while `showing`:** `aria-disabled` and `aria-busy`, a Spinner, no `disabled` attribute, and no `aria-expanded` ever.
- **`linkOnItsWay`:** true for a stand-in page holding a busy press in a form, false for one without, and false for a busy press outside a form (ShowRest's own).

### One-time proof at commit 3

This is not committed. It runs in the scratchpad, and its result goes in the commit message.

**`renderToString` of the old `People` rows** (commit 2's tree) **and of `BusinessPeople`** (commit 3) give the same HTML, byte for byte, in these cases:
- the twin's four businesses;
- `demo-restaurant` with `?issue=refused`'s stand-in;
- a member with no name, and one with no number;
- a waiting owner invite (the hint), and an expired owner invite (renew);
- members with and without pages;
- 301 members with 130 invites, with look-alike values.

**`<main>` compared.** Take the six console twin pages, at 390, 820 and 1440, after hydration. `main.outerHTML` before (commit 1's build) and after (commit 3's, and again commit 4's) must be equal once every `$ACTION_*` value and the number in `$ACTION_REF_n` / `$ACTION_n:k` are normalised. (`$ACTION_KEY` hashes the component path, which the move changes.) The six pages are:
- `cafe-noa` and `cafe-noa?shabbat=unsaved`;
- `demo-restaurant` and `demo-restaurant?issue=refused`;
- `bar-hayam`;
- `shulchan`.

### E2E

Every new test collects `pageerror` and console errors and expects none, as step 3's test does.

**`e2e/design.spec.ts`, the flight on the twin (commit 3), desktop project.** It runs without Supabase, so it is the local proof:
- From `(await page.goto("/design/console/businesses/demo-restaurant")).text()`, through `flightOf`:
  - the name cell's link class (`-mx-2 flex min-h-11 items-center gap-3 rounded-control px-2`) 0 times;
  - `person-row-link` 0 times;
  - a member's page (`/design/console/businesses/demo-restaurant/people/0`) 0 times in the flight, and 2 times in the markup (the HTML with the flight scripts removed).
- On main the twin's 3 members have pages, so the first two are 3 times today and the href 2 times. Confirm that on commit 1's build and put the counts in commit 3's message.

**`e2e/design.spec.ts`, `?people=many` on `demo-restaurant` (commit 4), in the 390, 820 and 1440 projects:**
- After `networkidle`, the visible shape holds 40 member rows, then the press, then 2 invite rows: 43 `li` in the list, or 43 `tbody tr` in the table. The press's label is read from `messages/he.json` through `heT`, never typed. The press is at least 44 px tall.
- **No request to the page.** Attach the listener only after `networkidle` and the first-window checks, as step 3's test does (`design.spec.ts`, "the team availability demo draws 40…"):
  - record only requests to `/design/console/businesses/demo-restaurant` that are a document, an RSC read (`rsc: 1`) or an action (`next-action`);
  - skip any with `next-router-prefetch` or `next-router-segment-prefetch`, because the 3 real members' links can be prefetched as the list scrolls;
  - expect that list to stay empty through the press and the 45th row.
- **Keyboard:** `focus()` the press and press Enter.
  - The press goes and 45 member rows are drawn.
  - The 41st row (its `li`, or its `th` at 1440) is focused and `toBeInViewport()`.
  - The shape the width hides keeps its own window: still 43 rows and its press (a CSS locator counts it, as step 3's test does).
- **Held link:**
  - Route POSTs to the page's pathname and hold them, as `team-a11y.spec.ts` does.
  - Press Dana's "יצירת קישור" (it shows `aria-busy`), then the press: the 45 rows are drawn while the POST is still held.
  - Release it: the link appears (InviteShare).
  - This is step 2's rule, through `linkOnItsWay`.
- A reload starts at 40 again.

**`e2e/screens.spec.ts`:** add `/design/console/businesses/demo-restaurant?people=many` beside `demo-restaurant` (line 33), for axe and overflow, light and dark (the press's 44 px is checked in design.spec).

**`e2e/console-people.spec.ts` (local Supabase), desktop project only.** The demo restaurant is a demo business, so its members have no page links (`page.tsx`: `changesNumbers` needs `!isDemoBusiness`). So this test checks the invites and the table's strings only:
- Make `EXPIRED.desktop`'s invite with `inviteToDemo`, and read its id with a new `demoInviteId(phone)` in `e2e/db.ts`.
- In the business page's flight (`flightOf`):
  - the invite's id once (4 times today: two keys and two InviteLink props);
  - the invite's E.164 once (2 today, two props);
  - its display form (`050-000-0943`) 0 times (2 today);
  - the `th` and `td` strings (`px-5 pt-4 pb-2.5 text-start font-medium text-ink-2 text-sm`, `px-5 py-3 border-line border-t`) 0 times.
- Confirm the counts on main first, and put them in commit 3's message. The spec's numbers (`+9725000009xx`) are in no guarded block.

**`e2e/console-phone-change.spec.ts`, desktop project only.** Its business is a real one, so each member's row is a link for the platform admin. That makes it the place for the member checks:
- In the flight of `${BUSINESS}`:
  - the worker's id once (2 today: the list's href and the table's link);
  - the worker's full page, `${PERSON}`, 0 times (2 today);
  - the worker's E.164 once (2 today, the two keys);
  - their display form (`050-000-6402`) 0 times (2 today);
  - the name cell's link class (`-mx-2 flex min-h-11 items-center gap-3 rounded-control px-2`) 0 times (2 today, one per member);
  - `person-row-link` 0 times (2 today).
- Confirm the nonzero counts on main first, and put them in commit 3's message.
- The worker's link still works from the visible shape at every width: the existing first test covers it.

**Unchanged and still green:**
- the three console-twin tests in `e2e/team-a11y.spec.ts:729-872` (bar-hayam: 0 members, 2 invites, no press);
- the rest of `console-people`, `console-setup` (`#people`), `console-phone-change`, `console-people-import`, `console-pay-access` and `design.spec`.

### Checks before every push

- `pnpm check`, unpiped.
- `pnpm build` from commit 3 on.
- The touched e2e specs locally:
  - the twins on a build without env, `next start` on 3100, headless shell 1248;
  - the console specs with `pnpm exec supabase start`.
- `pnpm measure:clean` first if the 300 test business is on that database.

### Proof that nothing else looks different (the session, commit 4 against commit 1)

Use the computed-style script steps 2 and 3 used: about 75 properties per element, and per `::before` and `::after`, at 390, 820 and 1440. Run it over every `/design` page listed in `e2e/screens.spec.ts`, plus the console twins it lacks (`shulchan`, `demo-restaurant?issue=refused`).

Expected: no difference on any page that existed before. `?people=many` is new. It is checked by eye at three widths and by its e2e.

## 7. The measuring

### Before and after

- **Before:** the run on commit 1 (the plan alone), on the same day. Gate: opened at least 2.8 MB at 300, so the before is the old page.
- **After:** the run on commit 4. Gates at 300: opened at most 1.9 MB, flight decoded at most 1.1 MB, elements at most 7,800. Every other screen must match the before within noise: about ±1 KB and ±3 elements, plus about 0.1 KB of new message.

| At 300 (admin, every width) | Before, expected | After, expected |
|---|---|---|
| Opened (`documentDecoded`) | 3.0 MB | **about 1.70 MB** (1.65–1.75) |
| Markup / flight, decoded | 1.0 / 1.8 MB | about 0.66 / 0.96 MB |
| Sent (gzip) | 309 KB | about 270–285 KB |
| Elements | 12,658 | **about 7,100** (7,050–7,450) |
| Flight without messages, brotli (`dataBrotli`) | about 117 KB | about 103 KB |
| Ready on the slowed phone | 4.7 s | not promised: about 4.4–4.7 s, since it is 4.6 s at 30 too |

**The opened size, worked out**
- **Markup after:**
  - outside the rows: 28,759;
  - the invites, unchanged: 537,590;
  - 40 members: 40 × 1,355 = 54,200;
  - the two presses: about 1,560;
  - total 622,109 B (0.593 MB).
- **Flight after, escaped:** outside 30,466 + the pack 39,241 + the island's props and import row about 600 = 70,307 B (0.067 MB). The list's and the table's wrappers are now drawn in the browser, so they leave the flight with the rows.
- **The page's part after:** 692,416 B (0.660 MB), down from 2,042,132 B (1.948 MB).
- **Wrapper text of about 355 fewer push scripts:** about 15 KB (0.014 MB).
- **Opened:** 3.0 − 1.948 + 0.660 − 0.014 ≈ **1.70 MB**. With the floor's rounding (1.00–1.10), that is 1.65–1.75.

**The other columns**
- **Markup decoded:** 1.0 − 0.929 + 0.593 ≈ 0.66 MB.
- **Flight decoded:** 1.8 − 0.901 + 0.062 (27,472 + 36,645 + about 550) ≈ 0.96 MB.
- **Elements:**
  - 12,658 − 11,610 (all the rows) = 1,048;
  - + 5,590 (the invites) + 800 (40 members × 20) + 5 (the presses: `li` and `button`; `tr`, `td` and `button`) = 7,443;
  - − about 355 push scripts ≈ 7,088.
  - If fewer scripts go, it is up to about 7,450.
- **Sent:** the rows' flight is very repetitive, so gzip saves only about 25–40 KB of it.
- **dataBrotli:** the page's flight was about 22 KB brotli. After, it is about 8 KB (the pack is about 2.1 KB brotli), so about −14 KB.

**Commit 3 alone** (if Orel says no to the press, default 1): 3.0 − 0.951 − 0.014 ≈ **2.04 MB**, and 12,658 − 355 ≈ **12,300 elements**. The markup is unchanged.

**At 30 (31 members and 13 invites, no window):**
- Today the rows' flight is about 31 × 2,270 + 13 × 2,620 ≈ 104,400 B escaped, plus the wrappers' about 2,400 (137,331 − 30,466 = 106,865 in all).
- It becomes the pack's 4,088 B plus about 600.
- Opened goes from about 1.3 to about 1.2 MB.
- The markup is identical.
- Elements drop by about 38, all of them push scripts.

**At 600, if ever measured (601 members, 200 invites):** about 1.70 + 0.276 (70 more invites' markup) + 0.032 (a bigger pack) ≈ **2.0 MB**, and about 7,100 + 3,010 ≈ **10,100 elements**. The invites are never windowed.

### New metric or screen? Neither.

**No new metric.** Opened, markup, flight, elements and sent are already measured for `console.business` at every width.

**No new screen for the press.**
- Steps 2 and 3 each measured their press on the slowed phone, at about 24 s each (`throttled6: 24_000`).
- The screens job's budget is 50 minutes (3,000,000 ms), with the job's timeout at 64. `runEstimate(SCREENS, 3)` is 2,952,000 ms after #320 and 2,956,000 after #322. That leaves 44,000.
- Step 4's `team.rest` takes 24,000, which brings it to 2,980,000.
- A `console.rest` would bring it to 3,004,000, over the budget. It would need the budget at 51 and the timeout at 65, with the reason in `measure.yml`'s comment.
- The press here draws at most 261 light rows; step 2's drew 594 entries in about 1 s. This is the team's own screen, used mostly at a desk, and the e2e already proves it draws with no request and never waits behind a link.
- So it is not measured. This is default 4.

**`measure/screens.ts`, entry 6:** only the comment changes. It becomes:

> "The console's page of the business: its first 40 members and every invite, from one compact copy (the heavy pages, step 5). Only a member's row is a link (an invite has none), and the rows come in the same streamed part: ready at a member's link."

The ready selector, `interaction: import` and `opens` stay as they are. The selector still matches the first 40 members' links.

`WRITES`' import (300 on `/team/import`, taken back) never reloads this page. So the run never measures this page with 300 waiting invites (risk 2).

## 8. Commits, in order

0. **Merge `origin/main` (`792d4559`) into `chat/heavy-console`.** It is a fast-forward, since the branch has no commits of its own. Check that `packages/domain/first-shown.ts` is there.
1. **"Docs: the plan for the heavy pages, step 5 (the console)"**: this file alone, at `docs/agent/plans/heavy-console-plan.md`. It changes no sizes.
   - Push it alone and open the PR as a draft.
   - Add the label `measure`: this is the before run.
   - Check the before gate and keep the run id.
2. **"Console: a business's people as one compact copy"**: `people-pack.ts` and `people-pack.test.ts`. Nothing imports them yet.
3. **"Console: the people drawn in the browser from that copy"**:
   - `business-people.tsx` without the window, `business-view.tsx`, and `business-people.test.ts` (structure);
   - the flight checks in `design.spec` (the twin), `console-people` (with `demoInviteId` in `e2e/db.ts`) and `console-phone-change`.
   - Nothing visible. The one-time byte-identical check, the `<main>` comparison and the main-side flight counts go in the commit message.
4. **"Console: the first 40 of the team, the rest one press away"**. This is the only visible commit:
   - `FIRST_SHOWN`, `linkOnItsWay`, `useShowRest`, `ShowRest`;
   - the message in he and en;
   - `crowd.ts` and `?people=many`;
   - the component tests;
   - `design.spec` and `screens.spec`;
   - the comment in `measure/screens.ts`.
   - Run the computed-style proof against commit 1.
   - Push commits 2 to 4 together once the before run is done. Remove the label and add it again: this is the after run. Check the after gates.
5. **"Docs: the heavy pages, step 5, measured"**, after the after run. Don't add the label again. Update:
   - `docs/measure.md`: a section "## הדפים הכבדים, שלב 5: הדף של העסק בקונסולה (#PR)" in the shape of steps 2 and 3 (what changed, how it is known that nothing else did, what the measuring sees with both run ids, what is still not right);
   - `docs/agent/plans/f3-pay-pack-plan.md`: item 5 struck through, with the result;
   - `docs/HANDOFF.md` section 6, which today says "Next team, then the console";
   - `docs/ROADMAP.md` item 82, as #320 and #322 did;
   - `docs/agent/LOG.md`;
   - `docs/agent/pages/decisions.html`: section 10's defaults, with default 3's corrected figures;
   - `docs/agent/pages/measure-300.html`: the console's row.

The PR description gets the before and after table, the run ids and section 10.

## 9. Risks

1. **Members past 40 can't be found with the browser's find-in-page until the press.**
   - Today the team scrolls, or uses Ctrl+F among 301.
   - The press says how many are behind it and draws them all at once. Steps 2 and 3 accepted the same.
   - If Orel says no, commit 3 stands alone: about 2.04 MB and 12,300 elements (default 1).
2. **Invites are never windowed, so a business that is mostly invites stays heavy.**
   - Take a new business set up from an import of 300, with nobody joined yet. Today its page is about 1.05 + (28,759 + 30,466 + 13,350 + 300 × (4,135 + 2,621)) / 1,048,576 ≈ **3.05 MB**, or about 3.2 MB when the invites wait for their first link (each carries the pending hint, in both shapes). It has about 13,900 to 14,500 elements.
   - After: 28,759 + 300 × 4,135 of markup (about 4,445 with the hint) + 30,466 + about 28,000 of pack ≈ 1.27–1.35 MB for the page's part. That is about **2.3–2.4 MB** opened, and about 13,600 to 14,200 elements.
   - So the island saves such a business about 0.7–0.8 MB, because each invite's flight (about 2,620 B escaped, a little more with the hint) goes into the pack. It stays over both lines.
   - Follow-ups, each worth about 300 × 2 forms: the hidden inputs (about −2,400 elements), the `Link2` icon (about −1,800), Button's classes (bytes only).
   - Or default 3.
3. **The press is a list item.** Until it is pressed, a screen reader hears "list, 43 items" for 40 members, the press and 2 invites. In the table it is a row whose single cell spans the columns. Step 4's table does the same.
4. **Entanglement with a link on its way.** `linkOnItsWay` handles it (step 4's check), and the held-POST e2e covers it. If it were missed, the press would show its spinner until the link's round trip ended (1 to 3 s). It sees only presses with `loading` inside a form. The view-as form has none, but a view-as press leaves the page anyway.
5. **`$ACTION_KEY` values change, because the component path changed.** A form sent before hydration, from a page loaded before the deploy, still runs the action. Only `useActionState`'s permalink matching uses the key, as on any deploy that moves a form.
6. **A link made in one shape is not kept when the width crosses 1280 px.** Each shape has its own InviteLink. That is true today and doesn't change.
7. **The order rests on `admin_business` listing members first.** The round-trip test pins it, and so does the comment pointing to `order by p.place`. If that query ever interleaved, the island would still draw members first.
8. **The React Compiler and the refs.** `target` reads `list` and `body` only when it is called, after a commit, never in a render. If the compiler or Biome objects anyway, use positional selectors on a `data-people` mark on the `ul` and the `table` instead, and normalise that mark in the `<main>` comparison.
9. **Hydration.** Both sides draw from the same pack with the same ICU words, and `displayIsraeliMobile` and the avatar's hue are pure. Both windows start closed. The clean-page check catches a mismatch.
10. **Step 4 lands near this.**
    - The overlap is `messages/*.json` and the docs (LOG, measure.md, HANDOFF, ROADMAP, decisions, measure-300).
    - Merge main, run `pnpm check`, and merge, as in the LOG-conflicts note.
    - No code file is shared. Step 4 changes `person-row.tsx`; this PR doesn't touch it.
11. **Noise in the measuring.** Both runs must be on the same day. Compare sizes and elements, not times: the CPU check varied by 37 to 50% between steps' runs.
12. **The island's JS.** About 3 to 5 KB more of the page's client code: PersonRow, Avatar, Badge, `displayIsraeliMobile` and the unpack. The run's JS line covers it, as it did step 3's 329 → 334 KB.
13. **F8 later.** The browser now reads `admin.setup.people.*` and `admin.memberRoles.*`, besides `admin.setup.invite.*` and `app.team.pending.*`. When F8 picks messages per route, this route must keep them.

## 10. Defaults to put to Orel (decisions page, in plain words)

1. **In the console, a business with more than 41 people on the team shows the first 40.** A press says "הצגת עוד # מהצוות" and shows the rest at once, without waiting. Everyone invited is always shown below it. Smaller businesses, like the pilot's, see no change. If you'd rather see everyone, the page still shrinks from 3.0 to about 2.05 MB at 300, but keeps about 12,300 elements.
2. **The press sits inside the list, between the team and the invites,** as on the team's hours and availability. On `/team` it sits under the list, because there the list ends there.
3. **Invites are never hidden, even hundreds.** A business set up from a big import stays heavy until people join: about 2.3 to 2.4 MB with 300 waiting, against about 3.0 to 3.2 MB today. If that matters, the page could show 40 waiting invites at first as well, with the owner's and the expired ones always shown.
4. **The press itself isn't timed in the measuring.** That would need one more minute in the measuring's budget. The tests check that it shows everyone without asking the server, even while a link is being made.
5. **Some hidden form fields stay, here and on `/team`.** They let an invite link work before the page finishes loading. Removing them on both screens together later saves about 0.1 MB and about 1,000 elements here. One copy of the press and of its busy check for steps 2 to 5 is a follow-up of the same kind.

## 11. Checked in the code while choosing

- **Order:** `admin_business` orders by `p.place` (members 0, open or pending 1, expired 2), then role, name and number (`20261128000200_invite_links_pending.sql:290`). `@db/admin` turns `invited` with `link_pending` into `pending` (`packages/db/admin.ts:213`).
- **Links:** `personHref` returns null for every invite, on the real page (`page.tsx:110-122`, members only) and on the twin (`demoPersonHref`, by identity among `setups`' members). Its hrefs are `/admin/businesses/<slug>/people/<uuid>`. The real page gives none in a demo business (`changesNumbers`, `page.tsx:46-47`), so `console-people.spec.ts` on the demo restaurant sees no member link.
- **`expiresAt`:** nothing in `People` reads it.
- **Actions:** the rows' only action is `InviteLink`'s `useActionState(issue.bind(null, inviteId))`. It is already a client component with its own state. Its press is a Button with `loading={pending}`, which sets `aria-busy` (`packages/ui/button.tsx:72`). The view-as form's buttons have no `loading`.
- **Keys:** `key()` is `inviteId ?? member-<phone>-<name>`, so ids and numbers repeat in the flight through the keys.
- **`packages/ui`:**
  - `PersonList` passes every prop, a `ref` included, to its `ul` (React 19).
  - `PersonRow` takes no `data-*` on main, so the focus target goes by position.
  - `focus-after`'s `FocusCandidate` is `Element | null | undefined | string`, and `firstOnScreen` skips an element that is not on screen.
- **Main:** `firstShown` and its +1 rule are on main (#322). Step 3's `ShowRest` wrapper and its ghost button are what this copies. Step 2's plain update is at `confirm-card.tsx`'s `onShow`.
- **Step 4** (`chat/heavy-team`, `662479f6`): `linkOnItsWay` = `form [aria-busy="true"]`, used in its `useShowRest`. Its press is `secondary`, under the card. It marks `PersonRow` with `data-team-row`. It doesn't change `app/invite-share.tsx`.
- **The twin:** the console demo's seven named people give exactly 42 new name pairs. `hebrew-literals.ts` lists `app/design/console/data.ts` as mock data. `crowd.ts` holds no Hebrew of its own, so it needs no entry.
- **The e2e:** step 3's "no request" test records only document, `rsc: 1` and `next-action` requests to its own pathname, prefetches aside (`e2e/design.spec.ts`, about line 2650). `e2e/console-phone-change.spec.ts`'s business has two members (owner and worker), both with numbers and page links, and no invites.
- **The measuring:**
  - the console's measured interaction is navigation to the import page;
  - `WRITES`' import works on `/team/import` and never reloads this page;
  - the guard's patterns match neither the e2e's `+9725000009xx` and `+97250000640x` numbers nor the crowd's `+9725430000NN`.
- **Tailwind:** it no longer scans docs or tests (#321), so this plan and the tests add no CSS.
- **Language:** the console renders Hebrew only (`i18n/request.ts`). `en.json` is kept in parity.

## 12. What the critic's read changed

The critic read the first draft against the code and found three problems. All three were real.

1. **Default 3 and risk 2 overstated today's size for a business that is mostly invites.** The draft used 4,537 B of flight per invite. The measured figure is about 2,620 B escaped (301,299 B decoded for 130 invites in both shapes, times 1.131). So 300 waiting invites are about 3.0 MB today (3.2 with the pending hint), not 3.6. The island saves such a business about 0.7–0.8 MB, not 1.3. Risk 2 and default 3 now say so, and section 7's line at 30 now uses about 2,270 B per member and 2,620 B per invite. Its total, and so its 1.3 → 1.2 MB, was already right.
2. **A flight check on the demo restaurant could never fail.** The demo restaurant is a demo business, so its members have no page links. So the name cell's link class is absent from its flight on main as well. The link-class check, the member's id, number and display form, and `person-row-link` moved to `console-phone-change.spec.ts`, whose real business gives every member a link. Their nonzero counts on main are confirmed first. `console-people` keeps the invite and `th`/`td` checks, with the invite's id read by a new `demoInviteId`. A twin check in `design.spec.ts` was added too: the twin's members have pages, and it runs without Supabase.
3. **"No request of any kind" would have flaked.** The 3 real members on `?people=many` keep their pages inside the first 40, and their links can be prefetched as the list scrolls to the press. The test now copies step 3's filter: only document, `rsc: 1` and `next-action` requests to the page's own pathname count, prefetch headers aside, with the listener attached after `networkidle`.

Checking those turned up a fourth problem, in section 3.8:

4. **Step 4 does handle a press while a link is on its way.** The draft said it didn't. Its `useShowRest` checks `linkOnItsWay(document)`, which looks for `form [aria-busy="true"]`. The draft instead gave `InviteLink` an `onPending` prop that counted links in flight. This plan now copies step 4's check. So `invite-link.tsx` is untouched, a risk about the ref counter is gone, and the two screens follow one rule. The draft also counted #321 as new on main; it is already under this branch, and main adds only #322.
