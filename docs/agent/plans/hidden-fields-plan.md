# The heavy pages, a follow-up: the invite links' forms without React's hidden fields

Written 2026-12-06 in a live session, from a reading of the code at `ecb30e32` (`chat/show-rest`: `origin/main` `4edc82b5` (#326, docs only, after `86774894` #325) plus the show-rest change, which puts `linkOnItsWay` and `atOnceWhileLink` in `app/invite-share.tsx` and touches none of the invite forms). Orel chose this order for the night of 6 December 2026 (issue #1): this is the third of three small follow-ups of the heavy pages. Step 5 left it as its default 5: "Some hidden form fields stay, here and on `/team`. They let an invite link work before the page finishes loading. Removing them on both screens together later saves about 0.1 MB and about 1,000 elements here" (`docs/agent/plans/heavy-console-plan.md`, section 10). The F3 plan lists it under "Follow-ups of steps 2 to 5" (`docs/agent/plans/f3-pay-pack-plan.md:290`).

It follows `heavy-team-plan.md` (#324), `heavy-console-plan.md` (#325) and `show-rest-plan.md` (the second follow-up).

- Branch: `chat/hidden-fields`, from `origin/main` once the show-rest PR is merged (the night's order puts it first). This PR adds to `app/invite-share.tsx`, which show-rest changes too. If show-rest is not merged yet, wait for it: don't stack on `chat/show-rest` and don't copy its change.
- One PR. Both screens together, as step 5's default said.

**Before you start**
- Read CLAUDE.md, AGENTS.md, and `docs/HANDOFF.md` sections 5 and 6. The stack is Next 16.4.6 with cacheComponents, React 19 with the React Compiler on. The App Router runs Next's own React (`node_modules/next/dist/compiled/react-dom`, 19.3.0-canary-278794d7-20261002), and Vitest renders with the project's (`node_modules/react-dom`, 19.3.1). Their form code is the same (section 11).
- The test business's ids and numbers never go into `app/`, `e2e/`, `packages/` or any folder `tooling/measure-guards.test.ts` reads, tests and comments included. The tests below use the twins' people and made-up values.
- Stage files by name, never with `git add -A`. Local Node is 20.11: put the portable Node 22 first on PATH and run pnpm through corepack. Run `pnpm check` unpiped, and push in a separate step.

Units: 1 KB = 1024 B and 1 MB = 1024² B, as in `measure/budgets.ts`.

## 1. Goal

Each invite's link press on `/team` and on the console's page of a business is a `<form>` over `useActionState`, and its action is a server action bound to the invite in the browser (`.bind(null, inviteId)`). React writes four hidden inputs into the page for every such form, so that the press works before the page's script runs (progressive enhancement). Making them, it also streams every such form as a part of its own, which leaves one `<script>` per form in the page (section 2, step 5). At 300 that is 80 forms, 320 hidden inputs and 80 leftover scripts on `/team`, and 260 forms, 1,040 hidden inputs and 260 leftover scripts on the console.

This PR gives the three forms a plain function in the browser instead, through one small helper. The forms stay; React no longer writes the fields.

The limits:
- **once the page has loaded, nothing a person sees or hears changes:** the press, its busy state (Button's `loading`: `disabled` and `aria-busy`, which `linkOnItsWay` reads as `form [aria-busy="true"]`), its focus moves, its refusal line, Enter, and the link it shows;
- **before the page has loaded and with JavaScript off,** what changes is said in plain words (section 3.4) and put to Orel (section 10, default 1);
- **the server changes nothing:** the actions keep their own checks of who may issue a link;
- **the expected sizes:** the console at 300 about −116 KB opened and about −1,299 elements (7,013 → about 5,714, well under the 6,000 line); `/team` at 300 about −35 KB and about −399 elements, on both of its screens (`team` and the phone's `team.rest`); every other screen unchanged. These hang on every link form being streamed as a part of its own, which is counted before the gates are set (section 7).

## 2. Where the fields come from

| File, form | Its press | Where it is drawn | Forms at 300 (measuring) | At 30 |
|---|---|---|---|---|
| `app/(app)/team/resend-link.tsx:149-167`, `ResendLink` | "קישור חדש", per open or expired invite the viewer may send to (`sends`) | Both shapes. Each windows the listed invites to its first 40 (`team-people.tsx:455`, `:609`); the table draws the column only with `links` (`:599`, `:704-708`) | 80 (40 + 40): 320 inputs | 26 |
| `app/(app)/team/send-links.tsx:510-538`, `SendLinkRow` | "יצירת קישור", per invite with no link yet, under "עוד לא קיבלו קישור" | Both shapes (`PendingList` `:272`, `PendingTableRows` `:329`), never windowed | 0: the seed gives every invite a link (`measure/scale/seed.ts:210-221`) | 0 |
| `app/(admin)/admin/businesses/[slug]/invite-link.tsx:80-100`, `InviteLink` | "יצירת קישור הזמנה" or "חידוש ההזמנה", per invite | Both shapes (`business-people.tsx:119`, `:148`, `:189`, `:228`), never windowed | 260 (130 × 2): 1,040 inputs | 26 |
| Not in scope: `business-view.tsx:523-565`, `ViewAs` | one per page, "צפייה בתור" | once | 1 form, 3 inputs | the same |

The seed at 300 makes 100 open and 30 expired invites, none pending (`measure/scale/shape.ts:576-579`: `[min(round(300/3), 200 − round(300/10)), round(300/10)]`). `business-people.test.ts:408-417` renders exactly 2 × 130 forms. At 30 there are 13 invites.

A business imported from a big list is not in the seed: there each invite still waiting for its first link has a `SendLinkRow` in both shapes, never windowed. 300 of them are 600 forms, 2,400 inputs and 600 leftover scripts today, about 265 KB.

The import's done screen (`/team/import`) draws both team forms too: `SendLinkRow` through `DonePending` (`app/(app)/team/import/done-send.tsx:76-95`) and `ResendLink` for the expired invites through `DoneExpired` (`:182-246`, `kept = keptAsMade(renew, links?.keep)` at `:196`, the row's `resend={kept}` at `:245`). Both get `keptAsMade(...)`, a plain function, and both are drawn in the browser (the twin's `?state=done` too: `startAt` runs in an effect, `import-view.tsx:571`), so they carry no fields today, and `forInvite` passes through them without changing anything.

**How React makes them**
1. The Flight client gives every server reference a `$$FORM_ACTION`, and its own `bind` keeps it (`react-server-dom-turbopack-client.node.development.js:963-995`, `:996-1023`). So `resend.bind(null, inviteId)` is still a server reference.
2. Fizz's `useActionState`, given a function with `$$FORM_ACTION`, binds the initial state and adds `$ACTION_KEY` (`react-dom-server.node.development.js:4255-4298`).
3. Fizz's `<form>` asks `getCustomFormFields` (`:1315-1338`). For a bound server reference, `defaultEncodeFormAction` (Flight client `:854-885`) gives the name and the data. Fizz then writes `action="" encType="multipart/form-data" method="POST"` and, after the start tag, the inputs (`:2390-2432`):
   - `$ACTION_REF_<n>`, with no value;
   - `$ACTION_<n>:0` = `{"id":"<action id>","bound":"$@1"}`;
   - `$ACTION_<n>:1` = `["<invite id>",{}]` (the invite and the initial state);
   - `$ACTION_KEY` = `k` + the md5 of the component's key path and hook index (`:4244-4254`).
4. For a plain function, `getCustomFormFields` returns null. Fizz writes `action="javascript:throw new Error(&#x27;React form unexpectedly submitted.&#x27;)"` with no `encType`, `method` or inputs, and puts React's replay script in the document once (`injectFormReplayingRuntime`, `:1678-1697`; the script at `:10590-10591`).
5. **Each bound form also suspends once.** The first time `defaultEncodeFormAction` is asked for a bound reference, `encodeFormData` has not settled yet (it resolves asynchronously, Flight client `:825-852`), so it throws the pending thenable (`if ("fulfilled" !== data.status) throw data;`, `:862-865`). Fizz rethrows thenables from `getCustomFormFields` (`:1328-1333`) and retries the form once it settles. `nextFormID++` runs before the throw, so each form takes two numbers and `n` runs to about twice the forms. Inside a Suspense boundary whose fallback was already flushed (the `(app)` and `(admin)` layouts' `<Suspense>`, resumed after the prerendered shell, and the twins' own `<Suspense>`), each such form is then streamed as a part of its own: a `<template id="P:n"></template>` in its place, a `<div hidden id="S:n">…</div>` after the page, and a `<script>$RS("S:n","P:n")</script>`. `$RS` (`:10667`) moves the form in and removes the div and the template; the script element stays in the DOM, and measure counts every `SCRIPT` as an element, never hidden (`measure/collect.ts:552-561`). A plain function causes none of this.
   - Seen in the session's `next start` document of `/design/shell/team` (scratchpad `page.html`): 8 forms, 8 `$RS("`, 8 `<template id="P:`, and `<div hidden id="S:1">` to `S:8`, each starting with a link form, its `n` from 8 to 15.
   - Reproduced with Next's Fizz, a real `createServerReference(...).bind` and a `<Suspense>` streamed from `onShellReady` (scratchpad `hfcheck/fizz.cjs`): 260 forms give 260 `$RS("`, 263 scripts and 151,420 B; the same 260 over `forInvite` give 0 `$RS("`, 4 scripts and 41,778 B. The session's first `forms/render.cjs` rendered with `onAllReady` and no boundary, and `forms/gzip.cjs` is synthetic, so neither could show it.

**Per form:** the four inputs are about 390 B (384 B with a one-digit `n`; `n` runs to three digits at 300). The start tag's attributes go from 54 B to 84 B. The streamed part around it is about 90 to 98 B: the template 30 to 32, the div 27 to 29, the `$RS` script 33 to 37, by the digits of its number. Net, about −450 B and −5 elements a form (4 inputs and 1 script). Once per document: the replay script, 381 B and 1 element, comes in; the `$RS` definition, 193 B inside the first such script, goes, unless another part of the page still streams this way (on the real console, `ViewAs` over the bound `viewAsAction` likely does). The inputs and the parts are in the HTML only: the flight carries the server reference once and the pack, so the data figures don't move.

## 3. The design

### 3.0 The choice

The options, scored on what they keep and what they change:

| | Bytes and elements at 300 | Once the page has loaded | A press before the page has loaded | JavaScript off | Code and tests changed |
|---|---|---|---|---|---|
| A. Keep them (today) | `/team` 80 forms, the console 260 (7,013 elements, "איטי") | | the whole page posted and sent back | works, by a full reload | none |
| **B. A plain function in the browser (chosen)** | `/team` −35 KB, −399; the console −116 KB, −1,299 | **the same** | held, then made in place, no reload | does nothing | **one helper, one call in each of three forms; tests added, none changed** |
| C. No form: a `type="button"` with `onClick` | as B, and about 86 B a form more | the same, but `linkOnItsWay` needs a new mark | lost (no replay script, no post) | does nothing | three forms rewritten; `linkOnItsWay` and five existing test assertions change |
| D. One form per shape | 8 inputs a page | per-row busy from `useFormStatus` | as today | works | the three forms, their state keyed by invite, their focus moves; the console's table can't wrap `<tr>`s in a form |
| E. Keep server references, fewer fields | not possible | | | | `useActionState` always binds its state, so even an unbound action gets `$ACTION_REF_n`, `:0`, `:1` and `$ACTION_KEY` (`:4276`, `:4300`) |
| F. B on the console only | the console −116 KB, −1,299 | the same | | | leaves `/team`'s 80 forms, and the imported business's 600; breaks "both screens together" |

**B is chosen.** It keeps the most and changes the least:
- the forms stay, so `linkOnItsWay`, Enter, the busy state and every existing test stay as they are;
- the press after load is the same dispatch, transition and fetch POST (section 3.3);
- a press before load gets better, not worse (section 3.4);
- it is the repo's own pattern: `DecideButton` (`app/(app)/schedule/swaps/decide-button.tsx:39-46`) and `SwapButton` give `useActionState` a function of their own, and the import's done screen passes `keptAsMade(...)` (`app/(app)/team/import/done-send.tsx:108-118`) to both of its presses, `DonePending`'s `SendLinkRow` and `DoneExpired`'s `ResendLink` (section 2);
- the only loss is JavaScript off (default 1).

**Where the change goes: in the three forms, through one helper.** Wrapping the action once where it enters each island (`TeamPeople`, `BusinessPeople`) would touch fewer lines. But any new caller that passed a server reference straight to a form would bring the fields back. In the forms, they never come back, whatever they are given. The three need the same change, so it is one helper in `app/invite-share.tsx`, beside `linkOnItsWay`: the file all three already import, and the one that names them. `packages/ui` is not the place: it imports only `@domain`, and the helper is about the app's invite links.

### 3.1 New: `forInvite` in `app/invite-share.tsx`

After `atOnceWhileLink`:

```ts
/**
 * A row's invite link action for its form's `useActionState`: the invite
 * given here, in the browser. The server action's own `.bind` would keep it
 * a server action, and React would then write its hidden fields into the
 * page for every form (`$ACTION_REF_n`, `$ACTION_n:0`, `$ACTION_n:1`,
 * `$ACTION_KEY`), and stream each such form as a part of its own, which
 * leaves a script behind: about 450 B and 5 elements a form, 260 forms on
 * the console at 300. Over a plain function the form has none of it. Once
 * the page has loaded, the press goes, waits and answers as before;
 * pressed earlier, React's own small script keeps the press and sends it
 * once the form is ready, with no reload. The console's InviteLink, the
 * team's ResendLink and SendLinkRow (the import's done screen's too).
 */
export function forInvite<State>(
  act: (inviteId: string, prev: State, form: FormData) => Promise<State>,
  inviteId: string,
): (prev: State, form: FormData) => Promise<State> {
  return (prev, form) => act(inviteId, prev, form);
}
```

### 3.2 The three forms (commit 2)

`app/(app)/team/resend-link.tsx`:

```ts
import { forInvite, InviteShare, type InviteShareSetup } from "@/app/invite-share";
…
  const [state, action, pending] = useActionState(
    forInvite(resend, inviteId),
    initial,
  );
```

`app/(app)/team/send-links.tsx`:

```ts
import { clearOfTabBar, forInvite, InviteShare } from "@/app/invite-share";
…
  const [state, action, busy] = useActionState(
    forInvite(pending?.resend ?? noResend, row.id),
    initial,
  );
```

`app/(admin)/admin/businesses/[slug]/invite-link.tsx`:

```ts
import {
  forInvite,
  InviteShare,
  type InviteShareSetup,
  type InviteWords,
} from "@/app/invite-share";
…
  const [state, action, pending] = useActionState(
    forInvite(issue, inviteId),
    initial,
  );
```

Nothing else in them changes: the `<form action={action}>`, `onSubmit`, the Button, the refusal line and the effects stay as they are. `pnpm lint:fix` settles the import order. `ResendLink` and `SendLinkRow` have a third caller, the import's done screen (`DoneExpired` and `DonePending`, section 2): there `forInvite` wraps `keptAsMade(...)`, already a plain function, and the request and the answer stay the same.

### 3.3 What stays the same once the page has loaded

- **The request.** A bound reference called with `(prev, form)` sends `[inviteId, prev, form]` (Flight client `:996-1023` and `:1030-1039`). `forInvite` calls `act(inviteId, prev, form)`, which sends the same three. It is the same fetch POST to the page's URL with `next-action`. Only the FormData is smaller: it no longer carries the four fields (`new FormData(form, submitter)`, `react-dom-client.development.js:20783`), about 0.4 KB less a press. The actions ignore `_form` (`team/actions.ts:211-237`, console `actions.ts:79-83`).
- **The server.** `issueLink` still refuses anything but a uuid and asks who is inviting (`app/(app)/team/actions.ts:245-252`). `inviteLinkAction` still asks `platformCan(staff.role, "staff.invite")` (console `actions.ts:84-87`). The invite id came from the browser before too.
- **The busy state.** `pending` → Button's `loading` → `disabled` and `aria-busy` (`packages/ui/button.tsx:71-72`). The forms stay, so `linkOnItsWay` (`app/invite-share.tsx:56-57`) still finds a busy press in a form.
- **The focus moves and the refusal line.** The layout effects read `state` as before (`resend-link.tsx:113-123`, `send-links.tsx:430-452`, `invite-link.tsx:69-78`).
- **Enter and Space** on the submit button submit the form, and React takes the submit, as now.
- **Hydration.** For a function `action`, the client accepts whatever `action`, `enctype` and `method` the server wrote (`react-dom-client.development.js:23334-23347`). Today it skips the extra hidden inputs (`:24838-24846`), which then stay in the DOM.

### 3.4 What changes before the page has loaded, and with JavaScript off

**A press before the page's script has run.**
- **Today.** The browser posts the form itself to the page's own URL (`action=""`, multipart, POST). Next runs it as an MPA action and answers with the whole page drawn again (`next/dist/server/app-render/action-handler.js:727-740`): 1.4 MB on `/team` and 1.7 MB on the console at 300.
  - The pressed row's `useActionState` matches the posted `$ACTION_KEY` and signature (`react-dom-server.node.development.js:4262-4275`), so `ResendLink` and `InviteLink` show their link in the new page.
  - Nothing says so and the focus doesn't move: the state the page starts with is not an answer (`arrived`, `packages/ui/focus-after.ts:376-383`).
  - `SendLinkRow`'s link is not shown: once made, the invite is open and drawn by `ResendLink`, another action and another key path, so nothing matches. The row offers "קישור חדש".
- **After.** React's replay script, written once in the document, takes the submit, stops the post, and keeps the form, its press and its FormData on `document.$$reactFormReplay` (`react-dom-server.node.development.js:10590-10591`). When the form's part of the page is ready, React plays it through the same `startHostTransition` as any press (`react-dom-client.development.js:25076-25084`, `:26658-26683`, `:26596-26631`).
  - Until then nothing shows that the press was taken: React is not running yet, so there is no spinner.
  - Then the press is busy, the link arrives in place, and the focus goes to "שליחה בוואטסאפ", or the announcer says the link is ready, as after load. Nothing reloads.
  - `onSubmit` doesn't run for a played press. So `SendLinkRow`'s `pending?.hold(row)` (`send-links.tsx:515`) doesn't run, as it doesn't on today's reload. When the screen is read again with the link made, the row can move to the open invites and offer "קישור חדש" in place of its link, as today.
    - **A narrower remedy exists, and is not taken here.** The import's done screen wraps its action in `keptAsMade` (`done-send.tsx:108-118`), which keeps the link in `InviteLinks` in the press's own transition; a moved row's `ResendLink` reads it from there (`resend-link.tsx:126`) and shows the link, not "קישור חדש". On `/team` that would mean wrapping `view.firstLink` (passed unwrapped, `team-people.tsx:210-216`) with `keptAsMade(…, useInviteLinks()?.keep)`. Not done, because:
      - `TeamPeople` draws `<InviteLinks>` itself, so the wrap needs a component inside it (as the done screen's `DonePending`) or a change in `PendingLinks`: `team-people.tsx` or `send-links.tsx` beyond the one call, which section 5 keeps out;
      - every press after load would then `keep` twice, the wrapper's and the row's own effect (`send-links.tsx:446`), and `keep` always makes a new Map (`resend-link.tsx:49`), so every row reading the links draws once more per press: a change after load, which the first limit rules out;
      - it still says nothing and moves no focus: the row that pressed is gone in the commit that brings its answer, and the moved row may be past the first 40 open invites (`team-people.tsx:455`, `:609`).

      It stays a small follow-up if Orel wants it (default 1).
  - Two presses before the page is ready are played one after the other. On `ResendLink` and `InviteLink` that makes two links; the second replaces the first, and the screen shows the second.
  - On `SendLinkRow`, the second press's `firstLinkAction` is refused as "linked", since the first made a link (`team/actions.ts:219-237`). No second link is made, so the first keeps working. But if the row is still drawn, its effect takes that answer as a link made elsewhere (`send-links.tsx:430-440`): the row says "בינתיים כבר נוצר קישור להזמנה הזאת ממסך אחר…" (`link.errors.linked`), or the announcer says `pending.linked`, though the link was made here.
- **JavaScript off.** Today the post works, and the page comes back with the link. After, the press does nothing: its action is a `javascript:` address, which doesn't run with scripts off. Nothing in the repo runs with JavaScript off (no `javaScriptEnabled` in `e2e/` or `playwright.config.ts`). On these two screens, deleting an invite (`invite-cancel.tsx:178-190`, an `onClick`), "הצגת עוד" (`packages/ui/show-rest.tsx:73-88`, an `onClick`) and the copy button already need it.

## 4. What changes on screen, and how it is proven

**Once the page has loaded: nothing.** It is proven four ways, each against commit 1's build:
1. **`<main>`'s HTML, byte for byte.** It runs at 390, 820 and 1440, after `networkidle`, on:
   - `/design/shell/team`, `?state=many` and `?resend=refused`;
   - `/design/shell/view-as`;
   - `/design/console/businesses/demo-restaurant` and `?people=many`;
   - `demo-restaurant?issue=refused`, `cafe-noa`, `bar-hayam` and `shulchan`.

   It also runs in two press states on `demo-restaurant` and `/design/shell/team`: a link press with its POST held (busy), and after one refused press (`?issue=refused`, `?resend=refused`: the line).

   The rule: take commit 1's `<main>`. Inside each form that holds a link press, remove the hidden `$ACTION_*` inputs, and replace ` action="" enctype="multipart/form-data" method="POST"` with ` action="javascript:throw new Error('React form unexpectedly submitted.')"`. The result must equal commit 2's `<main>` byte for byte.

   The one-per-page forms (`ViewAs`, the view-as banner) keep their inputs in both builds. Their `n` and ids are normalised as `main-html.cjs` already does. Fizz's form counter moves once the link forms stop taking numbers (two each today, section 2, step 5).

   The streamed parts leave nothing inside `<main>`: `$RS` moves each form into its place and removes the template and the hidden div. What they leave is outside it, a `<script>$RS("S:n","P:n")</script>` per link form at the end of the body, which commit 2's document doesn't have. Count `$RS("` and `<template id="P:` in both builds' documents of each twin path and put the counts in commit 2's message (on `/design/shell/team` today: 8 and 8, then 0 and 0).
2. **The computed-style snapshot** (the session's `styles/snap.cjs`, about 75 properties per element and per `::before` and `::after`). It runs over its pages plus the twins above (`SNAP_EXTRA`), at the three widths, on both builds. The script needs one change for this PR: an element's place among its siblings (`pathOf`, `parent.children`) leaves out `script` elements and `input[type="hidden"][name^="$ACTION_"]`, and those inputs are not rows (`script`s already aren't). Otherwise the four inputs ahead of each press shift its index, and every link form reads "DOM differs"; and the body-level `$RS` scripts that commit 1 leaves (one per link form) and the replay script that commit 2 adds shift the index of every body child after them (a sheet, the announcer, Next's route announcer). Expected: the same rows and no differing value.

   This also checks that no style depended on the inputs being there (a `:first-child` on the press, for one). The search found none: no such selector in `app/globals.css`, `packages/ui/button.tsx` or `spinner.tsx`.
3. **Every existing test of the presses, unchanged,** in CI at three widths (section 6).
4. **The new tests** (section 6): the forms carry no `$ACTION_` input, over a server action in Vitest and on the twins' documents.

**Before load: held, then made in place.** Proven by the new e2e that holds the page's scripts (section 6). It fails on commit 1's build, which posts a document.

**JavaScript off: the press does nothing.** Not tested (nothing in the repo is). It is said to Orel (default 1).

## 5. Scope

**Changed or added (commit 2)**
- `app/invite-share.tsx`: `forInvite`.
- `app/(app)/team/resend-link.tsx`, `app/(app)/team/send-links.tsx`, `app/(admin)/admin/businesses/[slug]/invite-link.tsx`: one import and one call each. The first two also serve the import's done screen (`DonePending`'s `SendLinkRow`, `DoneExpired`'s `ResendLink`), whose `keptAsMade(...)` they now wrap; that screen's own files don't change.
- Tests:
  - `app/invite-share.test.ts`: a new describe;
  - `app/(app)/team/team-people.test.ts` and `app/(admin)/admin/businesses/[slug]/business-people.test.ts`: one new `it` each, and the stand-in;
  - `e2e/design.spec.ts`: two new tests.

  No existing assertion changes. `business-people.test.ts`'s `draw` gains an optional third argument (the action, today's stand-in by default), and no existing call changes.

**Docs (commit 3):** section 8.

**Not touched**
- The server actions (`app/(app)/team/actions.ts`, `app/(admin)/admin/businesses/[slug]/actions.ts`), the pages, `TeamView`, `TeamPeople`, `BusinessPeople`, `business-view.tsx`, the import's `done-send.tsx` and `import-view.tsx`, and the twins' pages and stand-ins.
- `linkOnItsWay`, `atOnceWhileLink`, `useShowRest`, `ShowRest`.
- The one-per-page forms that keep their fields: the console's `ViewAs` (3 inputs), the view-as banner, the departure notice, the inbox's read-all, `BusinessList`, sign-in and join, the invite form, the new-business form, adding a person, availability, the schedule builder, documents.
- `packages/ui`, `messages/`, `measure/` (no selector, screen or budget), `e2e/flight.ts`, `tooling/`.

## 6. Tests

### Unit (commit 2)

**`app/invite-share.test.ts`, a new describe "an invite link's action, for its form":**
- `forInvite(act, "a")(prev, form)` calls `act("a", prev, form)` once and resolves to what it resolves to.
- What it returns has no `$$FORM_ACTION`, even over an `act` that has one (`Object.assign(async () => ({}), { $$FORM_ACTION: () => null })`).

**The stand-in, in `team-people.test.ts` and in `business-people.test.ts`.** Each test file keeps its own stand-ins, as both do now. It is a function with what React reads on a server action as a page draws it:

```ts
/**
 * What React reads on a server action as a page draws it: `$$FORM_ACTION`,
 * kept by its `bind` as the Flight client's own bind keeps it. A form drawn
 * over it, bound, gets React's hidden fields.
 */
function serverLike<A extends unknown[], R>(
  fn: (...args: A) => R,
): (...args: A) => R {
  const ref = (...args: A) => fn(...args);
  const encode = (prefix: string) => {
    const data = new FormData();
    data.append(`$ACTION_${prefix}:0`, "{}");
    return {
      name: `$ACTION_REF_${prefix}`,
      method: "POST",
      encType: "multipart/form-data",
      data,
    };
  };
  return Object.defineProperties(ref, {
    $$FORM_ACTION: { value: encode },
    bind: {
      value: (_: unknown, ...bound: unknown[]) =>
        serverLike((...rest: unknown[]) =>
          (fn as (...all: unknown[]) => R)(...bound, ...rest),
        ),
    },
  });
}
```

**`team-people.test.ts`, in "the team drawn from one copy": "draws every link's form with no hidden fields, even over a server action".**
- **The guard first.** A bare form drawn over `useActionState(serverLike(resend).bind(null, "x"), {})` carries `$ACTION_REF_` and `$ACTION_KEY`. That is what the forms drew, and the test can't pass with a stand-in React ignores.
- **Then `draw({ resend: serverLike(resend) })`.** `firstLink` defaults to it (`team-view.tsx:83`), so `ResendLink` and `SendLinkRow` both get it. Expect:
  - no `$ACTION_` and no `multipart/form-data`;
  - every `<form` start tag holds `action="javascript:`;
  - as many forms as `draw()` with the plain stand-in;
  - React's replay script exactly once: `count(html, 'addEventListener("submit"')` is 1. Not a count of `$$reactFormReplay`, which the one script holds twice (`(c.$$reactFormReplay=c.$$reactFormReplay||[])`, Fizz `:10590-10591` and the legacy server's `:10075`), so a correct render gives 2.
- The twin's team has open, expired and pending invites, so both forms are in it.

**`business-people.test.ts`, "draws every invite's form with no hidden fields, even over a server action".** It uses the twin's `demo-restaurant` and `bar-hayam` people (create and renew) and `serverLike(issue)`. Expect:
- no `$ACTION_` and no `multipart/form-data`;
- forms = 2 × invites, each start tag with `action="javascript:`;
- `count(html, 'addEventListener("submit"')` is 1 (the replay script once; `$$reactFormReplay` would count 2).

Both fail against commit 1's three forms: they `.bind` the stand-in, which keeps `$$FORM_ACTION`. Run them once against those forms and say so in commit 2's message.

The stand-in's `$$FORM_ACTION` answers at once, so these tests see the fields and never the suspension that a real bound reference adds (section 2, step 5); nor does `renderToString` stream parts. The streamed parts are seen by the twins' documents (section 4, point 1) and by the measuring.

### E2E (commit 2), `e2e/design.spec.ts`, the three width projects

Both tests collect `pageerror` and console errors and expect none, as the file's other tests do.

**1. "the invite links' forms on the twins carry no hidden fields"**, after `markupOf` (`:7901`). For `/design/shell/team`, `/design/shell/team?state=many`, `CONSOLE_MANY`, `` `${CONSOLE_MANY}?people=many` `` and `/design/console/businesses/bar-hayam`:
- **The document:** `markupOf((await page.goto(path)).text())` holds no `name="$ACTION_REF_` and no `name="$ACTION_KEY"`, and holds `$$reactFormReplay`. The console twin's `ViewAs` is the unbound `demoViewAs`, so its one field is `$ACTION_ID_…`, which this allows.
- **After `networkidle`:** every visible link press sits in a form whose `action` starts with `javascript:` and that holds no `input[type="hidden"]`. The presses are found by their words from `messages/he.json`: `app.team.link.new`, `app.team.pending.create`, `admin.setup.invite.create`, `admin.setup.invite.renew`. Each path draws at least one.

**2. "a link pressed before the page is ready is held, then made in place, with no reload"**, on the console twin (Dana's "יצירת קישור הזמנה", as `:8144-8162`) and the team twin (Ron's "קישור חדש", as `team-a11y.spec.ts:250`):
- Record the document requests (`resourceType() === "document"`).
- Route every request whose `resourceType()` is `script` and hold it on a promise, counting the held ones.
- Route the action's POST (a `POST` with a `next-action` header, as the held-POST tests do) and hold it too.
- `goto` with `waitUntil: "domcontentloaded"`, then click the visible press. If something covers the page until it is ready, Playwright names it; then press with `form.requestSubmit(button)` in the page instead, which the replay script takes the same way.
- **Before letting the scripts go, prove the press was taken early.** The end state alone proves nothing: a press that lands after hydration ends the same way (`design.spec.ts:8133-8178`, `team-a11y.spec.ts:748-808`), so a hold that misses a chunk (one not reported as `script`, one from a cache or a service worker, a future inline one) would still pass. So expect:
  - `await page.evaluate(() => document.$$reactFormReplay?.length)` is 3 (React's queue holds the form, the press and its FormData, Fizz `:10590`);
  - at least one script request is held;
  - the press has no `aria-busy` (React isn't running yet).
- Let the scripts go. Expect `aria-busy="true"` on the press (the POST is held, so the busy state can't be missed), then let the POST go.
- Expect:
  - the link in the row (`linkFor`, `/join/`);
  - the focus on "שליחה בוואטסאפ" (the locator `team-a11y.spec.ts:748-808` uses);
  - one document request, a GET.
- On commit 1's build it fails: the press posts a document, `$$reactFormReplay` is never made, and the focus is nowhere. Run it once there and say so in commit 2's message.

**Unchanged and still green, in CI at three widths:**
- the held-POST tests: `design.spec.ts:8133-8178` (the console twin draws the rest while a link is on its way), and `team-a11y.spec.ts:236-264`, `:748`, `:815` and `:853`;
- the real stack's presses: `invite.spec.ts:56-65`, `console-people.spec.ts:122-157` and `:353-358`, `new-business.spec.ts:405-411`, `team-invite.spec.ts:241-250`, `team-pending-links.spec.ts:163-171` and `:243`, and the import's done screen, already over a plain function: `team-import.spec.ts:364` and `:400` (`DonePending`'s "יצירת קישור") and `:428` (`DoneExpired`'s "קישור חדש" for the expired invite);
- the hydration watches (`team.spec.ts:25-26`, `console-people.spec.ts:159-160`);
- the flight counts (`team.spec.ts`, `console-people.spec.ts`, `design.spec.ts:7915-7960`), which read the flight only;
- the unit tests that pin the busy check and the forms: `team-people.test.ts:683-720` and `:722-750`, and `business-people.test.ts:269`, `:416` and `:561-606`.

### Checks before every push

- `pnpm check`, unpiped.
- `pnpm build`, for the local e2e.
- The twins' e2e locally: a build without env, `next start` on 3100, headless shell 1248.
- The real-stack specs above with `pnpm exec supabase start`: `console-people`, `team-pending-links`, `team-invite`, `invite`. Run `pnpm measure:clean` first if the 300 business is on that database.

## 7. The measuring

### Before and after

- **Before:** the run on commit 1 (this plan alone), with the label `measure`. Gate at 300, within the day's noise: `/team` about 1.4 MB and 3,317 elements, the console about 1.7 MB and 7,013 (`docs/measure.md:912-916` and `:955-959`, and show-rest's after run).
- **Before setting the after gates, count the streamed parts.** In commit 1's documents of `/team` and the console at 300 (locally: `pnpm measure:seed`, a build, the documents saved; failing that, the twins' documents under `next start`, as the session's `page.html`), count `$RS("` and `<template id="P:`, and how many of them start a link form. The gates below assume one per link form (80 on `/team`, 260 on the console, 26 at 30), as on the twin. For each form streamed this way, the change removes 1 element and about 91 B more than the inputs alone, plus the `$RS` definition once (193 B) if no other part of the page streams. If the counts differ, rewrite the gates and the table from them before commit 2 is pushed, and say so in its message.
- **After:** the run on commit 2, the same day. The gates:
  - **the console at 300, every width:** elements down 1,270 to 1,330 (expected −1,299: 1,040 inputs and 260 scripts, +1), so about 5,714; the page without its data down 105 to 125 KB (expected about −116 KB); the data within ±1 KB;
  - **`/team` at 300, every width, and `team.rest` (the same `/team`, measured again on the phone, `measure/screens.ts:440-460`):** elements down 380 to 420 (expected −399: 320 inputs and 80 scripts, +1); the page without its data down 30 to 40 KB (expected about −35 KB); the data within ±1 KB;
  - **the console, `team` and `team.rest` at 30:** elements down 120 to 140 (expected −129: 26 × 5, +1), the page without its data down 9 to 13 KB (expected about −11 KB);
  - **every other screen:** `documentDecoded` within ±1 KB, elements within ±3, `jsSent` within ±1 KB. The screens whose numbers hang on the hour the database was built are left out: today, pay, the schedule and the activity log;
  - `jsSent` on the three changing screens within ±1 KB: `forInvite` is a few dozen bytes.

| At 300 | Before, expected | After, expected |
|---|---|---|
| The console (platform admin), opened | 1.7 MB | **about 1.59 MB** (−116 KB: 260 × about 455 B, the inputs, the attributes and the streamed part; less the 381 B replay script) |
| Its page without data / data | 643 KB / 1010 KB | about 527 KB / the same |
| Sent (gzip) | 269 KB | about 257 KB (−12.0 KB: the session's `forms/gzip.cjs` with the streamed parts added) |
| Elements | 7,013 | **about 5,714** (−1,040 inputs, −260 `$RS` scripts, +1 replay script): under 6,000 by about 290 |
| Hidden, at 820 / 1440 | 3,870 / 3,646 | about 2,830 / 2,606 (−1,040: every input is hidden at every width; the scripts never count as hidden) |
| `/team` (owner), `team` and `team.rest`, opened | 1.4 MB | about 1.37 MB (still "1.4MB" at one decimal) |
| Its page without data / data | 344 KB / 1002 KB | about 309 KB / the same |
| Sent (gzip) | 253 KB | about 249 KB (−3.8 KB) |
| Elements | 3,317 | **about 2,918** (−320 inputs, −80 scripts, +1) |
| Hidden, at 820 | 1,753 | about 1,433 |
| Times | | not compared: the CPU check varies between runs |

- Every `SCRIPT` counts as an element and never as hidden (`measure/collect.ts:552-571`); the templates and hidden divs of the streamed parts are gone before the count, removed by `$RS`. The replay script: if another form on the page already brought it, its +1 is 0. Neither screen has one today (the run says).
- **At 30**, the console, `team` and `team.rest`: 26 forms, so about −11 KB (−11,493 B by the same estimate) and about −129 elements.
- The console's elements land well under the 6,000 line of `domNodes` (`measure/budgets.ts:443-449`), about 290 under, so its row reads "תקין" for elements if nothing else moves.

**No new metric and no new screen.** The forms' bytes and elements are already counted on both screens at every width.

## 8. Commits, in order

1. **"Docs: the plan for the invite links' forms without hidden fields (heavy pages, a follow-up)"**: this file alone, at `docs/agent/plans/hidden-fields-plan.md`. It changes no sizes.
   - Push it alone and open the PR as a draft.
   - Add the label `measure`: this is the before run. Check the before gate and keep the run id.
   - Count the streamed parts in commit 1's documents (section 7) and settle the after gates from them.
2. **"Team and console: the invite links' forms without React's hidden fields"**: section 3's code, and section 6's unit and e2e tests.
   - Run the one-time proofs against commit 1 and put the results in the message: the new unit tests and the held-scripts e2e failing there; the `<main>` comparison; the `$RS("` and `<template id="P:` counts of both builds' twin documents; the computed-style snapshot.
   - Push it once the before run is done. Remove the label and add it again: this is the after run. Check the after gates.
3. **"Docs: the invite links' forms without hidden fields, measured"**, after the after run. Don't add the label again. Update:
   - `docs/measure.md`: a section "## הדפים הכבדים, המשך: הטפסים של הקישורים בלי השדות הנסתרים (#PR)", in the shape of steps 4 and 5 (what changed, how it is known that nothing else did, what the measuring sees with both run ids, what changes before load and with JavaScript off). It names the three screens that change, `console.business`, `team` and `team.rest` (the phone's second measuring of `/team`), and says where the elements beyond the inputs came from: one script left per form by its streamed part (section 2, step 5). Also correct the slip at `:965` and `:969`: "255 שמחכות" at 300 is 130 invites, 100 open and 30 expired (section 9, risk 9);
   - `docs/agent/plans/f3-pay-pack-plan.md:290`: the hidden form fields struck through, with the result, and the same "255" corrected;
   - `docs/HANDOFF.md:206-209`: item 1 no longer lists the hidden form fields;
   - `docs/ROADMAP.md` item 82: one sentence, as for the heavy pages;
   - `docs/agent/LOG.md`, which also says the "255" was 130 (its own entry stays as written);
   - `docs/agent/pages/decisions.html`: step 5's `heavy-console-5` answered, and section 10's defaults;
   - `docs/agent/pages/measure-300.html`: the rows of `console.business`, `team` and `team.rest`.

The PR description gets the before and after table, the run ids, the proofs' results and section 10.

## 9. Risks

1. **A press made before load on a page loaded before the deploy.** That page still has the old fields, so the browser posts it the old way. The action runs (if its id is the same in the new build), and the page comes back drawn by the new forms, which take no posted state, so the link is not shown. The link is made, and a second press makes another. This happens once a deploy, and only to someone who presses that early. It replaces step 5's `$ACTION_KEY` deploy note (`heavy-console-plan.md`, risk 5), which no longer applies.
2. **`SendLinkRow`'s `hold(row)` doesn't run for a press played after load** (section 3.4). Calling it inside the action as well would keep the row, but it would add an update to every press after load. Wrapping `/team`'s `view.firstLink` in `keptAsMade`, as the import's done screen does, would keep the link on screen in the moved row, but it touches `team-people.tsx` or `PendingLinks`, adds a second `keep` (a new Map) to every press after load, and still moves no focus (section 3.4). Neither is done here: today's reload loses the link the same way, and no pending invite is in reach before load in any test. Two presses before load on that row make one link and then a "linked" refusal, which the row reads as a link made elsewhere (section 3.4).
3. **JavaScript off.** The press does nothing (default 1).
4. **A fourth form later.** A new form that passes a server reference straight to `useActionState` would bring the fields back. The unit tests pin the three forms over a server-like stand-in, and the first e2e pins the twins' whole documents. A new form on these screens fails the e2e.
5. **Vitest's React is not the app's.** Vitest renders with 19.3.1 and the app with Next's 19.3.0 canary. Their form code is the same (section 11). The e2e and the measuring see Next's.
6. **The console's elements land about 290 under 6,000** (about 5,714), if every link form streams as a part of its own today, as on the twin (section 2, step 5). That is counted in commit 1's documents before the gates are set (section 7); if fewer forms stream that way, the drop is smaller, down to −1,039 (about 5,974) with none. At 300 each element added to every invite row in both shapes costs 260, so two more per row bring the console back over. Report the number the after run gives.
7. **A content policy later.** The page's policy today sets only `frame-ancestors` and `frame-src` (`packages/domain/security-headers.ts:22-25`). A `script-src` added one day must let React's replay script in, as it must let Next's own inline scripts in (the same nonce). Without it, a press before load would fall to the `javascript:` address and do nothing.
8. **The night's other follow-ups.** Show-rest changes `app/invite-share.tsx`, `team-people.tsx`, `business-people.tsx` and both test files. This PR starts after it merges. If another PR lands near this one, the second to merge merges main first, runs `pnpm check`, and merges, as in the LOG-conflicts note.
9. **A slip in the docs, not in the code.** `docs/measure.md:965` and `:969`, the F3 plan's line 290 and LOG's step-5 entry say "255 waiting at 300". The seed makes 130 invites (100 open, 30 expired: `measure/scale/shape.ts:576-579`). `business-people.test.ts:408-417` renders 301 + 130, and 7,013 elements fit about 130 invites at 43 elements each, not 255. Commit 3 corrects it where this PR writes.
10. **Noise in the measuring.** Both runs on the same day. Compare sizes and elements, not times.

## 10. Defaults to put to Orel (decisions page, in plain words)

1. **A link pressed before the page has finished loading now waits a moment, instead of loading the whole page again.**
   - On the team and in the console, the link presses ("קישור חדש", "יצירת קישור", "יצירת קישור הזמנה", "חידוש ההזמנה") can be pressed in the second or two while the page is still loading.
   - Today, such a press sends the whole page again: 1.4 MB on the team and 1.7 MB in the console at 300. The link then shows in the new copy, but nothing says so, and the person isn't taken to "שליחה בוואטסאפ".
   - Now, the press is kept until the page is ready. Then the link is made and shown in place, as for any later press. Nothing shows the press was taken until then.
   - One case stays as today: "יצירת קישור" under "עוד לא קיבלו קישור", pressed that early, makes the link, but the row may then show "קישור חדש" instead of it. A small follow-up could keep the link on screen there, as the import's done screen already does; it is left out so that nothing changes for a press after the page has loaded.
   - Pressed twice that early, "יצירת קישור" makes one link, and the second press is refused. If the row is still on screen, it then says the link was made on another screen, though it was made here. The link made works.
   - **With JavaScript turned off in the browser, these presses no longer do anything.** Today they work then, by loading the page again. Deleting an invite, "הצגת עוד" and copying a link already need JavaScript, and nothing in the app is tested without it.
2. **The console's page of a business gets smaller.** At 300 people it goes from about 1.7 to about 1.6 MB, and from 7,013 elements to about 5,700, under the 6,000 line where "איטי" starts. The team's page loses about 35 KB and about 400 elements. Nothing on screen changes once the page has loaded.
3. **Forms that appear once on a page keep their hidden fields,** like the console's "צפייה בתור", sign-in and the invite form. Each is a fraction of a KB, so taking them off saves almost nothing. "צפייה בתור" keeps working before the page loads and without JavaScript. Sign-in and the invite form need JavaScript anyway: `GroupedPhoneField` sends the number through a hidden input React fills from what was typed (`packages/ui/field-group.tsx:193-199`), so without it the number goes empty and the action refuses it. (Corrected after the second review: this line first said all three keep working without JavaScript.)

## 11. Facts checked in the code

**The forms**
- `resend-link.tsx`: `"use client"` (:1); the `resend` prop's type (:94-98); `useActionState(resend.bind(null, inviteId), initial)` (:102-105); the effects (:113-123); the form (:150), the Button with `loading={pending}` (:151-160), the refusal line (:161-166).
- `send-links.tsx`: the `Resend` type (:53-57); `noResend` (:91); `useActionState((pending?.resend ?? noResend).bind(null, row.id), initial)` (:418-421); the effects (:430-452); the form with `onSubmit={() => pending?.hold(row)}` (:511-517), the Button with `data-pending-create` (:518-531). `RowActions` draws it (:221-222), in `PendingList` (:272) and `PendingTableRows` (:329).
- `invite-link.tsx`: the `issue` prop's type (:51-55); `useActionState(issue.bind(null, inviteId), initial)` (:58-61); the effect (:69-78); the form (:82-99).
- `team-people.tsx`: `inviteActions` draws `ResendLink` only with `invites` and `sends` (:303-330); the windows (:455, :609); `links = invites && edits` (:599); the table's column (:704-708); `PendingLinks` gets `view.firstLink` (:210-216).
- `team-view.tsx`: `firstLink = resend` by default (:83); both passed on (:256-257). `team/page.tsx`: `resendInviteAction` and `firstLinkAction` (:90-91).
- `business-people.tsx`: `InviteLink` per invite (:92-101), in the list (:119, :189) and the table (:148, :228); the two windows over members only (:159-162).
- `business-view.tsx`: `issue` passed on (:251, :634); `ViewAs`'s form over the bound `viewAsAction` (:523-526; console `page.tsx:104-108`).
- The twins: `demoResendAction` (`app/design/shell/team/page.tsx:111`, `:141`; `view-as/page.tsx:56`), `demoIssueLink` and `demoRefusedIssueLink` (`app/design/console/businesses/[slug]/page.tsx:68`), all in `"use server"` files. `demoViewAs` is passed unbound (:63). The view-as banner's form is `<form action={end}>` (`app/(app)/view-as-banner.tsx:52`).
- `app/invite-share.tsx`: `"use client"` (:1), `linkOnItsWay` (:56-57), `atOnceWhileLink` (:65-67). Every one of the three forms imports from it.
- Pages drawing the forms: the two screens and their twins, and the import's done screen. That screen draws `SendLinkRow` through `DonePending` (`done-send.tsx:76-95`, `resend={keptAsMade(send.firstLink, links?.keep)}` at `:92`) and `ResendLink` for the expired invites through `DoneExpired` (`:182-246`: `kept = keptAsMade(renew, links?.keep)` at `:196`, `resend={kept}` at `:245`), both over `keptAsMade` (`:108-118`), a plain function, and both drawn in the browser (`startAt` in an effect, `import-view.tsx:571`; `DoneExpired` at `:914`). Their presses: `team-import.spec.ts:364`, `:400` and `:428`.

**The server**
- `app/(app)/team/actions.ts`: `"use server"` (:1); `resendInviteAction` (:211-217) and `firstLinkAction` (:227-237) take `(inviteId, _prev, _form)`; `issueLink` refuses a non-uuid (:250), asks the inviter (:251-252), and refreshes (:256, :263).
- `app/(admin)/admin/businesses/[slug]/actions.ts`: `"use server"` (:1); `inviteLinkAction(inviteId, _prev, _form)` (:79-83) asks `platformCan(staff.role, "staff.invite")` (:84-87).

**React (Next's, `node_modules/next/dist/compiled/`; development builds, the same code minified in production)**
- Flight client (`react-server-dom-turbopack/cjs/react-server-dom-turbopack-client.node.development.js`): `encodeFormData`, settled asynchronously (:825-852); `defaultEncodeFormAction` (:854-885), which throws the pending thenable on a bound reference's first call (:862-865); `registerBoundServerReference` defines `$$FORM_ACTION`, `$$IS_SIGNATURE_EQUAL` and `bind` (:963-995); `bind` keeps `$$FORM_ACTION` (:996-1023); a bound reference calls `callServer(id, bound.concat(args))` (:1030-1039).
- Fizz (`react-dom/cjs/react-dom-server.node.development.js`, version :11396):
  - `getCustomFormFields` (:1315-1338), `nextFormID++` before the call (:1317) and thenables rethrown (:1328-1333);
  - `$RS`, which removes the hidden div and the template and leaves its script (:10667);
  - `injectFormReplayingRuntime`, once per document (:1678-1697);
  - `createPostbackActionStateKey` (:4244-4254);
  - `useActionState`: the server-reference branch (:4259-4298), the plain one (:4300-4307), and the state always bound (:4276, :4300);
  - `<form>`'s attributes and hidden inputs (:2390-2432);
  - `actionJavaScriptURL` and `startHiddenInputChunk` (:10570-10575);
  - the replay script (:10590-10591), which names `$$reactFormReplay` twice and `addEventListener("submit"` once (so does the legacy server's, :10075);
  - bootstrap chunks written after a completed boundary in a resumed render (:8725).
- Client (`react-dom/cjs/react-dom-client.development.js`):
  - a submit over a function action (:20745-20800, `new FormData(form, submitter)` at :20783);
  - hydration accepts the server's `action`, `enctype` and `method` for a function prop (:23334-23347), and skips extra hidden inputs (:24838-24846);
  - hydrated containers, Activity and Suspense retry the queue (:25076-25084);
  - `retryIfBlockedOn` reads `$$reactFormReplay` (:26658-26683), and `scheduleReplayQueueIfNeeded` plays it through `startHostTransition` (:26596-26631).
- Next (`next/dist/server/app-render/action-handler.js`): a POST that decodes to an action without `next-action` is an MPA action, answered with the whole page and its form state (:727-740).
- The project's React (`node_modules/react-dom` 19.3.1, what Vitest's `renderToString` uses: `react-dom-server-legacy.node.development.js`): the same `getCustomFormFields` (:1060-1065) and `useActionState` with `$ACTION_KEY` (:4179-4229).

**Measured by the session (scratchpad `forms/`)**
- `render.cjs`, with Next's React: today's form and inputs (384 B with `n` = 2) and the plain function's form.
- `legacy.cjs`, with Vitest's React: the same.
- `gzip.cjs`: 80 forms −28,641 B raw, −2,975 gzip, −2,033 brotli; 260 forms −93,441 raw, −9,205 gzip, −6,492 brotli. These leave out the streamed parts.
- The same estimate with each form streamed as a part of its own (the template in its place, the hidden div and the `$RS` script after the rows, the `$RS` definition once, two form numbers a form), run inline from `gzip.cjs`: 80 forms −36,033 B raw (35.2 KB), −3,840 gzip, −2,427 brotli; 260 forms −118,451 B (115.7 KB), −12,253 gzip, −7,821 brotli; 26 forms −11,493 B, −1,312 gzip.
- Attributes 54 → 84 B; the replay script 381 B; the `$RS` definition 193 B; a streamed part 90 B with one-digit numbers (template 30, div 21 + 6, script 33), in the twin's `page.html`.
- `hfcheck/fizz.cjs` (Next's Fizz, a real `createServerReference(...).bind`, a `<Suspense>` streamed from `onShellReady`), re-run on this tree: 260 forms 151,420 B, 1,040 hidden inputs, 260 `$RS(`, 263 scripts; over `forInvite` 41,778 B, 0 inputs, 0 `$RS(`, 4 scripts, `$$reactFormReplay` counted twice in the one replay script. 80 forms: 47,340 B against 13,898 B.

**What reads the forms**
- `linkOnItsWay` needs the busy press inside a form (`app/invite-share.tsx:56-57`; `team-people.test.ts:683-720`; `business-people.test.ts:561-606`).
- Button: `disabled={disabled || loading}` and `aria-busy={loading || undefined}` (`packages/ui/button.tsx:71-72`).
- `<form` counts: `business-people.test.ts:269`, `:416`.
- No test, e2e, measure check or tooling reads `$ACTION_`, `multipart/form-data` or `$$reactFormReplay` in markup (a search of `app`, `packages`, `e2e`, `measure` and `tooling`). The one hit, `e2e/chat.spec.ts:845` (`type.startsWith("multipart/form-data")`), reads a request's content-type header in a route on `/chat/<id>`, another screen; the link presses still send their argument as a FormData after the change, so it is unaffected either way. Nothing runs with `javaScriptEnabled: false`. The e2e's flight counts read the flight only (`e2e/flight.ts`).
- The unit tests' stand-ins are plain functions (`team-people.test.ts:78`, `business-people.test.ts:38`). So they already render the `javascript:` action and the replay script, and none of them sees the inputs today.

**Measure**
- The seed: `measure/scale/shape.ts:576-579`, `seed.ts:210-221`.
- The screens: `team` (`measure/screens.ts:410-433`), `team.rest` (`:440-460`: the same `/team`, owner, phone only, its press from 100 people) and `console.business` (`:474-496`). None reads a form. No other screen's path draws the link forms (`teamPath` is the team's chat, `:218`).
- Elements: `checkVisibility()`, with `SCRIPT` counted and never hidden (`measure/collect.ts:552-571`).
- The `domNodes` band: 6,000 / 15,000 (`measure/budgets.ts:443-449`).

**The page's content policy:** `frame-ancestors 'none'; frame-src 'self' <Turnstile>` only (`packages/domain/security-headers.ts:22-25`, `:52`). It blocks neither the replay script nor a `javascript:` form action.

**Styles:** no `:first-child`, `:last-child`, `:only-child`, `:nth-child` or `space-*` in `app/globals.css`, `packages/ui/button.tsx` or `packages/ui/spinner.tsx`. The inputs are `display: none` and take no place in a flex gap.

## 12. What the critic's read changed

Each issue was checked against the code at `ecb30e32` before anything was changed.

1. **The streamed part each bound form brings (high): real, applied.** The Flight client throws the pending thenable on a bound reference's first encode (`:862-865`), Fizz rethrows it (`:1328-1333`), and inside the layouts' and the twins' `<Suspense>` each form is streamed as its own part, whose `$RS` script stays in the DOM. Confirmed in the session's `page.html` (8 forms, 8 `$RS("`, `S:1` to `S:8` each a link form) and by re-running `hfcheck/fizz.cjs` (260 `$RS(`, 263 scripts, 151,420 B against 41,778 B). Changed: section 1 (the goal and the expected sizes), section 2 (step 5, the per-form figure, the imported business's 600 forms), the 3.0 table, `forInvite`'s comment, section 4 (the counts outside `<main>`; `snap.cjs` leaves out `script` elements from the sibling index too), the section 7 gates and table (the console about −1,299 elements to about 5,714 and about −116 KB; `/team` about −399 and −35 KB; at 30 about −129 and −11 KB; gzip −12.0 and −3.8 KB), a new step that counts `$RS("` and `<template id="P:` in commit 1's documents before the gates are set, section 8, risk 6 and default 2. The critic's "about 117 KB" is 1000-byte kilobytes: the inline estimate gives 118,451 B, 115.7 KB in this plan's units. The console now lands well under 6,000, about 290 under.
2. **`team.rest` measures `/team` too (medium): real, applied.** `measure/screens.ts:440-460` loads `/team` on the phone as the owner. It is now among the changing screens with `/team`'s gates, at 300 and at 30, in section 1, section 7, section 8's `measure.md` and `measure-300.html` updates, and section 11's screens.
3. **`$$reactFormReplay` twice in the replay script (medium): real, applied.** The script holds it twice (`c.$$reactFormReplay=c.$$reactFormReplay||[]`, Fizz `:10590-10591`, the legacy server's `:10075`), and the re-run counts 2. Both unit tests now count `addEventListener("submit"` once. The e2e's "holds `$$reactFormReplay`" stays. A note says the unit stand-in can't show the streamed parts.
4. **The early-press e2e proves nothing on its own (medium): real, applied.** Before the scripts go, the test now expects `document.$$reactFormReplay?.length` to be 3, at least one script held and no `aria-busy`; it also holds the action's POST, so after the release it can expect `aria-busy="true"` before the link.
5. **`SendLinkRow` before load, `keptAsMade` (low): real, applied as the named rejected alternative.** `keptAsMade` would keep a link made before load on screen in the moved row (`resend-link.tsx:126` reads it). Not taken: `TeamPeople` draws `<InviteLinks>` itself, so the wrap needs a new component or a change in `PendingLinks`; every press after load would `keep` twice, and `keep` always makes a new Map (`resend-link.tsx:49`); and it still moves no focus. Section 3.4, risk 2 and default 1 say so, and default 1 offers it as a small follow-up. The double press before load on `SendLinkRow` (one link, then a "linked" refusal read as made elsewhere) is now in section 3.4, risk 2 and default 1.
6. **The import's done screen also draws `ResendLink` (low): real, applied.** `DoneExpired` (`done-send.tsx:182-246`, `kept` at `:196`, not `:193`) is named in section 2, 3.0, 3.2, section 5's scope, section 11 and `forInvite`'s comment; the still-green list names `team-import.spec.ts:364`, `:400` and `:428`.
7. **`chat.spec.ts:845` reads `multipart/form-data` (low): real, applied.** It reads a request's content-type header in a route on `/chat/<id>`. Section 11 now says no test reads these strings in markup, and names that one hit as unaffected.
