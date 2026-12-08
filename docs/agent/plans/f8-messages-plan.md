# F8: each screen sends the browser only the words its own parts read

Written 2026-12-08 in a live session, from a reading of the code at `336477d8` (`chat/hidden-fields`: `origin/main` `66f99cb9` plus #328's change; the branch's later `e82c384d` touches docs only). F8 is fix F8 of `docs/agent/plans/scale-300-plan.md:782` and item 2 of "Left" in `docs/HANDOFF.md:207-208` ("The messages floor"). The night's order of 6 December 2026 put it after #328. Three investigations came first: next-intl's and Next's mechanics, the map of what the browser reads, and the guards and the measuring. Three designs followed: A (exact), B (simple) and C (bytes). Section 3.0 says what was taken from each and what was corrected.

Its shape follows `hidden-fields-plan.md` (#328) and `heavy-team-plan.md` (#324).

- **Branch:** `chat/f8-messages`, from `origin/main` once #328 is merged. It narrows translators in `business-people.tsx` and `team-people.tsx`, which #328's tests draw, so don't stack on `chat/hidden-fields`.
- **One PR, five commits** (section 9, default 6).

**Before you start**
- Read CLAUDE.md, AGENTS.md, and `docs/HANDOFF.md` sections 5 (how a change ships) and 11 (things that bite).
- The stack: Next 16.4.6 with `cacheComponents`, `partialPrefetching` and the React Compiler (`next.config.ts:12`, `:37`, `:38`); next-intl and use-intl 4.15.1.
- Judge sizes on a build (`pnpm build`, then `next start`), never on `pnpm dev`. A dev document carries the messages once; a built dynamic document carries them twice (section 2.3).
- The test business's ids and numbers never go into `app/`, `e2e/`, `packages/`, `i18n/`, or any folder `tooling/measure-guards.test.ts` reads. That includes tests and comments.
- Stage files by name, never with `git add -A`.
- Local Node is 20.11: put the portable Node 22 first on PATH and run pnpm through corepack.
- Run `pnpm check` unpiped, and push in a separate step. Run `pnpm build` before every push, since this change adds layouts.
- From commit 3 on, run `pnpm messages:map`, then `pnpm check`, whenever you merge main into the branch or change a `useTranslations` in browser code.

Units: 1 KB = 1024 B and 1 MB = 1024² B, as in `measure/budgets.ts`. "Opened" is the decoded document (`documentDecoded`). "A copy" is the messages once, as JSON.

## 1. Goal and limits

Today every screen's document carries all of `messages/he.json`, twice, because the root layout's `<NextIntlClientProvider>` has no `messages` prop (section 2). That floor is most of the 1.4 to 1.7 MB the heavy pages open at 300, and nearly all of an empty screen.

This PR sends each screen only the words its browser parts can ask for:
- the root layout gives the browser the four words `app/error.tsx` reads;
- each frame adds its own words: (app), the console, the station, sign-in and the public pages;
- each area of the app and of the console gets a one-line layout that adds the words of that area's browser parts;
- which words each layout adds comes from a map that a walker makes from the code, and `pnpm check` holds the map to the code.

**Limits**
- **Nothing a person sees or hears changes.** This holds on every screen, in Hebrew and English, signed in or out, with or without a business's own sentences. The words, focus moves, announcements and layout stay the same at every width. The server's translators keep the whole tree.
- **No missing word can ship.** If a browser part asks for a word its screen doesn't carry, `pnpm check` fails: the map is made from the code, and tsc holds every key to its namespace. Behind that check stand:
  - every unit test that draws a browser part with its route's words;
  - every e2e test;
  - the measuring;
  - the error log.
- **No key moves or changes its name.** A business's sentence is stored by its key.
- **No screen changes how it is rendered.** `pnpm build`'s route table (static, partial, dynamic) stays the same.

**Expected sizes** (section 6; the same at 300 and at 30, since the words don't grow with the people)
- Every measured screen opens 0.79 to 0.97 MB less.
- The words left are 3.9 KB a copy (the console's home) to 86.8 KB (pay), instead of 460.3 KB.
- `messagesBrotli` goes from 98.1 KB to 1.1–18.9 KB.
- What `next start` sends (gzip) drops by about 175 to 215 KB a screen.
- A press answer that reads the screen again drops by about 0.36 to 0.45 MB.
- The heavy pages fall under the 1 MB line:

| Heavy page | Today | After |
|---|--:|--:|
| `/team` | about 1.37 MB | about 0.5 MB |
| The console's business page | about 1.59 MB | about 0.64 MB |
| The team's hours (`/clock/team`) | about 1.6 MB | about 0.71 MB |
| The team's availability | about 1.4 MB | about 0.48 MB |

Every provider's words, the areas' too, come twice in a document: once in the page's flight and once in the flight Next keeps for the next screen (section 11).

## 2. Where the bytes come from

### 2.1 The file

`messages/he.json` is 562,965 B on disk and 471,382 B as JSON (460.3 KB). Two docs still give older figures: `docs/measure.md:213` says 561,364 B, and `scale-300-plan.md:423` says 525,258 B.

Its 15 namespaces, measured as JSON:

| Namespace | Bytes | Read in the browser by |
|---|--:|---|
| `app` | 355,521 | The app's screens, each reading its own part. The largest parts: `app.manage` 43.0 KB, `app.team` 40.3, `app.pay` 39.7, `app.orders` 37.9, `app.lists` 33.9, `app.clock` 28.5, `app.chat` 25.8, `app.build` 23.4, `app.notifications` 20.5, `app.file` 17.7 |
| `admin` | 37,633 | the console |
| `design` | 36,891 | `/design` only |
| `modules` | 20,266 | the module settings, roles, chat and order-taking screens |
| `auth`, `ui`, `accessibility`, `station`, `shell`, `banks`, `pensionFunds`, `errors`, `days`, `cities`, `metadata` | 5,644; 4,636; 4,106; 2,842; 1,597; 747; 454; 310; 292; 201; 88 | |

`messages/en.json` (379,698 B as JSON) isn't sent. The locale is Hebrew (`i18n/request.ts`), and English goes only where a frame asks for it: the hiring file's `FileFrame` and two twins.

### 2.2 How it reaches the browser

1. `app/layout.tsx:80` renders `<NextIntlClientProvider>{children}</NextIntlClientProvider>` with no props.
2. next-intl's server provider fills in what is missing (`next-intl/dist/esm/development/react-server/NextIntlClientProviderServer.js`): `messages: messages === undefined ? await getMessages() : messages`. `getMessages()` returns the whole of he.json (`i18n/request.ts`). So the whole tree becomes a prop of a client component and goes out in the flight.
3. A provider nested in the browser replaces its parent's messages; it never merges them (`use-intl/dist/esm/development/react.js:44`: `messages: messages === undefined ? prevContext?.messages : messages`). It inherits everything else from its parent: formats, time zone, `now`, `onError` (`:41-47`).
4. `WordingProvider` (`app/(app)/wording-provider.tsx:22-43`) merges a business's sentences over the whole tree in the browser. It uses `mergeWording` (`packages/domain/wording.ts:175-200`), which writes only string leaves already in the tree and returns the tree itself when there are no sentences. `WordingProvider` is drawn in five places:
   - the (app) frame (`app/(app)/layout.tsx:189`);
   - the station's orders (`app/(station)/station/orders/order-station-page.tsx:32`);
   - the console's invite wording, twice (`business-view.tsx:247`, `people/new/add-person-view.tsx:52`);
   - a twin (`app/design/order-taking/restaurant-words.tsx:17`).

### 2.3 Twice in every dynamic document

- `partialPrefetching: true` (`next.config.ts:37`), with `cachedNavigations` on under `cacheComponents`, makes the HTML render take prefetch mode 2 (`next/dist/server/app-render/app-render.js:3045-3050`).
- In that mode the document embeds a second flight, the runtime prefetch, as field `p` of the payload (`:2197-2256`). Next's own comment says it "increases the response payload size" (`:545`).
- The session's saved document of `/design/shell/team` (1,147,804 B) has both copies. The first is in the provider's row. The second is inside row `26` (`26:o…`, which the payload names with `"p":"$26"`). Each is 511,630 B inline.
- A static route carries one copy: `.next/server/app/accessibility.html` and `enter.html` hold 511,665 B each.
- `next dev` embeds no `p` (`app-render.js:2097-2160`).
- At 300, `/me`'s flight is 970 KB: 2 × 460.3 KB of messages plus about 50 KB of data (#328's run log).

One copy is 471,382 B as JSON and 511,665 B as Next writes it into the HTML. Each flight chunk is JSON-stringified again: that adds 28,843 B for its `"` and `\`, and 11,440 B for its 2,288 `<`, `>` and `&`, written as `<` and so on (the session's `f8-work/plan/inline.cjs`).

Two copies are 999.3 KB opened. That is the "floor of about 1.1 MB" in `docs/measure.md:727`, `:810`, `:845`, `:883`, `:927` and `:971`.

### 2.4 On the wire

| Messages compressed (`f8-work/plan/two.cjs`) | brotli (quality 5, as `measure/collect.ts` packs) | gzip |
|---|--:|--:|
| one copy | 100,475 B (98.1 KB) | 108,830 B |
| two copies in one stream | 100,487 B | 216,636 B |

- **brotli:** its window reaches back to the first copy, so the second copy costs almost nothing.
- **gzip:** its 32 KB window can't reach back, so it pays for both. `next start` sends gzip, so `documentSent` pays for both copies, about 212 KB a screen.
- **The saved twin's document:** 244,634 B in gzip, or 19,147 B with both copies emptied. In brotli, 110,483 B and 12,783 B.

### 2.5 What the measuring sees today

- `messagesSpan` (`measure/collect.ts:446-476`) finds the first `"messages":{"metadata":` and nothing else. `documentOf` (`:479-503`) takes only that copy out of the data.
- So the second copy has been counted as data. On every dynamic screen, `dataBrotli` includes about 98 KB of messages. On `/me` at 300, "the data without the messages" is 105 KB brotli, and about 98 KB of that is the second copy.
- After F8 no provider's words start with `metadata`, so the detector would find nothing at all. It is fixed first (section 3.6).

### 2.6 Press answers

A server action that reads the screen again renders from the root, with no `p`, so each answer carries one whole copy today. That covers `refresh()` and `revalidatePath`, in 25 files. At 300, one approval's answer is 954 KB (`docs/measure.md:839`).

### 2.7 What the browser actually reads

This comes from the session's walker over the import graph: `f8-work/grain.cjs` and its output `grain-B2-planB.json`, with `f8-work/plan/sizes.cjs` and `plan/once.cjs` for the tables below.

- **No single cut for the whole app helps.** The namespaces all browser files ask for add up to 465,532 B of the 471,382, so the cut has to be made per screen.
- **After the narrowings of section 3.2**, the 81 real pages need 3.9 KB (the console's home) to 90.1 KB (the console's lists) a copy.
- **Without the narrowings**, several screens need about 360 KB, because a few browser parts ask for a whole namespace:
  - `useTranslations()`, the whole tree: `schedule-builder.tsx:395`, `:851`, and `build/shift-sheet.tsx:185`, `:425`.
  - `useTranslations("app")`:
    - `me/profile-editor.tsx:191`, `availability/team/team-answers.tsx:74`, `team/team-people.tsx:174`;
    - the shift and swap files: `week-board.tsx:144`, `:467`, `:537`, `:639`; `shifts/my-shifts-board.tsx:66`, `past-requests.tsx:27`, `shift-card.tsx:147`, `:357`, `shift-sheet.tsx:121`, `:214`, `swap-notice.tsx:31`; `swaps/approvals-board.tsx:82`, `ended-requests.tsx:38`;
    - `AppT` (`shifts/shift-text.tsx:35`) hands this translator on to the helpers.
  - `useTranslations("admin")`: `business-people.tsx:52`, `admin/new/new-business-form.tsx:474`.
  - `useTranslations("modules")`: `chat/inbox-pane.tsx:54`, `orders/menu/menu-view.tsx:82`, `categories/categories-view.tsx:33`, `places/places-view.tsx:31`, `manage/roles/roles-view.tsx:142`, `manage/settings-form.tsx:68`, `settings/business-settings-view.tsx:85`.
- **Two small helpers pull whole files into every frame:**
  - `usePlaceWords` (`orders/orders-parts.tsx:49-65`) brings all of `app.orders` (37.9 KB) into the (app) frame through its 6 importers: `orders-outbox.tsx:7`, `app/sign-out-form.tsx:7`, `clock/station/lock-station.tsx:35`, `orders/orders-provider.tsx:48`, and the twins' `mode-shell.tsx:7` and `twin-mode.tsx:21`.
  - `authFieldsClass` (`(auth)/auth-screen.tsx:35`) brings all of `auth` in through `code-field.tsx:15`, `enter-form.tsx:15`, `sign-in-form.tsx` and `(public)/accessibility/statement.tsx`.

## 3. The design

### 3.0 The choice

| | How the words are split | Saving on the measured screens | Churn and upkeep | Risk |
|---|---|---|---|---|
| A, exact | A provider in every page and layout (a two-line codemod on 204 files); whole namespaces | The most at namespace level | 204 boundary files; every new page needs its wrapper | Low: sound by construction |
| **B, simple (chosen)** | **One provider per area layout (32 new one-line layouts, 6 wrapped); whole namespaces** | **99% of A's (470 of 474 KB a copy, B's own count)** | **No page file changes. A new page in an area needs nothing; a new area needs one layout, and the test names it** | **Low: sound by construction** |
| C, bytes | A provider in each JSX return of every page; a map of exact key paths | 1 to 16 KB a copy more than A | About 190 wrapped files; a generated list of about 8,000 lines; keys followed through helpers | Higher: a key read through a pattern can escape the reading |

**B is chosen**: it has the least churn and almost all of the saving. Ideas grafted from the others:
- **From A:**
  - the guard rules (R1 to R11 in section 4.1), including A's "only known route shapes", "global-error asks for nothing" and "every server provider names its messages";
  - the map checked as a file snapshot;
  - the e2e net in the `context` fixture;
  - `onError` reporting a missing word to the log;
  - the fold test;
  - the list of narrowings.
- **From C:**
  - the corrections: WordingProvider's five call sites, `usePlaceWords` and `authFieldsClass`, and the two copies confirmed in the run log;
  - the frame's provider placed outside its `<Suspense>`, so one element covers both of `Shell`'s branches;
  - ~~the finding that words under a dynamic part come once~~: it holds only for words drawn inside a page after an uncached read, which B doesn't do. Every layout provider, the areas' too, is its own segment and comes twice (section 11).
- **From B:** everything else, including its splits where one folder alone needs a big namespace.

**One correction to A and B.** Both pass five single sentences from the server as props: `app.signOut`, `app.team.noName`, `app.manage.undo`, `app.build.today` and `app.build.awayOnShift`. They assumed a translator needs its whole namespace present. It doesn't: a translator over `app.build` reads a word only when asked for it, so the namespace on that screen can hold just the words the screen asks for.
- `useLeaves` (section 3.2) names those words, TypeScript holds every call to them, and the map sends only them.
- No prop passes through a server view, a client parent or a twin.
- `awayOnShift`, which takes `{names}`, is still formatted by next-intl, as today.

**Also corrected:**
- **A missing word never throws**, though `file-messages.test.ts:9-13` says it does. It logs a `console.error` (use-intl's `defaultOnError`) and draws its key path, `namespace.key`.
- **`t.has` returns false silently** for a word that isn't there. So any namespace a `has` reads travels whole: `modules` in `settings-form.tsx:152`, `banks` in `me/file/steps/bank-step.tsx:328`.

**Area against page.** Per page would need about 60 more layouts. On a measured screen it would save at most 5.8 KB a copy more (`grain-B2-planB.json`):
- the schedule: 27.2 KB by area against 21.4 KB by page;
- `/clock`: 39.2 against 36.6;
- most screens: the same either way.

Default 1.

### 3.1 Pure helpers: `packages/domain/messages.ts` (commit 3)

```ts
import type { MessageTree } from "./wording";

/**
 * The parts of a tree at these paths (a namespace, or one word), in the
 * tree's own shape. Each part is the tree's own object, not a copy, so a
 * part sent twice in one answer goes once (Flight keeps one per object).
 * A path not in the tree throws: the map was made from another tree.
 */
export function pickMessages(tree: MessageTree, paths: readonly string[]): MessageTree;

/**
 * `own` laid over `parent`, namespace by namespace, neither changed. With
 * nothing of its own, `parent` itself, so a provider over it changes
 * nothing for the parts that read it.
 */
export function mergeMessages(parent: MessageTree, own: MessageTree): MessageTree;

/** The paths none of which lies under another of them. */
export function outermost(paths: readonly string[]): string[];

/** The paths not carried already: neither equal to nor under one of `carried`. */
export function notCarried(paths: readonly string[], carried: readonly string[]): string[];
```

### 3.2 Each translator names only what it reads (commit 2)

This commit changes no behaviour. Every screen still has the whole tree in commit 2, and next-intl types every key from he.json, so tsc proves each rewritten call reads the same word. A small codemod (in scratch, not committed) does the mechanical part.

**New: `useLeaves` in `app/leaves.ts`**

```ts
/**
 * A translator for a few words of a namespace, named here, where the rest
 * of the namespace isn't on this screen: only these words go to the
 * browser (the map reads the list), and TypeScript holds every call to
 * them. Over the whole tree, as in the tests, it reads what
 * `useTranslations(namespace)` reads.
 */
export function useLeaves<N extends Namespace, const L extends WordOf<N>>(
  namespace: N,
  leaves: readonly L[],
): (key: L, values?: TranslationValues) => string;
```

- It returns `useTranslations(namespace)`, typed down to the listed words.
- `WordOf<N>` is the set of the namespace's keys whose value is a string, taken from he.json's type, so a renamed word fails tsc.
- A function that takes fewer keys can't be passed where a whole translator is expected, so the narrowed translator can't leak into a helper.

**The narrowings**

| File:line | Today | After |
|---|---|---|
| `schedule/build/schedule-builder.tsx:395` | `useTranslations()` | `useTranslations("app.build")`; `useLeaves("app.manage", ["undo"])` |
| `schedule-builder.tsx:851` | `useTranslations()` (the file has 74 literal calls and 7 templates) | `app.build`, `app.shifts.week`, `app.availability.weekdays`, `days`; `useLeaves("app.shifts", ["former"])`, `useLeaves("app.team", ["noName"])` |
| `schedule/build/shift-sheet.tsx:185`, `:425` | `useTranslations()` | `app.availability.weekdays`; `:425` also gets `useLeaves("app.shifts", ["former"])` and `useLeaves("app.team", ["noName"])` |
| `me/profile-editor.tsx:191` | `"app"` | `app.me`, `app.nav`; `useLeaves("app", ["signOut"])` |
| `availability/team/team-answers.tsx:74` | `"app"` | `app.availability`, `app.team.roles`; `useLeaves("app.team", ["noName"])` |
| `team/team-people.tsx:174` | `"app"` | `app.team` |
| The shift and swap files of 2.7 | `"app"`, with `AppT` in the helpers | `useShiftWords()`: `{ shifts, swaps, weekdays }` over `app.shifts`, `app.swaps`, `app.availability.weekdays`. Where `build.today` or `build.awayOnShift` is drawn (`week-board.tsx:144`, `:537`, `:639`; `shift-card.tsx:147`; `my-shifts-board.tsx:66`): `useLeaves("app.build", [the words that site reads])` |
| `shifts/swap-notice.tsx:31` | `"app"`, called as `t(SWAP_DONE[…])` | `app.shifts.swap`; `SWAP_DONE` (`swap-focus.ts:12-16`) drops its `shifts.swap.` prefix |
| `business-people.tsx:52` | `"admin"` | `admin.setup`, `admin.memberRoles` |
| `admin/new/new-business-form.tsx:474` | `"admin"` | `admin.newBusiness`, `admin.memberRoles` |
| `chat/inbox-pane.tsx:54` | `"modules"` | `modules.chat` |
| `menu-view.tsx:82`, `categories-view.tsx:33`, `places-view.tsx:31` | `"modules"` | `modules.order_taking` |
| `chat/today-announcement.tsx:36` | `app.chat` | `app.chat.announcement` |
| `lists/sent-notice.tsx:38` | `app.lists` | `app.lists.send` |
| `notifications/push-ask-today.tsx:396`, `push-ask.tsx:154` | `app.notifications` | `app.notifications.ask`, `app.notifications.push` |

**`shift-text.tsx`**
- `AppT` is replaced by `ShiftWords = { shifts, swaps, weekdays }`, typed as next-intl's translators for those three namespaces. The helpers take it in place of `t`.
- The browser builds it with `useShiftWords()`.
- The four server views that call the helpers (`schedule-view.tsx`, `availability-view.tsx`, `schedule-build-view.tsx`, `my-shifts-view.tsx`) build it with `translator(wording, "app.shifts")` and the same for the other two, so the business's sentences still reach them.
- `shift-text.test.ts` (`:210`) builds its words the same way.

**Not narrowed** (allow-listed in R3, each with its reason)
- `settings-form.tsx:68` and `business-settings-view.tsx:85` read `modules` through the module on screen, with `t.has`.
- `roles-view.tsx:142` names every area by its module (`` tm(`${area}.name`) ``). A follow-up can send roles' area names from the server, saving about 19.8 KB a copy on `/manage/roles` (default 7).

**Two helpers move to files of their own**
- **`app/(app)/orders/place-words.ts`** takes `usePlaceWords` and `Where` out of `orders-parts.tsx:42-65`. `orders-parts.tsx` and the 6 importers import them from there. The (app) frame then carries 5.8 KB of words instead of all of `app.orders`.
- **`app/(auth)/auth-fields.ts`** takes `authFieldsClass` out of `auth-screen.tsx:35`. Its 4 importers take it from there, so they no longer pull in `Wordmark`'s `useTranslations("auth")`.

### 3.3 The map and the walker (commit 3)

**`i18n/client-messages.json`** (generated; Biome ignores it)
- One key per boundary folder under `app/`: `""` for the root, `"(app)"`, `"(app)/clock/pay"`, and so on.
- Each value is a sorted list of the namespaces and named words that boundary adds, minus what the boundaries above it carry.
- It names paths, never words, so editing a sentence never touches it.

**`i18n/client-messages.ts`** (imported only by server files and tests; R4)
- `type MessagesAt = keyof typeof map`, so a mistyped `at` fails tsc;
- `messagesAt(all, at)`: `pickMessages(all, map[at])`;
- `chainOf(folder)`: the boundaries a route folder sits under, root first;
- `messagesForRoute(folder, all, wording?)`: what the browser has under a route folder, folded the way the providers fold it (for tests).

**`tooling/client-messages.ts`, the walker.** It reads TypeScript's AST and resolves imports with `ts.resolveModuleName` over the parsed `tsconfig.json`, so the aliases come from there rather than being typed by hand. It works in five steps:
1. **Boundaries.** It finds every `layout.tsx` that renders `<ClientMessages at="…">`, plus the root.
2. **Route files.** It finds every `page`, `layout`, `loading`, `error` and `not-found` under `app/`, leaving out `app/design/`. Each belongs to the nearest boundary at or above its folder. A segment's `loading`, `error` and `not-found` render inside its own layout and outside its page.
3. **Browser files.** From each route file it follows:
   - value imports, `export … from`, side-effect imports and literal `import()`;
   - but not imports that are all `type`.

   A file is browser code from its `"use client"` down. The walk stops at `"use server"` and at `node_modules`.
4. **Words.** In every browser file it reads next-intl's `useTranslations("…")` (matched by import, so a renamed import still counts) and `useLeaves("…", ["…"])`.
5. **Lists.** Each boundary gets `notCarried(outermost(its words), what its ancestors carry)`.

**`pnpm messages:map`** is `vitest run tooling/client-messages.test.ts -u`. R1 compares the walker's map with the file (`toMatchFileSnapshot`), and `-u` writes it. When R1 fails, it lists, for each boundary that changed, which file asks for which namespace.

### 3.4 The providers (commit 3)

**`app/more-messages.tsx`** (`"use client"`)

```tsx
/** A business's sentences, for every provider below WordingProvider. */
export const WordingContext = createContext<Wording>({});

/**
 * An area's words, laid over its parent's, with the business's sentences
 * on them. A nested provider replaces its parent's messages, so this one
 * gets the merged tree. Drawn always, with no key: the same element
 * whatever the words, so nothing below it is drawn anew.
 */
export function MoreMessages({
  messages,
  children,
}: {
  messages: AbstractIntlMessages;
  children: ReactNode;
}) {
  const parent = useMessages();
  const overrides = use(WordingContext);
  const locale = useLocale();
  const merged = useMemo(
    () =>
      mergeMessages(
        parent as MessageTree,
        mergeWording(messages as MessageTree, overrides),
      ),
    [parent, messages, overrides],
  );
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={merged as AbstractIntlMessages}
      onError={heard}
    >
      {children}
    </NextIntlClientProvider>
  );
}
```

`heard` is defined at module level, so the provider's memo keeps it. It does three things:
1. It calls `console.error(error)`, as next-intl's default does, so the e2e and the measuring still hear it.
2. In development it adds a second line: "a word this screen doesn't carry: `pnpm messages:map`".
3. In the browser, for `MISSING_MESSAGE` and `INSUFFICIENT_PATH`, it calls `reportBrowserError("uncaught", error)` (`app/error-report.ts:48`), which keeps its limit of five a page and its dedupe.

The error log's listener hears only `error` and `unhandledrejection`, so without step 3 a missing word would never reach it (default 4).

The prop is named `messages` on purpose: the measuring finds the words by that name (section 3.6).

**`app/client-messages.tsx`** (`import "server-only"`)

```tsx
/** The root's words (what app/error.tsx reads), with the config's locale, time zone and formats. */
export async function RootMessages({ children }: { children: ReactNode }) {
  const all = await getMessages();
  return (
    <NextIntlClientProvider messages={messagesAt(all, "")}>
      {children}
    </NextIntlClientProvider>
  );
}

/** The words a boundary adds, from the map. */
export async function ClientMessages({
  at,
  children,
}: {
  at: Exclude<MessagesAt, "">;
  children: ReactNode;
}) {
  const all = await getMessages();
  return <MoreMessages messages={messagesAt(all, at)}>{children}</MoreMessages>;
}

/** Every word: the design twins, which mirror every screen. */
export async function AllMessages({ children }: { children: ReactNode }) {
  return (
    <NextIntlClientProvider messages={await getMessages()}>
      {children}
    </NextIntlClientProvider>
  );
}
```

`getMessages()` reads no request data. The root already awaits it outside any `<Suspense>`, so the new layouts stay static where they are static.

**`app/(app)/wording-provider.tsx`.** Its return goes inside `<WordingContext value={overrides}>`, and nothing else changes.
- A `MoreMessages` below it applies the business's sentences to its own words, and only to them, since `mergeWording` writes only what's there.
- The file's comment is updated to say so.
- Its five call sites don't change.

### 3.5 Where the providers go (commit 3)

**The root.** `app/layout.tsx:80` becomes `<RootMessages>{children}</RootMessages>`, in the same place, after `<OldBrowser />`. `RootLayout` stays sync.

**The frames, wrapped outside their `<Suspense>`**
- `app/(app)/layout.tsx:46-50` becomes `<ClientMessages at="(app)"><Suspense fallback={<Loading />}><Shell>{children}</Shell></Suspense></ClientMessages>`. One element then covers both of `Shell`'s branches (the business's shell and `NoBusinessScreen`, `:64-85`) and the loading screen.
- `app/(admin)/layout.tsx:22-28`: the same.
- `app/(station)/layout.tsx:26-28` becomes `return <ClientMessages at="(station)">{children}</ClientMessages>`.

**Three async layouts with early returns, wrapped whole.** The body becomes an inner component, and the default export returns `<ClientMessages at="…"><Inner {...props} /></ClientMessages>`, so every return is covered:
- `app/(app)/orders/layout.tsx:23-52` (`if (!access) return children;` at `:29`);
- `chat/(talk)/layout.tsx:27-53` (the viewing view at `:30`);
- `chat/documents/layout.tsx:16-26` (`:24`).

**32 new layouts.** Each is `export default function Layout({ children }: LayoutProps<"…">) { return <ClientMessages at="<its folder>">{children}</ClientMessages>; }`.
- Under `(app)`: `clock`, `clock/pay`, `home`, `lists`, `lists/templates`, `manage/[module]`, `manage/access`, `manage/activity`, `manage/business`, `manage/departments`, `manage/roles`, `me`, `me/file`, `notifications`, `notifications/settings`, `schedule`, `schedule/build`, `team`, `team/[person]`, `team/import`.
- Under `(admin)/admin`: `new` and `businesses/[slug]`, and inside `businesses/[slug]`: `access`, `lists`, `menu`, `people`, `roles`, `settings`, `wording`.
- `(auth)` and `(public)`.
- `app/design/layout.tsx`, with `<AllMessages>`, so the twins keep every word, as today (default 2).

**No provider**
- `(account)`: its one browser part, `past-number.tsx`, asks for no words.
- The pages whose words are already above them: the manage home, `lists/today`, the orders' `menu`, `mine` and `prep`, `team/invite`, and `storefront`.

**The words each boundary adds.** These are the session's estimate (`grain-B2-planB.json`, JSON / brotli, in KB); the walker writes the real lists.

| Boundary | Adds | Boundary | Adds |
|---|---|---|---|
| root | 0.2 / 0.1 (`errors`' four words) | `(app)` | 5.8 / 1.6 |
| `(admin)` | 3.7 / 1.1 | `(station)` | 68.9 / 15.7 |
| `(auth)` | 8.8 / 2.5 | `(public)` | 2.5 / 0.7 |
| `(app)/home` | 31.5 / 7.6 | `(app)/schedule` | 21.3 / 5.3 |
| `schedule/build` | 23.4 / 4.9 | `(app)/clock` | 33.3 / 7.9 |
| `clock/pay` | 49.2 / 11.0 | `(app)/team` | 41.8 / 9.6 |
| `team/[person]` | 10.6 / 3.1 | `team/import` | 3.1 / 0.9 |
| `chat/(talk)` | 27.0 / 6.4 | `chat/documents` | 12.7 / 3.4 |
| `(app)/lists` | 34.3 / 7.7 | `lists/templates` | 43.0 / 10.3 |
| `(app)/me` | 12.2 / 3.5 | `me/file` | 19.7 / 5.6 |
| `(app)/notifications` | 3.3 / 1.1 | `notifications/settings` | 20.5 / 4.8 |
| `(app)/orders` | 41.9 / 9.9 | `manage/[module]` | 63.2 / 15.4 |
| `manage/access` | 44.1 / 10.1 | `manage/activity` | 0.7 / 0.4 |
| `manage/business` | 43.6 / 10.6 | `manage/departments` | 43.1 / 10.3 |
| `manage/roles` | 63.4 / 15.4 | console `[slug]` | 9.0 / 2.5 |
| `[slug]/access` | 44.1 / 10.1 | `[slug]/lists` | 77.3 / 17.1 |
| `[slug]/menu` | 10.9 / 3.2 | `[slug]/people` | 46.7 / 10.7 |
| `[slug]/roles` | 63.4 / 15.4 | `[slug]/settings` | 64.4 / 15.9 |
| `[slug]/wording` | 2.2 / 0.9 | `admin/new` | 18.9 / 4.6 |

**The hiring file.** `me/file` adds exactly the hiring file's own list, `FILE_NAMESPACES` (`me/file/file-messages.ts:21-27`): `app.file`, `banks`, `pensionFunds`, `ui.captcha`, `ui.codeSlots`.
- In Hebrew, `FileFrame` inherits them (`file-frame.tsx:35-48`, `messages={english ? messages : undefined}`).
- In English, it still replaces them with `fileMessages(en)` (`file-view.tsx:56`), as today.

### 3.6 The measuring's detector (commit 1)

In `measure/collect.ts`:
- **`messagesSpans(payload, topKeys)`** replaces `messagesSpan`. It finds every object after `"messages":` whose top-level keys are all among he.json's (at least one), matched brace for brace as now. A chat's `"messages":[…]` or `{"id":…}` never counts.
- **`documentOf(html, topKeys)`** changes three things:
  - `messages` becomes `{ decoded, brotli, spans }`: the spans' bytes summed, the brotli of the spans joined in order, and how many spans there were;
  - `data` is the payload with every span taken out;
  - `flight` gains the number of flight `<script>`s, so a change in elements can be read against it.
- **`flightRows(payload)`** (added after the check, section 11) joins back the streams a payload embeds before the spans are read. The flight Next keeps for the next screen (`p`) arrives as typed-array rows of one id (`26:o<length>,<bytes>`), cut every 4,096 bytes, even inside a word or a key, with the page's own rows between the pieces. The rows' headers count as data. A payload that stops reading as rows is kept as it is. `wordsEnd` refuses a key that isn't JSON (a raw newline in it) instead of throwing.
- **`messagesTopKeys()`** replaces `messagesFirstKey()`. Its call sites change with it:
  - `collect.ts:2232` (`options.firstKey` becomes `topKeys`);
  - `screen-run.ts:143` and `:341`;
  - `setup.measure.ts:439`;
  - `writes.measure.ts:1857` and `:2763`;
  - `clock.measure.ts:375`.
- **The run's summary** prints `spans` and the flight scripts beside `messagesBrotli`.
- **`measure/README.md:147`** says what the detector does now.

`messagesBrotli` (`measure/budgets.ts:249-252`) keeps its meaning, now read from the joined spans. Today that is 98.1 KB, because brotli takes the second copy almost free.

### 3.7 The e2e net (commit 1)

- **New `e2e/missing-words.ts`.**
  - `hearWords(context, testInfo)` listens to `context.on("console")` for errors whose text holds `MISSING_MESSAGE` or `INSUFFICIENT_PATH`, and keeps them per test. These are use-intl's codes: production logs "MISSING_MESSAGE: app.x.y (he)", and development logs "Could not resolve `app.x.y` in messages for locale `he`." under the code.
  - `wordsHeard(testInfo)` returns what was heard.
- **`e2e/test.ts:20-26`.**
  - The `context` fixture calls `hearWords(context, testInfo)`.
  - A new automatic fixture expects `wordsHeard(testInfo)` to be empty when the test ends ("words missing in the browser"), so it covers every context a test opens.
  - Biome refuses an empty fixture pattern, so the new fixture destructures `browserName`, a worker-scoped built-in: it is set up first and torn down last, after the `context` fixture closed its context, so an error from the test's last step is still heard.
- **Other contexts.** `secondPage` (`e2e/session.ts:80-97`) and every context a spec opens a page in call `hearWords` beside `standInForTurnstile`. Specs open pages in 5 contexts themselves: `clock-code.spec.ts:710`; `invite.spec.ts:84`; `notification-settings.spec.ts:468`; `push-card.spec.ts:174`; `shift-swaps.spec.ts:89`, whose `as()` helper has no `testInfo` and passes `test.info()`. `chat-files.spec.ts`'s four contexts make requests only and open no page.

### 3.8 What stays the same

- **The server:** `i18n/request.ts`, `getTranslations`, `translator(wording, …)` (`app/(app)/wording.ts`), `currentWording()` and the actions. The server still has the whole tree.
- **Every page file**, and every key and sentence in `messages/*.json`.
- **The words each part reads in the browser:** under each boundary, a part reads the same tree as today on the paths it asks for (R1, the fold test).
- **The design twins:** `AllMessages` gives them the whole tree. The gallery's own provider (`app/design/gallery.tsx:214`) and the English twin (`design/shell/clock/team/[person]/page.tsx:95`) stay as they are.
- **Each provider's time zone, formats and `now`:** the nested ones inherit them (`react.js:41-47`).
- **Elements and markup:** the providers draw no element.

## 4. Guards and tests

### 4.1 Tooling: `tooling/client-messages.test.ts` (commit 3)

Each rule is its own `it`, and each failure says what to do. Every rule fails on main, which has no map, no boundaries and no `RootMessages`.

- **R1. The map is fresh.** The walker's map equals `i18n/client-messages.json` (`toMatchFileSnapshot`). The failure names `pnpm messages:map` and lists, for each boundary that changed, which file asks for which namespace.
  - Proves: no browser part asks for a word its boundaries don't send.
  - Taking a namespace out of the file by hand makes it fail (run once; recorded in commit 3's message).
- **R2. Namespaces are literal.**
  - In `app/`, `packages/ui` and `modules/`, every use of next-intl's `useTranslations` (matched by import, not by name) is a call with one non-empty string literal.
  - Every `useLeaves` has a literal namespace and an array of literal words, each a string in he.json.
  - No `import * as` next-intl and no `use-intl` import.
  - Fails on main at the four `useTranslations()` calls.
- **R3. No whole namespace in the browser.** No browser translator stands on the whole tree or on all of `app`, `admin`, `modules`, `ui` or `design`, except through `useLeaves` and an allow-list. Each allow-list entry has a reason and its file must exist:
  - `settings-form.tsx`, `business-settings-view.tsx` and `roles-view.tsx`, for `modules`;
  - `app/design/**`.

  Fails on main at the 26 translators of 2.7 that are not allow-listed.
- **R4. The plumbing stays in known files.**
  - `NextIntlClientProvider`, `useMessages`, `createTranslator`, `IntlProvider` and next-intl's `getMessages` (matched by import, since `@db/chat` has its own `getMessages`) appear only in `app/client-messages.tsx`, `app/more-messages.tsx`, `app/(app)/wording-provider.tsx`, `app/(app)/wording.ts`, `app/(app)/me/file/file-frame.tsx`, `i18n/request.ts` and `app/design/**`.
  - Every server `NextIntlClientProvider` passes `messages=`: leaving it out sends the whole tree again.
  - `i18n/client-messages.json` and `.ts` are imported only by server files and tests.
  - A messages JSON appears in browser code only in `app/design/gallery.tsx`.
  - Fails on main at `app/layout.tsx:80`.
- **R5. The import graph is complete.** Every relative or alias import in `app/`, `packages/`, `modules/` and `i18n/` resolves. No `require()`, no computed `import()`, and no `lazy()` or `next/dynamic` without a literal import. The walker lists what it couldn't follow, and that list is empty.
- **R6. Only known route shapes.** No `template`, `default`, `global-not-found`, `forbidden` or `unauthorized` file, no `@slot` or `(.)` folder, and no `.js` page. The failure says: "teach the walker first".
- **R7. Boundaries are in their place.**
  - Every key but the root has an `app/<key>/layout.tsx` whose default export returns `<ClientMessages at="<key>">` at the root of every return.
  - No other file draws `ClientMessages` or `MoreMessages`.
  - `app/layout.tsx` draws `RootMessages` around `{children}`, and only `app/design/layout.tsx` draws `AllMessages`.
  - No key's list is empty, and no page or layout is a browser file.
- **R8. The frames stay lean.** The root, `(app)` and `(admin)` carry only what their own layout, `loading`, `error` and `not-found` files draw, because their words go with every screen.
  - A page under one of them, with no area of its own, that needs more fails with "give `app/<folder>` a layout" and the line to write.
  - R8 has an allow-list the test holds (each entry with a reason, its file must exist). Its one entry is `app/(admin)/admin/page.tsx`: it draws `SignOutForm` (`businesses-view.tsx:142`), which reads `app.orders.outbox` and `app.orders.place` (about 2.7 KB a copy), and `(admin)/admin` is the frame's only child, so a layout there would carry the same bytes on every console page. R8's failure suggests a layout only when the page's folder is not the frame's only child; otherwise it points to the allow-list.
- **R9. Every path in the map exists in he.json and en.json,** as the same kind (a namespace or a word) in both.
- **R10. `app/global-error.tsx` and what it imports ask for no word.** It draws outside every provider.
- **R11. No route carries more than 128 KB a copy.** The largest today is the console's lists, at 90.1 KB.
- **R12. The walker's own cases** (`tooling/fixtures/client-messages/`, a small app). Each is one case:
  - an alias import;
  - a type-only import, not followed;
  - `export … from`;
  - a literal `import()`;
  - a `"use server"` file, not followed;
  - a server file's translator, not counted;
  - a client file imported by a server file, counted;
  - `loading` and `not-found` placed at their layout;
  - a component used in two areas, counted in both;
  - a renamed `useTranslations` import;
  - `useLeaves`;
  - a computed namespace, refused.
- **R13. The hiring file agrees.** The map's `(app)/me/file` list equals `FILE_NAMESPACES`.
- **R14** (commit 1). This lives in `tooling/turnstile-stand-in.test.ts:360-378`, the rule that already finds every context a spec opens a page in.
  - Each such context must also call `hearWords(<name>, testInfo)`.
  - `e2e/test.ts` must contain the fixture's line.

**Updated tests** (commit 3)
- `tooling/old-browser.test.ts:146-150` and `tooling/browser-errors.test.ts:142` read the root tag's text, which becomes `<RootMessages>{children}</RootMessages>`.
- The premise in `tooling/wording-guard.test.ts:9-10` says client parts "get the business's sentences from WordingProvider". It now adds: and from every `MoreMessages` below it.

### 4.2 Unit

**`packages/domain/messages.test.ts`** (commit 3)
- `pickMessages` keeps each part by reference (`toBe`), takes one word without its namespace's other words, and throws on a path not in the tree.
- `mergeMessages` is deep, changes neither side, lets `own` win, and returns `parent` itself for an empty `own`.
- `outermost` and `notCarried` behave as documented.

**`app/client-messages.test.ts`, the fold** (commit 3)
- **Setup.** For every real route folder (the 81 pages and every `loading`, `error` and `not-found`), draw the providers its chain draws, in order, around a part that prints `useMessages()`. The order is `NextIntlClientProvider` with the root's part, then each `MoreMessages`; on `(app)` routes, `WordingProvider` comes after the `(app)` frame.
- **Check.** Use a wording `W` that replaces every sentence a business may replace (those under `app` and `modules`).
  - On `(app)` routes, the printed tree must equal `pickMessages(mergeWording(he, W), the chain's paths)`.
  - On other routes, it must equal `pickMessages(he, …)`.
- **Proves:** the business's sentences reach every area's words, and no area loses a word of its frame.
- **On main:** fails, since there is no map.

**`app/more-messages.test.ts`** (commit 3)
- Under `WordingProvider`, a `MoreMessages` carrying `app.shifts` (which the frame lacks) draws the business's sentence for `app.shifts.week.this`, and for a word of the frame.
- The element type is the same with and without words and sentences.
- A word not carried calls `onError` with `MISSING_MESSAGE` and draws its key path, as next-intl does today, so the tests pin what a person would see.
- In a browser stand-in, `heard` posts one report.

**`app/(app)/wording-provider.test.ts`.** Its case gains the context: a `MoreMessages` below it reads `overrides`.

**`app/leaves.test.ts`** (commit 2)
- `useLeaves` over the whole tree reads the same words as `useTranslations`.
- Type cases, checked by tsc in `pnpm check` (`// @ts-expect-error`): a word not in the list fails, and the narrowed translator can't be passed as `AppT`.

**`shift-text.test.ts`** (commit 2): `ShiftWords` in place of `AppT`, with the same assertions.

**Browser parts drawn with their route's words** (commit 4)
- 33 unit tests draw with a `NextIntlClientProvider`.
- Those under `app/` that draw browser parts take `messagesForRoute("<their folder>", he)` instead of all of he.json.
- Every one records `onError` and expects nothing in it. The 10 that don't record it yet get it:
  - `clock-panel`, `confirm-card`, `invite-wording`, `past-file-view`, `release-note`, `enter/page`, `sign-in/page`, `wording-provider`;
  - `@ui`'s `app-shell` and `checklist-item`.
- Some keep he.json, because the server has the whole tree:
  - tests that draw a server part reading next-intl itself (the `(auth)` and `(public)` pages, `past-file-view`);
  - `packages/ui`'s tests.
- These check the map a second way, in the states each test draws.
- Each fails when run once against commit 3 with its namespace taken out of the map (recorded in commit 4's message).

### 4.3 E2E

**The net** (commit 1, section 3.7)
- Every test, at every width, on the real stack and on the twins, fails on a missing word in the browser. The browser always reports one, because hydration draws every part again with the same words.
- It passes on main, since no word is missing today.
- Against commit 3's build with `app.team` taken out of the map, `team.spec.ts` fails with `MISSING_MESSAGE` (run once; recorded in commit 3's message).

**`e2e/area-words.spec.ts`, "every area speaks its own words, across soft navigations"** (commit 3)
- Runs on the real stack, at the three widths, as the demo owner and as the demo worker.
- **The route.** From `/home`, through the app's own links:
  - `/schedule` (with a shift's sheet open), and `/schedule/build` as the owner;
  - `/clock`, `/team` and one person, `/chat` and one conversation, `/chat/documents`, `/lists`, `/me`, `/notifications`;
  - `/manage` and one of its screens;
  - then back through the browser's back button.
- **On each screen:**
  - the content is shown;
  - no text in `<body>` looks like a key path (`/\b(app|admin|modules|ui|auth|station|errors|days|banks)\.[A-Za-z]+(\.[A-Za-z]+)+/`);
  - the net hears nothing.
- **On main:** it passes, as a guard should. With a namespace taken out of the map it fails (run once).
- The presses that read the screen again belong to the suite's own specs, which all run under the net.

**Unchanged and still green**, in CI at three widths:
- `e2e/wording.spec.ts` (`:34`; `:61`; `:83`, where the week board and the team's badges are drawn in the browser in a business's words; `:131`);
- `team-a11y.spec.ts` and `orders-a11y.spec.ts`;
- the hiring file's English;
- the flight counts (`design.spec.ts:7905-7960`, `team.spec.ts`, `console-people.spec.ts`), which read the twins and real rows, not the words.

### 4.4 Checks before every push

- `pnpm check`, unpiped.
- `pnpm build`, with its route table compared to main's: no route moves between static, partial and dynamic.
- The whole e2e on the real stack (`pnpm exec supabase start`, then `pnpm e2e`), in the background, since every screen changes. Run `pnpm measure:clean` first if the 300 business is on that database.
- Commit 3 only, before it is pushed: section 6's local count.

## 5. What a person sees

Nothing changes:
- the same words in the same places;
- the same focus moves and announcements;
- at every width, in Hebrew and in the hiring file's English.

A screen loads a little sooner on a slow phone, with about 0.9 MB less to read, but nobody is asked to notice.

**How it is proven**
1. The guards (4.1) and the fold test: every part reads the same words.
2. **The page's text and `<main>`, byte for byte.**
   - On the real stack, at 390, 820 and 1440, after `networkidle`, on both builds (commit 1's and commit 4's).
   - Signed in as the demo owner, the demo worker, a manager and the platform admin.
   - On the screens listed below: compare `document.body.innerText` and `<main>`'s HTML (the session's `main-html.cjs`, with ids normalised).
   - Expected: identical.
3. The e2e net and the whole suite.

**By hand, in Hebrew, at 390, 820 and 1440** (commit 3's build, the local stack). Look for a key path, a word in English, an empty button or a wrong sentence.
- **The app, as the demo owner:**
  - `/home`;
  - `/schedule` with a shift's sheet; `/schedule/build` with a shift's sheet and the publish press; `/schedule/availability/team`; `/schedule/swaps`;
  - `/clock`, `/clock/team`, a person's hours, and `/clock/pay` with its details;
  - `/team`, a person, their file, `/team/import`, `/team/invite`;
  - `/chat`, a conversation and its info; `/chat/documents`, and sending a document;
  - `/lists`, a list, `/lists/send`, `/lists/templates`;
  - `/me` and `/me/file`;
  - `/notifications` and its settings;
  - `/manage`, each of its screens, and a module's settings;
  - `/orders` in the demo restaurant (waiter mode).
- **As a worker:** `/home`, `/schedule` (offer a shift), `/clock`, `/me`.
- **With a business's own sentence** (set on the console's wording screen; use `e2e/wording.spec.ts`'s sentence): it appears on the week board, drawn in the browser, and on a screen of another area (the team's badges).
- **Between areas:** `/home` → `/schedule` → `/clock` → `/team` and back, through the tab bar. No key path may show while a screen loads.
- **The console:** `/admin`, `/admin/new`, and a business's page with its tabs (people, roles, access, lists, menu, settings, wording).
- **Signed out:** `/enter`, `/sign-in`, a `/join/<token>`, `/accessibility`, `/station`.
- **Errors and the account:** a page that doesn't exist (`not-found`), and `/me/past/<business>`.

## 6. The measuring

### Before and after

**Before: the run on commit 1, with the label `measure`.** It already uses the new detector, so it is the baseline for every gate. Against main's last run (#328's), commit 1 changes only what the measuring reads, and its message says so:
- `messages.decoded` doubles to about 920.7 KB, because both copies are counted; `spans` is 2 on every screen;
- `messagesBrotli` stays at about 98.1 KB;
- `dataBrotli` drops about 98 KB on every screen with two copies: the second copy had been counted as data. `dataBeyondMe` hardly moves, because `/me` loses the same copy;
- the document, markup, elements, JavaScript and database numbers don't move.

If a screen shows one span instead of two, its "opened" drop below is one copy's, about half; note it in the run's notes.

**Commit 3, before it is pushed: a local count.**
1. Build on the local stack with `pnpm measure:seed`.
2. Save the documents of `/team`, `/clock/pay` and the console's business page.
3. The detector lists each span's top keys: count how many times each area's own words appear.
   - Every boundary's words (the root, the frames and every area, the three async layouts wrapped whole too) should appear twice, once in the main flight and once in `p`: each segment's layout is its own node, drawn apart from its parent's `<Suspense>`, and `ClientMessages` awaits only `getMessages()`.
   - A boundary whose words come once points to a layout that reads request or uncached data before its `ClientMessages`. Fix that layout; don't move the gate.
4. Recompute the table below from the committed `i18n/client-messages.json`: for each measured route, the words a copy are the sum over its chain of each boundary's own object (`messagesAt(he, boundary)`), as Next writes it inline, since the browser gets one object per boundary and a deeper boundary may repeat an ancestor's word. Gate at that figure, twice, and put the table in commit 3's message.

**After: the run on commit 4,** on the same day as the before run if possible. Remove the label and add it again.

### The gates, per measured screen, at 300 (the same at 30)

| Screens (`measure/screens.ts`) | Boundary | Words a copy after (KB) | Opened, down (KB): the gate is the first figure (the second can't be reached while the areas are layouts) | `messagesBrotli` after (KB) | Sent (gzip), down at least (KB) | A press answer, down (KB) |
|---|---|--:|--:|--:|--:|--:|
| `pay.this`, `pay.last`, `pay.owner` | `(app)/clock/pay` | 86.8 | 805 – 896 | 18.9 | 155 | 372 |
| `build` | `(app)/schedule/build` | 50.5 | 891 – 939 | 10.8 | 175 | 410 |
| `home.*` (5 viewers) | `(app)/home` | 37.4 | 918 – 952 | 9.0 | 175 | 423 |
| `chat.list`, `chat.team.worker`, `chat.team.scheduler`, `chat.info` | `(app)/chat/(talk)` | 33.0 | 926 – 957 | 7.8 | 180 | 427 |
| `team`, `team.rest` | `(app)/team` | 47.7 | 898 – 942 | 10.9 | 170 | 413 |
| `team.person` | `(app)/team/[person]` | 58.3 | 875 – 931 | 13.3 | 165 | 402 |
| `console.business` | console `[slug]` | 12.8 | 972 – 982 | 3.5 | 190 | 447 |
| `documents.send`, `documents.procedure`, `documents.office` | `(app)/chat/documents` | 18.7 | 958 – 973 | 4.8 | 185 | 442 |
| `clock`, `clock.team`, `clock.team.rest`, `clock.person` | `(app)/clock` | 39.2 | 914 – 950 | 9.3 | 175 | 421 |
| `schedule`, `availability`, `swaps` | `(app)/schedule` | 27.2 | 941 – 964 | 6.6 | 180 | 433 |
| `notifications` | `(app)/notifications` | 9.3 | 980 – 983 | 2.5 | 190 | 451 |
| `departments` | `manage/departments` | 49.0 | 894 – 940 | 11.6 | 170 | 411 |
| `activity` | `manage/activity` | 6.6 | 985 – 986 | 1.9 | 190 | 454 |
| `roles` | `manage/roles` | 69.3 | 849 – 918 | 16.8 | 160 | 391 |
| `access` | `manage/access` | 50.0 | 893 – 940 | 11.5 | 170 | 410 |
| `me`, `me.*` (the four baselines) | `(app)/me` | 18.1 | 961 – 974 | 4.9 | 185 | 442 |
| `lists.send`, `lists.one` | `(app)/lists` | 40.3 | 912 – 949 | 9.0 | 175 | 420 |
| `console.home` | `(admin)` | 3.9 | 991 | 1.1 | 195 | 456 |

**How each column is made** (`f8-work/plan/once.cjs`, `plan/sizes.cjs`, `plan/two.cjs`)
- **Words a copy after:** the chain's words as one tree, as JSON.
- **Opened, down:** 2 × 511,665 B, less the root's and the frame's words twice, less the area's words twice or once, each as Next writes it inline.
- **`messagesBrotli` after:** brotli at quality 5 of the chain's words. A second copy adds almost nothing.
- **Sent, down at least:** the gzip of two copies of he.json less two copies of the chain's words (178 to 215 KB), less about 20 KB for the gzip's noise.
- **A press answer, down:** 471,382 B less the chain, once, since a press answer has no `p`. For example, one approval's answer on `/clock/team`, which the writes measure, goes from 954 KB to about 533 KB.

**The gates**
- **`documentDecoded`:** down within the row's range, ±16 KB, at the end commit 3's count picked.
- **`flightDecoded`:** down by the same amount less the escaping (about 92% of it).
- **`messagesBrotli`:** the row's figure, ±1 KB.
- **`documentSent`:** down by at least the row's figure.
- **The writes' press answers that read the screen again:** down by the row's figure, ±16 KB.

**What must not move** (against the before run)
- `dataBrotli` and `dataBeyondMe`: within ±1 KB.
- `markupDecoded`: within ±1 KB.
- `domNodes`: any change equals the change in flight scripts (the detector's count) and stays within ±20. The hidden elements are identical.
- `jsSent`: within −10 and +2 KB. The providers and `useLeaves` add under 1 KB, and the frame may stop loading `orders-parts.tsx` (16 KB of source) once `usePlaceWords` has its own file.
- The database's numbers: requests, rows, auth calls, the slowest.
- Findings: none. A missing word is a console error, which every load records as a finding (`measure/collect.ts:1402-1416`).

**Read, not gated**
- **`navigationRsc` on `toSchedule`** (`measure/screens.ts:179`, from `/home`, as four viewers): up by the schedule's own words if they come with the navigation: about 42.6 KB decoded, since a navigation's answer embeds its own `p` too, and 5.3 KB brotli. That stays under the 100 KB band (`measure/budgets.ts:450-455`). It stays at 0 if the words came with a prefetch.
- **`prefetchBytes`:** a link into a new area brings that area's words. The root's prefetch segment (`_index.segment.rsc`, 478,497 B in design A's reading of a build) drops to about 7 KB: the segment's other content stays (6,950 B of 478,332 B in the build of 7 December).
- **Times:** not compared, since the CPU check varies between runs. They may improve, with 0.9 MB less to parse.

**The bands.** The "תקין" band of `documentDecoded` ends at 1 MB (`measure/budgets.ts:437-443`). Every screen whose before is under about 1.8 to 1.9 MB lands under it.

### Noise

- Both runs on the same day. Compare sizes and counts, not times.
- Some screens' numbers depend on the hour the database was built: today, pay, the schedule and the activity log. For those, compare their `messages` and `markup`, not the whole document, whose data moves with the hour.
- If a gate is missed by more than its range, check first the detector's spans (does every boundary's words appear exactly twice?), then the walker's chain for that route (R1's failure lists it).

## 7. Docs to update (commit 5, after the after run)

- **`docs/measure.md`:**
  - Add a section "## F8: כל מסך שולח רק את המילים שלו (#PR)", in the shape of the last ones: what changed, how we know nothing else did, what the measuring sees (with both run ids), and what changes for whom (nothing).
  - Say plainly that commit 1 corrected the measuring: `dataBrotli` dropped about 98 KB on every screen because the second copy had been counted as data, and "the messages" now means both copies.
  - Correct the method where it describes the constant (`:184`, `:213`, `:216`): it is no longer all of he.json, and the copies are counted.
- **`measure/README.md:147`:** `messagesSpans` (commit 1, with the code).
- **`CLAUDE.md`:**
  - The copy rule (`:156-162`) gains: "A browser part's words reach it through its area's layout (`<ClientMessages at>`); after adding or changing a `useTranslations` in browser code, run `pnpm messages:map`. A few words of a namespace: `useLeaves`."
  - The layout section names `i18n/` (the map).
  - The command list gains `pnpm messages:map`.
- **`docs/HANDOFF.md`:**
  - The table of what's done gets F8's row.
  - "Left" item 2 (`:207-208`) is done, and item 1 no longer says "about 1.1 MB of that is the messages floor".
  - §11 (`:340`) gains: "a missing word draws its key path: run `pnpm messages:map`, and run it again after merging main".
- **`docs/ROADMAP.md` item 82** (`:254`): one sentence, as for the heavy pages.
- **`docs/agent/plans/scale-300-plan.md`:** `:782` marks F8 done, with the result; `:423`'s numbers are marked as old.
- **`app/(app)/me/file/file-messages.test.ts:9-13`** (in commit 3, with the code): a missing word draws its key path; it doesn't throw.
- **`docs/agent/LOG.md`.**
- **`docs/agent/pages/decisions.html`:** section 10's defaults.
- **`docs/agent/pages/measure-300.html`:** the rows that moved, and the line (`:88`) that says the messages are still left.

## 8. Risks

1. **A word missing on a screen.** It would show as its key path (`app.team.title`) and be logged; nothing throws. Covered by:
   - R1–R11: the map is made from the code, and tsc holds keys to namespaces;
   - the fold test, and the unit tests drawn with route words;
   - the e2e net on every test, and `area-words.spec.ts`;
   - the measuring's console finding on every measured screen;
   - if one ships anyway, the error log (default 4).
2. **A business's sentence lost under a nested provider.** Every `MoreMessages` applies the sentences to its own words. Covered by the fold test and `e2e/wording.spec.ts`.
3. **State lost when React draws something anew.** Every provider is drawn always, as the same element, with no key. The frame's provider wraps its `<Suspense>`, so `Shell`'s two branches share it. Segments remount on navigation as they do today.
4. **A part drawn outside its provider.** A JSX element made under an area but drawn by a frame-level store would read the frame's words.
   - No context carries elements today: the investigations checked every `createContext`, and the orders' toast is text.
   - A translator carries its words from where it was made, and portals keep context.
   - The e2e and the measuring would hear it.
5. **A route made dynamic by a layout.** `getMessages()` reads no request data, and the route table is compared (4.4).
6. **Press answers and refresh.** A press that reads the screen again renders from the root. Each `MoreMessages` gets new words, merges them, and its parts draw again, exactly as today's root provider does. The answers are just smaller.
7. **A navigation into an area carries its words,** twice, since its answer embeds its own `p`: up to about 154 KB decoded for the console's lists, about 5 to 17 KB brotli. That is inside the 100 KB brotli band; today it is 0.
8. **The walker's blind spots.** These cases are refused or harmless (R5, R6, R12):
   - a computed `import()`, or `next/dynamic` without a literal import: refused;
   - a namespace that isn't a literal: refused, with one exemption, `app/leaves.ts` (section 11);
   - a translator passed into a helper: harmless, since a helper reads inside its translator's namespace, which travels whole.
9. **The map going stale between PRs.** R1 fails in `pnpm check` and names the command. After merging main, run `pnpm messages:map` (HANDOFF §11).
10. **Development.** Dev documents carry one copy but the same words as production, so a missing word shows in dev the same way.
11. **The measuring changes its baseline.** That happens in commit 1 alone, and its message and `measure.md` say so.
12. **The station is not measured.** `(station)` carries 68.9 KB of words: its own and the orders'. It is checked by hand and by its e2e.
13. **Vitest's React is not the app's** (19.3.1 against Next's 19.3.0 canary). Context and providers are the same code in both, and the e2e and the measuring see Next's.
14. **Other PRs in flight.** The narrowings touch about 25 client files, and the map will conflict. The second PR to merge merges main, runs `pnpm messages:map`, then `pnpm check`.

## 9. Steps in order (commits)

1. **"Docs and measure: the plan for F8, both copies of the messages counted, and a missing word fails every e2e test"**
   - This file.
   - Section 3.6, with new cases in `collect.test.ts`, which fail on main's `documentOf`:
     - two copies found and both taken out of the data;
     - a subset whose first key isn't he.json's;
     - several providers summed;
     - `{"messages":{"id":1}}` still not counted.
   - `measure/README.md:147`; section 3.7; R14.
   - Push it alone, open the PR as a draft, and add the label `measure`: this is the before run. Check the before expectations (section 6) and keep the run id.
2. **"Schedule, team, me, chat and console: each browser translator names only what it reads"**
   - Section 3.2, `app/leaves.test.ts` and `shift-text.test.ts`.
   - No size moves. Run `pnpm check`, `pnpm build` and the e2e.
3. **"App: each area's layout gives the browser only its own words (F8)"**
   - Sections 3.1, 3.3, 3.4 and 3.5; R1–R13; the domain, fold and provider tests; `e2e/area-words.spec.ts`.
   - The updated tooling tests, `package.json` (`messages:map`), `biome.json` (the map ignored), and `file-messages.test.ts`'s comment.
   - Before pushing:
     - compare the route table;
     - do the local count (section 6);
     - run the one-time proofs and put them in the message: R1 and the net failing with `app.team` taken out of the map, and the text and `<main>` comparison (section 5).
4. **"Tests: the browser's parts drawn with their own route's words"**
   - The last part of 4.2.
   - Then remove the label and add it again: this is the after run. Check the gates.
5. **"Docs: F8 measured"**
   - Section 7, after the after run.
   - Don't add the label again.

The PR description gets the before and after table, both run ids, the proofs and section 10.

## 10. Defaults for Orel (decisions page, in plain words)

1. **Each part of the app sends its own words, not each page.**
   - The words go to the phone with each area (the schedule, the clock, the team…), through about 32 small files.
   - The alternative: a file for each page, about 60 more files, saving at most 6 KB more on a screen.
2. **The design gallery keeps all the words, as today.**
   - The alternative: give the gallery its own lists too. It would then also catch a missing word, but every mock screen would have to be followed.
3. **Words go by section, plus a few single words named one by one.**
   - A whole section (all of "the team") is sent when a screen uses any of it.
   - The alternative: list every single word each screen uses. That saves 1 to 16 KB more a screen, but means a list of about 8,000 lines, and words chosen while the app runs (such as a module's name) could slip through.
4. **A missing word goes to the error log.**
   - If a screen ever lacks a word, it shows a code like "app.team.title" in its place, as it would today; now the log hears of it, at most five times a page.
   - The alternative: only the browser's console, where nobody looks.
5. **Each page keeps carrying its words twice.**
   - Once for the page itself, and once for the quick move to the next screen that Next prepares.
   - The alternative: turn that second copy off. It would halve what's left, but it changes how quickly presses move between screens, so it is a decision of its own.
6. **One PR in five steps.**
   - The alternative: the changes in the screens' code first, as a PR of their own, which changes no size.
7. **The settings screens later.**
   - The manage screens and the console's settings still send all of their section (43 KB) and the modules' words (20 KB), and the roles screen sends the modules' names.
   - A follow-up could save 20 to 40 KB a screen there. Nothing else waits on it.

## 11. The check of 8 December 2026

An adversarial check read the plan through three lenses (runtime, guards, measuring), and each finding was then checked again by someone trying to refute it. Six held, and three were refuted: `mergeMessages` already has to be deep, the e2e spec's key pattern is backed by the net, and `useLeaves`'s cast is fine. What changed:

1. **Every provider's words come twice, the areas' too** (runtime and measuring, medium). Each segment's layout is its own node in the flight (`create-component-tree.js:361`, `:406-439`, `:749-780`), and `p` is a full-tree runtime prerender (`app-render.js:607-632`). So an area layout's `ClientMessages` resolves in `p` as well. Navigations embed their own `p` too (`app-render.js:1756-1758`, `cachedNavigations` on by default). Sections 1, 3.0, 6 (step 3, the table's column, Noise, "Read, not gated") and risk 7 now say so. The gates are the first figure of each range.
2. **The detector joins `p` back first** (measuring, low; done in commit 1). `p` comes as `26:o<length>,<bytes>` rows cut every 4,096 bytes, even inside a key. Read raw, a cut key hid a copy and counted it as data. `flightRows` joins each embedded stream before the spans are read (3.6), and `collect.test.ts` cuts a stream inside a word and inside a key with page rows between the pieces. On the saved twin document it finds one stream of 20 pieces, two spans of 471,351 B, and words + data = flight.
3. **The gates come from the committed map** (measuring, low). The table in section 6 is the session's walker's one-tree estimate. Commit 3 recomputes it from `i18n/client-messages.json`, one object per boundary summed along the chain (section 6, step 4).
4. **R8 and the console's home** (guards, medium). The home draws `SignOutForm`, which reads two `app.orders` namespaces, so R8 gets an allow-list with that one entry (4.1).
5. **`app/leaves.ts` is the walker's one exemption** (guards, medium). The walker and R2 recognise `useLeaves` by import, resolved to `app/leaves.ts`. They credit each call site's literal `"ns.word"` paths to the caller's boundary and skip the `useTranslations` inside `leaves.ts`. R2 pins that file: one next-intl import, one `useTranslations`, whose argument is `useLeaves`'s first parameter. R3 reads the namespace from each call site. R12's fixture app gets its own `leaves.ts`, plus a second wrapper (`app/words.ts`, `useWords(ns)`) that the walker and R2 must refuse.
6. **R4 and R5 on files outside F8** (guards, low). R4 skips `*.test.ts(x)`, as `tooling/hebrew-literals.ts:86` does, and allows `app/(admin)/admin/businesses/[slug]/wording/formats.ts` (server-only, one probe sentence). R5 exempts `i18n/request.ts`'s computed locale import (next-intl's plugin loads it), and the walker skips side-effect `.css` imports, with an R12 case for them.
7. **`messagesForRoute` for the tests at `app/`'s top level** (guards, low). A test takes the folder of a route that draws its part, not its own folder: `app/invite-share.test.ts` takes `"(app)/team"` (he and en), and `app/release-note.test.ts` takes `"(app)"`. Its render reads no word, so it is left out of the "fails with its namespace taken out" proof.

Two changes in commit 2 came from building it:
- **`useLeaves` returns a bare call** (`Leaves<N, L>`: no `rich`, `markup`, `raw` or `has`). Typed as next-intl's translator over the picked words, it could still be passed where a whole namespace's translator is taken, because TypeScript compares the two generic calls loosely. As a bare call it can't. Nothing is lost: with words from a JSON file, next-intl doesn't check a sentence's values anyway (`leaves.test.ts` holds the cases).
- **The swap screens' `t` is the shift words** (`useShiftWords()`, `t.swaps("…")`). The helpers take it as it is, so the approvals board and the ended requests needed no second translator.
- **`useShiftWords` has a file of its own,** `shifts/shift-words.ts`, a browser file: the server views read `shift-text.tsx` too, and `tooling/wording-guard.test.ts` refuses a server file that asks next-intl for words. `shift-text.tsx` takes `useTranslations` as a type only. `orders/place-words.ts` is a browser file for the same reason.

## 12. Results (8 December 2026)

Built in PR #335 as planned, with one change to the order: the area-words e2e and the walker's own hardening were fixed after the first review (commit "step 4b").

**The measuring.** Before: run 47955197137 on 35b01ebd (step 1). After: run 47960892656 on 37f418ea (step 4 with main's #334 merged in). Both on 8 December.

- **Every gate held on every screen at 300**, and at 30 too, but for the screens that move between any two runs (elements and rows, below):
  - `messagesBrotli` matches commit 3's table within 1 KB (pay 19, team 11, the console's home 1 KB).
  - Spans are 2 × the chain's boundaries: 4 on the console's home, 6 on most screens, 8 where an area sits inside an area (pay, the builder, a person on the team).
  - The words opened are two copies of the chain's tree: 921 KB → 8 KB (the console's home) to 174 KB (pay). The page itself opens about 0.79 to 0.97 MB less (805 to 991 KB), as the "Opened, down" column says: the words are 0.73 to 0.89 MB decoded, and the page holds them escaped.
  - `documentSent` is down 177 to 216 KB.
  - `dataBrotli` and `dataBeyondMe` stayed within ±1 KB. Elements moved by 0 or −1 at 300. At 30 the team chat's details moved −26 at 1440 (past the ±20 gate), who sees pay −4, the clock at a worker and the list sent to all workers −2: each moves between any two runs. `jsSent` is down 7 to 9 KB on most screens: the frame no longer loads the waiter mode's words file.
  - The database's requests, rows and statements are unchanged at 300 (±1); at 30 notifications at a manager read 2 fewer rows. No screen logged a console error.
- **The heavy pages at 300:** team 1.4 MB → 502 KB, the console's business page 1.6 MB → 644 KB, clock team 1.6 MB → 678 KB, availability 1.4 MB → 513 KB. These are the figures section 1 expected.
- **Read, not gated:**
  - The link prefetches after load now bring the linked areas' words, 0.17 to 0.49 MB more decoded. The most is on the owner's home, 195 KB → 696 KB, which links to the most areas. The document and its prefetches together still drop on every measured screen, by about 0.4 MB on the owner's home and about 0.7 MB elsewhere.
  - A press that moves to another area brings that area's words, 4 to 14 KB brotli.
- **Times are not compared.** At 300 the after run's database was slower on every screen, with the same statements: median 1.52×, never under 1.05×. At 30 the CPU check was the same (231 ms on the phone), yet layout and style time rose 1.19× and 1.12×, though the elements and CSS are the same. JavaScript time rose 1.18×, in line with them. Even so, on the slowed phone screens were ready about 12% sooner (median): at 30 every one, and at 300 all but the accountant's today and pay, which wait on the database. JavaScript memory after ready fell about 20%.
- **Not checked by this run:** the writes' press answers. The clock job's page prints their times, not their sizes.

**The proofs:**
- The fold: run once with the business's sentences dropped from `MoreMessages`, 56 app routes fail.
- The unit tests: run once with each test's area emptied in the map, 21 of 23 fail.
- The e2e net: run 47959816646 on `chat/f8-net-proof` took `app.team` out of the map. It failed at every width: 113 tests in all (38, 37 and 38), with 431 missing words.
- The CI of the final head is in the PR.

**After the first review:**
- `e2e/area-words.spec.ts` read `/team`'s loading skeleton (CI 47960830205, one test at each width). It now waits for each screen and fails on a not-found screen.
- The walker refuses re-exported next-intl, use-intl and `useLeaves`, a whole import of `app/leaves.ts`, and `useLeaves` used other than called. Inside `leaves.ts`, `useTranslations` may only be called.
- A local JavaScript file the app imports is now unresolved.
- R6 bans route files in JavaScript, and R2 fails on any refusal no rule reads.
- Nothing in the code hit any of these.

**Follow-ups:**
- The settings screens' words, default 7: 20 to 40 KB a screen.
- The prefetch's growth: first read what each prefetched segment carries (an area's words once, or twice as in a document), then decide whether a screen with many links (the owner's home) should prefetch fewer areas.
