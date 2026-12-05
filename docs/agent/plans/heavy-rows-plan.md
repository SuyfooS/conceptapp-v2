# PLAN: the heavy pages, PR 1. The rows' classes, written once

Written 5 December 2026, in a live session. This is the first step of "The heavy pages" in
`docs/agent/plans/f3-pay-pack-plan.md` and item 1 of `docs/HANDOFF.md` section 6.

## 1. Goal

The heavy screens at 300 people (availability 4.7 MB, team 4.1, clock team 4.1, the
console's business page 3.8) draw one row per person, once per device shape. Each row
repeats the same long Tailwind class strings and lucide's chevron attributes. They appear
in the HTML, and for rows drawn on the server, once more in the RSC flight.

This PR writes those styles **once**, in `app/globals.css`, and gives each repeated element
a short class. Nothing on screen changes. Every computed style stays the same, which the
session proves on the `/design` twins (section 5).

It is one PR in `packages/ui` and `app/globals.css`. It changes no screen file, no
message, no database and no behaviour.

## 2. What repeats per row (read from the code at `70c3d93`)

| Element | Today | Where |
|---|---|---|
| ListRow's link or button | about 415 characters: `base` + the separator + `interactiveClass` | `packages/ui/list-row.tsx:90-128` |
| ListRow's leading circle | about 130 | `list-row.tsx:148` |
| ListRow's text spans | about 70 together | `list-row.tsx:152-158` |
| The chevron (ListRow, PersonRow) | lucide's `<svg>` with 9 attributes and `class="lucide lucide-chevron-right size-5 shrink-0 text-ink-2 rtl:-scale-x-100"`, about 330 in HTML and more in the flight | `list-row.tsx:160`, `person-row.tsx:138` |
| PersonRow's `<li>` | about 250 | `person-row.tsx:123-129` |
| PersonRow's link | about 230 | `person-row.tsx:135` |
| Badge | about 90 base + up to 110 per tone | `badge.tsx:5-24` |
| Avatar | about 105 + the size + an inline gradient of about 85 | `avatar.tsx:96-105`, `SIZES` at :8 |
| PersonAvatar's face | about 100 + the size | `person-row.tsx:51-55` |
| DataTable's row, first cell, cells, numeric span | about 85, 110, 40 per cell, 30 | `data-table.tsx:57, 87, 121-160` |

A rough estimate, to be replaced by the measured numbers: about 1.5–2 KB less per
server-drawn person row across HTML and flight, so about 0.5–1 MB on team and the
console at 300, and about 0.3 MB on pay, whose rows are drawn by a client island and
show only in the HTML.

## 3. The design

### 3.1 Where the styles go

A new `@layer components { … }` block in `app/globals.css`, after the `@utility` blocks.
Each rule is an `@apply` of **exactly** the utilities taken out of the component, in the
same combinations, so the compiled declarations are the same by construction. Tailwind v4
compiles variants inside `@apply` (`not-first:before:`, `md:after:`, `hover:` inside
`@media (hover: hover)`, `focus-visible:`, `rtl:`, `[&_svg]:`), and the build still lowers
`:dir()` to `:lang()`.

Why the components layer, not `@utility`: Tailwind declares `theme, base, components,
utilities`, so every utility a caller passes in `className` beats a component class,
whatever its variant or specificity. Before, `cn()` (tailwind-merge) dropped a base class
the caller's class conflicted with. Now the cascade does it. `@utility` classes would sort
among the caller's utilities instead, and the order would decide.

### 3.2 The classes (names fixed by this plan)

- `.row-line`, `.row-line-lead`: the hairline above every row but the first, from the
  text on (`start-4`), or from after a 40 px leading circle (`start-[68px]`).
- `.list-row`: ListRow's layout (`relative flex min-h-16 w-full items-center gap-3 px-4
  py-2.5 text-start`).
- `.row-press`: what a pressable row does (`transition-colors duration-150 ease-calm
  hover:bg-surface-2 active:bg-surface-3` and the focus ring).
- `.row-focus`: the focus ring alone, for a row that waits (`disabled="focusable"`).
- `.row-current`, `.row-current-wide`: the bar in the business's colour, always or from
  `md` up.
- `.row-leading`: ListRow's leading circle.
- `.row-text`, `.row-title`, `.row-sub`: the text column, the title and the subtitle
  (ListRow and PersonRow).
- `.row-chevron`: the chevron's size, colour, stroke and RTL mirror.
- `.person-row`, `.person-row-link`: PersonRow's `<li>` and its link. The `<li>`'s
  `p-0` or `px-4 py-2.5` stay utilities.
- `.badge`, `.badge-neutral`, `.badge-accent`, `.badge-success`, `.badge-warning`,
  `.badge-danger`.
- `.avatar`, `.avatar-sm`, `.avatar-md`, `.avatar-xl`, and `.avatar-face` for
  PersonAvatar's neutral face. The gradient moves into `.avatar` as
  `linear-gradient(160deg, oklch(0.62 0.1 var(--avatar-hue)), oklch(0.45 0.1
  var(--avatar-hue)))`, and the element keeps only `style="--avatar-hue:<n>"`.
- DataTable: `.table-row`, `.table-row-pick` (the hover of a table one chooses rows of),
  `.table-head` (a header cell), `.table-first` (the sticky first cell),
  `.table-first-pick`, `.table-cell`, `.table-current` (the chosen row's bar),
  `.table-pick` (the row button). The cells' `text-end` and the numeric span's
  `tabular-nums` stay utilities: they are short.

### 3.3 The chevron

`RowChevron` in a new `packages/ui/row-chevron.tsx`: `<svg viewBox="0 0 24 24"
aria-hidden="true" class="row-chevron"><path d="m9 18 6-6-6-6"/></svg>`. The path is
lucide's `chevron-right` (lucide-react 1.75.0, `dist/esm/icons/chevron-right.mjs`).
lucide's other attributes become CSS in `.row-chevron`: `fill: none; stroke:
currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round`. The size
and colour stay `size-5 shrink-0 text-ink-2`, and the mirror stays `rtl:-scale-x-100`,
all through `@apply`. ListRow and PersonRow use it. Every other chevron in the app keeps
lucide's.

### 3.4 What stays as it is

- Every export, prop and type: ListRow, ListGroup, ListRowNavigate, PersonRow,
  PersonList, PersonAvatar, Avatar, AvatarStack, AvatarPhoto, Badge, DataTable. Badge's
  `cva` may stay, mapping tones to the new classes.
- `className` on each still lands last, through `cn()`.
- The DOM: the same elements, attributes and order. Only `class`, the avatar's `style`
  and the chevron's attributes change. The measuring counts elements, so that number must
  not move.
- ListGroup and PersonList (once per list), and every other component.

## 4. Scope of this PR

1. `app/globals.css`: the components layer (3.2, 3.3), with a short comment on why it
   exists: a style drawn once per person is written once here.
2. `packages/ui`: list-row.tsx, person-row.tsx, avatar.tsx, badge.tsx, data-table.tsx and
   the new row-chevron.tsx.
3. Tests (section 5).
4. Docs: `packages/ui/README.md` gets a short "Classes drawn once per row" section.
   `CLAUDE.md`'s UI rules get one line on it. `docs/agent/LOG.md` gets an entry. The
   heavy pages' list in `f3-pay-pack-plan.md` marks step 1 done. `docs/measure.md` gets
   the numbers once the labelled run has them (the session adds them).
5. Not here: the screens themselves (PRs 2–5), the messages floor (F8), other components,
   lucide elsewhere.

## 5. Tests and proof

- **Unit tests.** `packages/ui/list-row.test.ts` keeps every behaviour it checks, with the
  new class names. A new test renders each changed component in each state with
  `renderToString`, in the style of list-row.test.ts, and checks:
  - **every class of ours it emits is defined** as a selector in `app/globals.css`'s
    components layer. A typo would otherwise leave rows unstyled with nothing failing.
  - **a size budget per element:** a link ListRow with leading, subtitle and trailing,
    a PersonRow link, each Badge tone, an Avatar, and a DataTable row stay under budgets
    set a little above the new sizes, so the long strings don't creep back.
  It sits where layer rules allow reading `app/globals.css` (`tooling/` if `packages/ui`
  can't).
- **The existing checks.** `tooling/tokens`, `reduced-motion`, `old-browser`,
  `logical-utilities` and the rest parse `globals.css` or the components, and must pass
  unchanged.
- **CI.** The twins' axe, overflow and touch-target checks in `e2e/design.spec.ts` at
  390, 820 and 1440, and every e2e flow that presses a row.
- **Computed styles, by the session (not the build agent).** It builds `origin/main` and
  the branch and opens the `/design` twins at 390, 820 and 1440. For every element, and
  its `::before` and `::after`, it compares the computed values of the layout, box,
  colour, type, stroke, transform, transition and outline properties. Expected: no
  difference.
- **The measuring.** The PR gets the `measure` label. Before and after numbers for pay,
  availability, team, clock team and the console go in the PR description and
  `docs/measure.md`.

## 6. Risks

1. **A caller's class now wins where it lost before.** With tailwind-merge, a caller's
   `before:start-4` sat beside the base's `not-first:before:start-[68px]` and lost on
   specificity. In the components layer it wins. Read every `className` passed to the
   changed components (about 25 places; `clock-view.tsx:91` passes `before:*` to a
   ListRow) and list each one whose result changes. The computed-style diff catches the
   ones the twins draw.
2. **`@apply` with variants** must give the same selectors. Read the built CSS for
   `.row-line`, `.row-current-wide`, `.row-press` and `.row-chevron`.
3. **A class name used by a test or a script.** `list-row.test.ts` checks `opacity-50`,
   `hover:bg-surface-2` and `focus-visible:outline-accent`. Search `e2e/`, `measure/` and
   `tooling/` for the old strings and for `lucide`.
4. **SVG without width and height attributes** relies on the stylesheet for its size.
   The stylesheet blocks rendering, so there is no flash, and the measuring's slowed
   phone loads it first anyway.
5. **Forced colours.** A stroke of `currentColor` follows the text, as lucide's did.

## 7. Defaults to put to Orel

1. Styles repeated per row live once in `globals.css`'s components layer. The alternative
   is to keep the long strings and accept the bytes.
2. The rows' chevron is our own small SVG, with lucide's path. The alternative is to keep
   lucide's, at about 0.5 KB more per row.
3. Badge and Avatar are included, since each person row carries them. The alternative is
   rows and tables only.
