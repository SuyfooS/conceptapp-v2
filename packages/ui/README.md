# packages/ui

The design system: tokens (in `app/globals.css`), components, and the
`/design` gallery page that shows them all in Hebrew and English.

Components are owned source (shadcn-style, built on Radix primitives and
`class-variance-authority`), not a dependency. They use token utilities only
(`bg-surface`, `text-ink`, `border-line`, `bg-accent`…) and logical
properties only (`ps-`/`pe-`, `ms-`/`me-`, `start-`/`end-`), so they work in
RTL and LTR without changes.

Import as `@ui/<file>`. `cn()` lives in `@ui/cn`.

`@ui/captcha` is the "אני לא רובוט" check before every SMS code (Cloudflare
Turnstile, P9b): `useCaptcha(setup, action)` keeps one check for a screen, and
`CaptchaBox` draws it right above the press it is for, nothing while it asks
nothing, Cloudflare's own box only when it asks for a tick, and its lines while
a press waits, when it failed and when it didn't load. After "בדיקה מחדש",
which goes with the failure, its line takes the focus and says the try (started,
then passed, or the tick it asks for), and a failure again gives the button back
the focus. `align="center"` sets its retry and Cloudflare's box in the middle of
a centred card (the locked file's `EmptyState`). A form sends through
`holdSubmit` (a press made too soon waits and goes by itself), a send in code
through `take()`. The script has 15 seconds from when a box is up, never from
the screen's first drawing, and a screen whose language changes gets a new
widget in it. Its controller, `@ui/captcha-control`, has no React and is
tested on its own. The script is Cloudflare's, never copied here; the gallery
shows the stand-in only.

When it asks for a tick while a press waits, the pressed button is busy, so the
line takes the focus that fell to the page, and the next stop is Cloudflare's
box.

`@ui/old-browser-notice` is what a browser older than the app needs reads at the
top of every page (closing the pilot, PR 26): `OldBrowserNotice` takes a title
and a paragraph each of what to do, and `app/old-browser.tsx` gives it the
app's words (`app.oldBrowser`) for the root layout. It is CSS only, with no
script, since on such a browser the page's script may never run: it carries
Tailwind's `hidden`, which is in a cascade layer, and one rule in
`app/globals.css`, outside any layer, shows it where relative colours are
missing (Chrome and Edge 119, Safari 16.4, Firefox 128; the rule's comment
says why that is the floor). A browser too old for layers never applies
`hidden`, so it shows there too. `shown` draws it in any browser, for the
gallery. It lies in the flow, never over the page, which scrolls on under
it, and has no z-index: the fixed bars, a toast and a sheet are drawn over it
as over the page, so a tab bar it reaches on a short phone still takes the
press, and at the top none of them meets it. Its colours are plain tokens
(surface, ink, warning), never one mixed with `color-mix()` or a relative
colour. Its region is named by its title.

`@ui/charts` draws the analytics screen (A1b): `ColumnChart` (columns, stacked
when there is more than one series, gridlines from `chartTicks`, a 2px gap
between segments, the total over each column), `ChartLegend`, `Sparkline`,
`RankBars`, `Donut`, `HeatGrid` (A4b: one measure by row and column, such as
the rounds sent by weekday and hour, in four steps of `--chart-1` with a
"less" to "more" scale under it, its numbers in its table) and `ChartTable`.
Series take `--chart-1` to `--chart-4` in a
fixed order (`toneAt`), never cycled: a fifth list folds into "the rest",
drawn in the grey `--chart-rest`, never a status colour. A month prints only
its highest total; a total sits over its column, outside the plot's height. Text
wears the text tokens, never a series colour, and identity is never colour
alone: a legend, the numbers printed, and a table for every chart. A chart is
one `role="img"` named by a sentence that says what it shows. The donut is for
status only (success, warning, danger), each part listed beside it with its
icon and word. The palette was checked for colour blindness pair by pair; in
light its contrast with the card is under 3:1, which is why the numbers are
printed and the table is there.

## For a screen reader and the keyboard

`@ui/announcer` is the page's one announcer: `<Announcer />` is drawn first in
the root layout's `<body>`, one polite and one assertive region, each with its
own `aria-live` from the first drawing, so an open or closing Sheet (Radix
hides what is outside it, live regions aside) never hides them, and a line said
just before a navigation is heard on the next screen. `announce(text, {
politeness, lang })` says a line with nothing on screen: a switch of business,
a number stepped, an undo row as it appears. Each call is a line of its own,
the same words twice within 250 ms are said once, and every line goes after 7
seconds. Never a code, an ID number or anything secret: CodeSlots and
MaskedValue say theirs in their own region, where they show. Its store,
`@ui/announcer-store`, has no React.

`@ui/focus-after` (no React) says where the focus goes once what held it went:
`focusLost()` (nothing, the body, an element gone, hidden, disabled while it
waits, in a closing sheet, or a sheet's own frame), `onScreen` (the Sheet's
rule), `firstOnScreen(candidates, root)`, and `focusFirst(candidates)`, which
focuses the first that can take it, else the page's title (`main h1`, reached
without moving the page), and only when the focus is lost, so it never takes it
from where the person put it. A heading or a line gets `tabindex="-1"` first,
and `data-focus-landing`, which `app/globals.css` draws with no ring (it is no
control, and PageHeader's title shows none either).
`useFocusWhenGone(ref, candidates)` (`@ui/use-focus-after`) does it when an
element goes while it holds the focus, after the drawing that removed it, so a
screen's own refocus wins, and without moving the page (`focusWhenGone`): it
lands where what went was, and someone who scrolled on meanwhile stays put.
A candidate that can be far from what went (the row "ביטול" brought back, on a
long list far above it) is wrapped in `inViewWhenFocused(element)`, which
centres it as it takes the focus, only when it is out of view then.
One that goes with a sheet that closes (`inClosingSheet`: Escape with the
focus on a row's button, or on an UndoRow's "ביטול" in the sheet) leaves the
focus to the sheet, which gives it back to what opened it; its candidates
went with it, and the page's title would have taken that place.
An effect that moves the focus to what arrived (a refusal, a card) asks
`arrived(seenRef, value)` first: a screen shown again from a hidden
`<Activity>` runs its effects again with the same value, and the focus stays
where it is then. `ignoreHeldEnter`, a button's `onKeyDown`, lets only a
key's first press count: what takes the focus in a pressed button's place
(StatusToast's action with `focusAction`, UndoRow's "ביטול" with `autoFocus`,
ScanCircle's stop, a Sheet's ✕ as it opens, the clock's buttons) takes no
Enter still held down from that press.

`@ui/undo-wait` (no React) is the one rule for a way back that waits while it
is being reached, StatusToast's and UndoRow's: the keyboard's focus on it with
no limit; a mouse brought over it; a finger held on it; a focus with no ring
after a tap or a screen reader's own press, until a press elsewhere, the focus
leaving, or a minute. After a mouse press a focus with no ring counts, as it
always did. `useUndoWait(root, onChange)` (`@ui/use-undo-wait`) gives the
handlers to spread on the root, and takes up a focus already inside it as it
starts listening (`waitForFocusInside`: an `autoFocus` comes first, and in
dev React runs the effect's cleanup and body again right after the mount).

StatusToast's `quiet` keeps a message out of its live region (`aria-live="off"`)
while it still shows: for one whose words the focus already says, as the
screen put it on a line that says the same (the builder's status line after a
draft saved). Set by the time its words show, a drawing after the message.
`/design` shows it with a line that takes the focus.

`@ui/undo-row` is what was just removed with the way back, where the person is
looking (it was `app/(app)/manage/undo-row.tsx`). Still `role="status"` for the
screens' checks. As it appears it is quiet (`aria-live="off"`) and said once
through the announcer, unless its own focus says it (`autoFocus`) or the
screen brings the focus to it (`quiet`, also for a row that was up already,
drawn again: no news). From its first effect on it is its role's own status:
a change of its words (a way back that failed) is heard wherever the focus
is, and with no `aria-live` of its own a sheet opened over it hides it with
the rest of the page. Its button is named with its words after its word
("ביטול: נועה כהן הוסרה מהצוות", `ui.undoRow.named`) when `autoFocus`,
`quiet` or `buttonRef` is set (`namedByWords`), since its own focus says
them, and described by them otherwise ("ביטול, נועה כהן הוסרה מהצוות"): a
`buttonRef` alone names it, even on a row the announcer says as it appears.
`onWaitingChange` hears the rule above, so a held write pauses as long;
`focusAfter` says where the focus goes when it leaves holding it, the page's
title after them; `buttonRef` is for a screen that brings the focus there
itself (a sheet's `returnFocus`, a refused way back). `autoFocus`
acts once, as the row mounts: a screen that can offer a second undo while the
first is up keys each row by what it undoes (`key={removed.key}`), so each
removal is a row of its own, with the focus, its own wait and its own words.

`ListRow` with `href` takes `onNavigate` (fix F3), next/link's own: called
for a plain press only, before the app goes to `href`, and its
`preventDefault()` keeps the app where it is, for a screen that shows what the
row leads to itself (the pay screen's tablet shows the person beside the list,
with `history.pushState`). A press that opens a new tab or window (ctrl, cmd,
shift, a middle click) never calls it and opens `href`, so the row's link is
still where it leads. A function, so only a client part passes it; the row
draws the same with it or without.

`ListRow`'s `current="wide"` draws the current row's bar from the tablet up
(`md`) by CSS alone, with no `aria-current`: for a list that has something
beside it only there, drawn before the page knows its width. The pay screen
passes it from the server's HTML, so its tablet marks the person beside the
list from the first paint, and `true` once the page knows they are beside it.

Button and IconButton with `aria-disabled` dim as `disabled` does and show no
press (no spring, no darker fill), while the focus on them stays; the screen's
`onClick` ignores the press. Button takes `pointer-events: none`; IconButton
doesn't, so the mouse still finds its tooltip (its `title`): `pressable` gives
nothing aria-disabled its spring, and its variants keep their own fill under
the pointer.

`@ui/show-rest` is the press under a long list's first rows that draws the
rest, with how many (the heavy pages: the team's hours, availability, the team
and a business in the console). Busy while the screen draws them, it says so
with `aria-busy` and its spinner and stays focusable with `aria-disabled`,
never `disabled`, which would drop the focus to the page; a press meanwhile
does nothing. Gone while it held the focus, it sends it where `focusAfter`
says (the first row it drew), else the page's title (`useFocusWhenGone`).
`row` puts it in the rows' hairline row (`div` under a list inside its card,
`li` as an item of the list), `variant` and `className` give its look, and its
words (`label`) and marks (`data-*`) are the screen's. `useShowRest(options)`
is its window: closed until pressed, the rest drawn in a transition, so the
press is busy within a frame, or at once while `atOnce()` says so (an approval
or an invite link on its way, whose lane a transition would wait behind). A
screen with two shapes holds one window per shape.

## Classes drawn once per row

A screen of people draws a row for each person, once per device shape, so a
style written on a row is sent 300 times over, in the HTML and, for a row the
server draws, again in the page's data for React. The styles every row repeats
are classes of `app/globals.css`'s components layer, written once there (the
heavy pages, step 1, `docs/agent/plans/heavy-rows-plan.md`):

- ListRow: `list-row`, the hairline `row-line` (`row-line-lead` after a leading
  circle), `row-press` (pointer, press and focus), `row-focus` (the focus
  alone, for a row that waits), the bar `row-current` (`row-current-wide` from
  the tablet up), `row-leading`, and the words' `row-text`, `row-title` and
  `row-sub`, which PersonRow shares.
- `@ui/row-chevron`: `RowChevron`, the chevron of a row that leads somewhere
  (ListRow, PersonRow), lucide's `chevron-right` path in an SVG of our own,
  whose size, colour, stroke and mirror are `row-chevron`. Every other chevron
  stays lucide's.
- PersonRow: `person-row` and `person-row-link`; Avatar: `avatar` with
  `avatar-sm`, `avatar-md` or `avatar-xl`, the gradient drawn from the
  element's `--avatar-hue`; PersonAvatar's neutral face: `avatar-face`; Badge:
  `badge` with `badge-<tone>`. PersonRow passes any `data-*` prop to its `li`
  and nothing else changes (`person-row.test.ts`): the team's `data-team-row`,
  where a press that drew more rows puts the focus (the heavy pages, step 4).
- DataTable: `table-tr` (with Tailwind's `group`), `table-tr-pick`,
  `table-head`, `table-first`, `table-first-pick`, `table-td` and `table-pick`,
  and `row-current` for the chosen row. A cell start-aligns by its class;
  `text-end` stays a utility and wins. Not `table-row` or `table-cell`: those
  are Tailwind's display utilities.

Each is an `@apply` of exactly the utilities it took out of its component, so
the rows draw as they did. The components layer comes before the utilities, so
a utility a caller passes in `className` beats these classes in every state,
unlike before, when a plain utility lost to the row's `hover:`, `active:`,
`focus-visible:`, `not-first:` and `md:` variants (tailwind-merge dropped only
a class of the same variant). To recolour a row that leads somewhere, pass its
`hover:` and `active:` fills too. What reaches into a caller's content stays a
utility on the element (ListRow's leading `[&_svg]:size-5`), since a class of
the components layer would lose to a size the caller's icon carries.
PersonAvatar's neutral face keeps its sizes as utilities too, since
`avatar-<size>` would add a font size it doesn't have. `row-classes.test.ts`
compiles each class with Tailwind against the utilities it replaced, checks
that the components layer comes before the utilities in the stylesheet as
built, that every class the rows draw is defined and none of ours is a
Tailwind utility, which classes each state draws, and holds a size budget for
five elements (a link ListRow, a PersonRow link, each Badge tone, an Avatar, a
DataTable row). A new style that a row draws for every person goes there too,
with its line in that test.

## Third party

Some components follow designs from [React Bits](https://reactbits.dev) (MIT + Commons
Clause, © 2026 David Haz), rebuilt here on our tokens and CSS. The licence allows this
as part of an application; it doesn't allow selling or redistributing the components
themselves, so this folder must not become a package of its own. They say so in a comment.
