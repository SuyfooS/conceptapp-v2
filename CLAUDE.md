# ConceptApp v2 — working agreement

Read this before changing anything. Next.js version notes are in @AGENTS.md.
Nightly runs and live sessions also follow @docs/AGENT.md. New to the project, or on
another machine or account: start with `docs/HANDOFF.md` (where everything stands, how a
change ships, the agent's tooling in `tooling/agent/`).

## What this is

The operations app for small Israeli businesses of every kind: staff scheduling,
time clock, lists and more. Set up for each business by the ConceptApp team from a
global template, with as little work per business as possible; run daily by managers
and staff on their phones. Hebrew first, RTL.

Plan and decisions: App Design Document and Business Model (links in the
ConceptApp project, `claude/v2-rebuild-plan.md`).

## Principles

1. Every kind of business, through global templates, with minimal work per business
   (Orel, 7 November 2026). Don't write anything new that assumes a restaurant:
   restaurants and cafés are only the first templates. The pilot's scope, by Orel's
   decision of 6 November 2026: scheduling, time clock, lists, a management page, and
   roles with different permissions. Reservations and storefront wait until after it.
   Notifications are back in (Orel, 8 and 9 November 2026, issue #1): in the app, then
   on the phone through Web Push, then each person's choices and reminders, before
   lists and chat. Waiter mode is in too (Orel, 20 November 2026, #191): every phase,
   on in the hosted demo restaurant since he approved the screens (21 November 2026),
   off everywhere else until a business switches it on. Nothing from the
   deferred list gets built before its trigger.
2. Types everywhere. TypeScript strict, Zod at every boundary, generated DB types.
3. Postgres with row-level security. Tenant isolation lives in the database
   and is covered by tests.
4. One design system, in code. Tokens in `app/globals.css`, components in
   `packages/ui`. No page-level CSS, no raw hex in components.
5. Small phases, each with a demo.
6. One system, and everything dynamic (Orel, 7 November 2026). What differs between
   businesses is data, easy to change without touching code: a business is a template
   plus settings, edited from a screen. When settings can't do it, a little new code for
   one business is fine, as a module in the same system that's switched on for it. Never
   a branch, a copy or a rebuild. A new setting is one field in the module's manifest, with
   `.meta()` for who edits it, and its words under `modules.<key>.settings` in the
   messages: `/manage` and the console then draw it (`@domain/settings-form`). A field
   only the team should touch takes `level: "team"`, and one only an owner and the team
   should touch (the punch code) takes `level: "owner"`.

## Layout

```
app/                Next.js routes. Route groups: (admin) the console, (app) the app in
                    its frame, (account) a signed-in person's own screens that need no
                    business (/me/past/<business>), outside the frame, (auth) sign-in,
                    /enter and /join, (station) the clock station, signed out and outside
                    the frame; (register) the register, a full screen of its own outside
                    the frame; (public) pages for anyone, signed in or out, outside the
                    frame (/accessibility)
modules/<key>/      one folder per module, each exporting a typed manifest
packages/ui/        components + /design gallery          import "@ui/…"
packages/db/        schema, migrations, queries, RLS tests import "@db/…"
packages/domain/    pure logic with unit tests            import "@domain/…"
messages/           he.json + en.json: every user-facing string (next-intl)
i18n/               locale config, the next-intl request config, and the map of the words
                    each screen sends the browser (client-messages.json)
supabase/           CLI config, edge functions, seed data
tooling/            repo checks (layer boundaries, Hebrew literals, message parity) with their tests
measure/            measuring at a few hundred people: the test business, made on the local
                    stack only (`pnpm measure:seed`, `pnpm measure:clean`), and the measuring
                    run with its own Playwright config (`pnpm measure`, docs/measure.md)
```

Layer rules, enforced by Biome `noRestrictedImports` (per-folder overrides in
`biome.json`) and `tooling/boundaries.test.ts`, both part of `pnpm check`:
`packages/domain` imports no other layer and no framework; `packages/ui` and
`packages/db` import only `@domain`; `modules/<key>` reaches another module
only through `@modules/<other>/manifest` and its own files by relative path.
Only `app/` imports app code (`@/…`). `measure/` imports only `@domain` and
`@modules/<key>/manifest` (the app's words it reads from messages/*.json as
data), and nothing imports `measure/`.

## UI rules

- `<html lang="he" dir="rtl">`. Use logical utilities only: `ps-`/`pe-`,
  `ms-`/`me-`, `start-`/`end-`, `text-start`. Never `pl-`, `mr-`, `left-`.
- `rtl:`/`ltr:` are written on CSS `:dir()` (see globals.css), but the build turns
  `:dir()` into `:lang()` while Next's browser targets include Chrome 111 (the old-browser
  notice's floor rests on that; `tooling/old-browser.test.ts`). So in the served CSS they
  follow `lang`: a nested `dir` block that should flip them also sets its `lang`. Use
  `rtl:-scale-x-100` to mirror arrows and chevrons.
- Time, phone and number inputs get `dir="ltr"` plus `ltrInputClass` (from
  `@ui/text-field`), so digits read LTR but the field still aligns with the
  page. (`text-align: match-parent` would be neater but Chromium lacks it.)
- Colour only through tokens: `bg-bg` (page), `bg-surface` (cards), `bg-elevated`
  (cards in a sheet), `bg-surface-2` (fills), `bg-surface-3` (pressed), `border-line`
  (separators), `border-edge` (edges of controls), `text-ink`, `text-ink-2`,
  `text-ink-3` (placeholders only), `bg-accent`, `text-accent-ink`, `bg-accent-soft`,
  `text-success|warning|danger` with `bg-success-soft` and so on, `text-danger-ink`.
  Every token has light and dark values and follows the device, with no switch in the
  app. `bg-brand` is ConceptApp's own colour, ink blue: admin console and marketing only.
- Type scale: `text-sm` 13 · `text-base` 15 · `text-md` 17 (body) · `text-lg` 20 ·
  `text-xl` 24 · `text-2xl` 34 (large titles). Miriam Libre on every device
  (Orel, 27 December 2026). Weights 400/500/600/700. Real content wraps; no `truncate`.
- Cards have no borders: `flat` (soft shadow, the default), `float` (lifted over what
  is under it), `accent` (`bg-accent-soft`) and `hero` (the business's colour, with
  depth), each of the last two at most once per screen. Radius `rounded-control` (14px,
  inputs) / `rounded-card` (24px) / `rounded-sheet` (36px); buttons are pills.
- The app wears Liquid Glass (Orel, 27 December 2026). AppShell draws soft folds in the
  business's colour behind every screen (`LiquidFlow`: part of the page, so it scrolls
  with it and never follows the window's height), and its cards become panes over them by
  themselves (`liquid-app`): write `bg-surface shadow-card` as ever. A page outside
  AppShell takes `liquidGround` with a `LiquidFlow` first. Real glass, which
  blurs what is behind it (`liquid`, or `glass` for sheets and the floating title), is
  only for what floats and the few controls on the page itself: the tab bar, the sidebar,
  the menu button and the bell, and a screen's one waiting group
  (`<ListGroup glass>`). Never on rows or on many things at once. All of it turns opaque
  when the device asks for less transparency or more contrast.
- `--fold` is the accent's hue made lively: folds, fills and soft tints mix it in where
  they are used, so any accent works (`tooling/tokens.test.ts` holds the contrast).
- Styles a row draws once per person (ListRow, PersonRow and their RowChevron, Avatar,
  Badge, DataTable) are classes in `app/globals.css`'s components layer, each an
  `@apply` of utilities, so a caller's `className` beats them in every state. A new
  per-row style goes there, with its line in `packages/ui/row-classes.test.ts`
  (`packages/ui/README.md`, "Classes drawn once per row").
- Components live in `packages/ui` and appear on `/design` (Hebrew and
  English, any accent). Add a new component to the gallery in the same change.
  Built so far: Button, IconButton (also as a link, with a count), TextField, PhoneField, DateField, CodeSlots, FieldGroup, FieldRow, Stepper, Switch,
  ChoiceList, ChoiceMenu (options with a mark and hint), Segmented, Card, ListRow (with submit and current) and ListGroup, DataTable, PersonList, ShowRest with useShowRest (a long list's first rows and one press for the rest: busy while it draws with the focus kept, then the focus on the first row drawn), Badge, StepList and StepRow (a step done, open or missing: the console's
  checklist and the owner's first steps), Avatar
  and AvatarStack (with photos), AvatarPhotoPicker, VisibilityNote, ProfileCover (eight presets) and CoverChoices, Tile, CoverageBar, ProgressRing, PunchCircle and ScanCircle, ChecklistItem, DayToggles, Sheet, NavDrawer with NavDrawerButton (the side menu: the profile, then every screen the role opens), ShareSheet (a message as it will go out: WhatsApp, the device's share, copy), FloatingAction, FloatingDock,
  StatusToast (with an undo that waits for a screen reader), ConfirmDialog with useConfirm (the second press for what is critical), UndoRow (a line with its "ביטול", which
  gives the focus back), Announcer (`announce()`: one polite and one assertive region for the
  page) with the focus helpers (`@ui/focus-after`), EmptyState, LiquidFlow, Spinner, PageSkeleton, AppShellSkeleton, WeekStrip, AppShell, PageBody/PageHeader/
  PageSection, AccentPicker and AccentPreview, Logo and LogoMark, QrCode and CodeDisplay,
  BusinessList, BusinessSwitchRow, BusinessMenu and BusinessMark (business-switcher),
  and the chat's MessageBubble (an announcement, removed, its actions, a picture and a
  file no longer kept: MessageImageView, a PDF), DayDivider, Composer (with a switch, the attach
  button and the chosen picture or PDF), AttachSheet (what the attach button opens: a picture,
  a PDF, or a screen of its own: the document for the business), AttachmentChip (a file's name and size as a download, with its progress and
  stop) and AttachmentList (files in one card, a row each), PhotoSheet (a picture opened
  whole), ChatRow and
  ChatGroupMark, ChatHeader (with what stays under it), AnnouncementCard, NewBelow and
  ImmersiveScreen (hides the phone's tab bar; mock screens at `/design/chat`), and the
  documents' FileField (a form's file: the camera, the photos or a PDF, shown once picked, with
  its progress and stop; mock screens at `/design/chat/documents`), and waiter mode's PlaceTile
  (a table's one state), TicketCard and OrderLine (a sent line with its choices, note and
  allergy), TillList (what to ring up, no total), MenuItemRow/MenuItemList (one tap adds;
  mock screens at `/design/order-taking`), the register sample's LiquidGlass (`@ui/liquid`: glass that bends what is
  behind its edge, for the few things that float over the folds; the `liquid` utility where a
  browser can't, plain when the device asks for less transparency), RegisterDock, BillList and BillTotal (a bill's
  lines, read or changed, and its sum), its header, tiles, cards, keys, coins and drawings (`@ui/register`,
  `@ui/register-pictures`) and MonthGrid (mock screens at `/design/register`, for a tablet
  and a computer only) and the menu editor's MenuEditRow (its name opens
  it, "נגמר" switched or said, a warning when it reaches no department), and the order's
  DraftLineRow (a line not sent yet: how many, its note and allergy, held, a mark when it
  can't go) and SendOrderButton (what goes, counted, and where it goes), and the hiring
  file's Steps (a step of a flow, in words and segments), IdField, BankField (paste and
  split, the check in words, "המספר נכון, לשמור"), SearchField with CityField and
  CountryField, and MaskedValue (shown for a minute); StepRow takes `current` (mock screens
  at `/design/shell/me/file`), and CaptchaBox with useCaptcha (Cloudflare Turnstile before
  every SMS code: drawn only when it asks for a tick, its fallback words; stand-ins at
  `/design`), and OldBrowserNotice (shown by CSS alone on a browser older than the app
  needs, on every page; shown on `/design` through its prop), and the analytics charts
  (`@ui/charts`, colours `--chart-1` to `--chart-4` and the grey `--chart-rest` only):
  ColumnChart (stacked, a name for a screen reader), ChartLegend, Sparkline, RankBars, Donut
  (status, each part with its icon and word beside it), HeatGrid (one measure by row and
  column in steps of `--chart-1`: the rounds by weekday and hour) and ChartTable (every
  chart's table view; mock screens at `/design/shell/insights`).
- ConceptApp's logo (`@ui/logo`, files in `docs/brand`) appears only where
  ConceptApp itself speaks: sign-in, the console, marketing.
- A business accent is applied with `{...accentProps(accentTokens(hex))}` on a
  wrapper. `accentTokens` returns a pair for light and for dark, and darkens or lifts
  unreadable picks; text on light tints stays `text-ink`, never `text-accent`.
- Phone numbers are stored as E.164 (`normalizeIsraeliMobile` in
  `@domain/phone`); `PhoneField` submits that form through a hidden input.
- Touch targets at least 44px. Motion on state changes only: 150–200ms, or the spring
  (`ease-spring`, `pressable`) for what moves. Reduced motion turns it off.
- All user-facing copy in Hebrew; plain words, no exclamation marks.
- Copy lives in `messages/he.json` with its English twin in `messages/en.json`
  (same keys, same `{placeholders}`), read with next-intl's `useTranslations`
  / `getTranslations`. Keys are typed from `he.json`. `pnpm check` fails on a
  Hebrew string literal or JSX text in `app/`, `packages/ui` or `modules/`
  (`tooling/hebrew-literals.ts`; mock data files are listed there with a
  reason). Use ICU plurals for counts and `t.rich` with `<ltr>` for embedded
  times and numbers.
- The browser gets only the words of the screen it is on (fix F8): the root sends
  `errors`, each frame the words it draws itself, and each area's layout its own part
  (`<ClientMessages at="<folder>">`, `app/client-messages.tsx`), listed in
  `i18n/client-messages.json`. `pnpm messages:map` writes that list from the code, so a
  translator in a browser file names its part: `useTranslations("app.team")`, or a few
  words with `useLeaves` (`app/leaves.ts`), never the whole of `app`, `admin` or
  `modules`. `pnpm check` says when the list is stale and, for a new area, where its
  layout goes (`tooling/client-messages.test.ts`). A unit test drawing a browser part
  takes its route's words (`messagesForRoute`) and records `onError`.

## Layout: three devices, three layouts

- Breakpoints: phone < 768px (`md`), tablet 768–1279px, desktop ≥ 1280px (`xl`).
- `AppShell` (`@ui/app-shell`) gives each its navigation: a floating glass tab bar on
  phones and tablets, which shrinks while scrolling down and follows a dragged finger,
  and a full sidebar on desktop. Same items, labels, icons and order everywhere. At
  most five items.
- Screens use `PageBody` + `PageHeader` (`@ui/page`). The page's main action
  goes in `PageHeader actions`: full width under the title on phones, inline
  from tablet up.
- Each screen chooses its own shape per device instead of shrinking one
  layout: phone = one thing at a time (a day, a list); tablet = two columns
  or a compact grid; desktop = the full picture (tables, extra columns).
  Render each shape and switch with `md:hidden` / `hidden md:block xl:hidden`
  / `hidden xl:block`. Data and wording stay identical across shapes.
- Living example: `/design/shell` (mock data). Check new screens at 390,
  820 and 1440px wide before handing them back.

## Easy for anyone

- One main action per screen, in the accent colour, named with a verb that
  says what happens ("פרסום הסידור", not "שמירה").
- Icons never stand alone: nav items have labels, icon buttons have a label
  and tooltip.
- Show status before it is asked for: counts and badges for what needs
  action ("2 משמרות חסרות עובד").
- Every empty screen says what to do next. Destructive actions offer undo
  rather than "are you sure". The exceptions: what nothing can bring back, like
  the demo reset at `/enter`, asks once and says what goes (Orel, 7 November
  2026); and what is critical asks once in a card in the middle of the screen,
  `useConfirm` from `@ui/confirm-dialog` (Orel, 14 December 2026): taking someone
  off the team, making someone an owner or no longer one, a week's first publish,
  closing a month for pay, giving pay access, hiding an area from a role, closing a
  register's earlier day, and the console's switching a module off. A new critical press joins that list here.
- Acceptance test for a screen: the least technical person on the pilot's
  staff completes the task without help.

## Design language

The target is the example Orel approved on 6 November 2026:
`docs/design/target-prototype.html` (the same page: https://claude.ai/artifact/JydhY5gqSfeVikjr2hre2u).
A new or reworked screen should look like it belongs there: large rounded cards with
soft shadows, large titles, one business colour, glass on what floats, and depth
through overlap; since 27 December 2026 over the folds and with the panes of "UI rules". Bordered cards, stat tiles and rows of pills read as generic, so avoid
them.

For new ideas, Orel keeps React Bits: `docs/design/react-bits.md` says what fits which
screen and how to rebuild it here, without its libraries.

`.claude/skills/apple-design` (`dickwu/apple-design-skill` at `ff4ebdd`) is the
reference for reviews and conventions. This file wins where they differ. Never ship SF
font files or SF Symbols; asking the device for its own font is fine.

## Code rules

- No secrets in the repo, ever. Real keys live in `.env.local`, Vercel and
  Supabase settings. `.env.example` lists the names.
- Server-only writes (bookings, invite claims, punch codes, publishing) go
  through server code with the secret key (`SUPABASE_SECRET_KEY`); the browser
  uses the publishable key and talks to Supabase under RLS only.
- Sign-in has two doors (Orel, 8 November 2026), both on `/enter`: real sign-in with
  a phone number and an SMS code (Twilio Verify on the hosted project), and the demo,
  one press on a demo person, kept easy to reach. The demo door reaches only the
  demo people, with RLS unchanged, and anyone can come in and reset those businesses,
  so real people never join a demo business: the database takes no invites for one
  (only the local seed's, for the tests). Sign-in codes are counted per number and
  per caller (`private.auth_limits`, a quarter of an hour and a day), a check only
  once a code went to the number, and the sign-in screen answers the same for every
  valid number, registered or not. `DEMO_DOOR=off` (a deployment setting, read
  only by `demoDoorOpen` in `@db/env`) closes the demo door on a site: the site of
  real businesses has it off, the demo's own address on (Orel, 22 November 2026).
  Production's setup: `docs/production.md`. Every form that makes the auth server send
  an SMS code takes a Turnstile token (`useCaptcha`), passed to `signInWithOtp`; the app
  never refuses a missing one (Supabase's CAPTCHA decides), and the demo door sends none.
- Run `pnpm check` (Biome + typecheck) before handing work back; `pnpm build`
  for anything touching routing or config.
- Orel works on Windows PowerShell 5: when giving him commands, one per line,
  never chained with `&&`.

## Commands

```
pnpm install
pnpm dev          # http://localhost:3000
pnpm check        # Biome + typecheck + unit tests
pnpm test         # unit tests only
pnpm test:db      # template checks against the local database (after db:start)
pnpm build
pnpm lint:fix     # apply Biome fixes and formatting
pnpm messages:map # rewrite i18n/client-messages.json: which words each screen sends the browser
pnpm db:start     # local Postgres via Supabase CLI (Docker): migrations + seed
pnpm db:test      # pgTAP: RLS and tenant isolation
pnpm db:types     # regenerate packages/db/database.types.ts
pnpm exec supabase start   # full local stack incl. auth (needed for sign-in)
pnpm e2e          # Playwright at 390/820/1440 against `pnpm build` + local Supabase,
                  # and e2e/first-day.spec.ts alone in WebKit at 390 and Chromium at 320
                  # (projects webkit-390, chromium-320; `pnpm exec playwright install webkit` once)
pnpm measure:seed # the test business of 300 on the local stack, kept (docs/measure.md)
pnpm measure      # measure it: after a build against the counter (on GitHub: the label `measure`)
pnpm measure:clean # takes it off again: run before db:test or e2e on that database
```
