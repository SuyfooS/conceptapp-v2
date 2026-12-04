# Waiter mode, fast adding: the recommended design

Exploration for Orel's request of 27.11.2026: a clickable prototype first, and nothing changes in the app until he has seen it and decided. I read origin/main at e7d9d2e1 and changed nothing: no build, no server. Paths are relative to the repo, and `orders/` means `app/(app)/orders/`.

The base is the "hybrid-speed" design, which both judges scored highest (8 and 7). It takes every fix the judges asked for, and the best parts of the other two designs:
- from "search-first": the search in reach of the thumb, matches for typos, and searching by option and category words;
- from "drag-to-order": the 40-line message, the allergy marked on some of a line, and the recent notes.

The judges' fixes:
- Every draft line keeps visible "הערה" and "אלרגיה" buttons. That is #191 §3.2 step 3, as order-draft.tsx and draft-panel.tsx:41-42 carry it.
- There are no modes: no hold switch, and no zone that stays lit.
- The grid never moves under the finger.
- Each option button always does one thing: it adds one.
- Glass goes only on what floats. The category words are words, not pills.
- On the phone the search sits at the bottom. After a send, the focus goes to something that is on screen.
- Lines are not reordered. "כבר הוזמן" no longer shifts "הכי מוזמנים" by a different amount at each table.
- The only drag on a tile starts with a sideways move. A slow tap stays a tap, and scrolling is never fought.

## 0. בקצרה, לאורל

1. בטלפון יש מסך אחד: התפריט וההזמנה יחד. החיפוש תמיד למטה ליד האגודל, ולא עוברים יותר בין "הוספת מנות" ל"ההזמנה".
2. מנה עם בחירה אחת (מידת עשייה, תוספת, גודל) מוסיפים בהקשה על הבחירה עצמה בתפריט, בלי חלון ובלי "הוספה". המנה שנוספה נראית מיד, ולידה "הערה", "אלרגיה" ו"אחד פחות".
3. ספרתי הקשות מהקוד, על תפריט הדמו, ולא מדדתי. 5 מנות לשולחן חדש: 11 → 8, בלי חלונות. 3 המבורגרים במידות שונות: 9 → 3. סלט עם פטה בטלפון: 6 → 3. 2 בירות, המבורגר וסלט עם הערה: 13 → 8.
4. גרירה יש רק בטאבלט ובמחשב, ורק כשיש יותר ממקום אחד לשים בו: מנה או שורה ל"אחר כך" (יחכה לקריאה), ושורה חזרה ל"עכשיו". כשמוסיפים מנה להזמנה, הקשה תמיד מהירה ומדויקת יותר מגרירה, ולכל גרירה יש כפתור שעושה אותו דבר.
5. התחושה המהירה שראית באה מארבעה דברים: ההזמנה תמיד בעין, מנות גדולות שמגיבות בנגיעה הראשונה, חיפוש שעונה תוך כדי הקלדה, ומנה שרואים נוחתת. אין שינוי במסד הנתונים. אב הטיפוס נפתח ליד המסך של היום, להשוואה בטלפון ובאייפד.

## 1. The screens

### 1.0 What every shape shares

**What the menu shows, top to bottom.** It is one scrolling page, and every section is always stacked; there is never one category at a time.
- "כבר הוזמן כאן", only at a place with an open order. It is one horizontal row of fixed height (72px), so "הכי מוזמנים" moves by the same amount at every open table.
- "הכי מוזמנים", today's 8 dishes (orders/picker.tsx:130-136), in a fixed order for the business day.
- Every category, in menu order.

**The four kinds of dish.** Each kind is decided by the item's choices, with `quickPicks` new and `pickState` from order-screens.ts:507-514.

| Kind | When | A tap does | Looks like |
|---|---|---|---|
| Plain | no choices | adds one (`addToDraft`) | name, price, "+", and once it is in the draft, "−" and its count |
| Quick pick | exactly one required group, pick-one (min 1, max 1), 2 to 6 options; any other groups optional | each option button adds one with that pick (`addChoiceLine`); the dish's head opens "כל הבחירות" (today's ChoiceSheet) | the head (name, price, "כל הבחירות ›") above a grid of option buttons, each with its own count |
| Sheet | two or more required groups, a required group that takes several, or more than 6 options | opens today's ChoiceSheet (orders/choice-sheet.tsx:44-112) | like plain, with a chevron and "בוחרים {groups}" under the price |
| Optional only | only optional groups | adds one plain; its extras are on the line | like plain, with "אפשר תוספות" under the price |

- A required group with a single option is picked by itself, so that dish behaves as plain.
- These states keep the dish's size and place:
  - sold out: greyed, with the Badge "נגמר";
  - no department: greyed, with "אין מחלקה שמכינה אותה";
  - viewing as another role: greyed.
  - A quick-pick dish that sells out keeps its option grid, disabled.

**The order is always in sight.** On the phone it sits in the dock, and from tablet up in the column beside the menu.

**Glass only on what floats:** the phone's title bar, the phone's dock, sheets, and the tablet's tab bar. Anything else that sticks (the search bar and the category words) is opaque `bg-bg`, as ChatHeader keeps what is under its title (packages/ui/chat-header.tsx:23-27).

**Tokens:**

| What | Token |
|---|---|
| Page | `bg-bg` |
| Cards and tiles | `bg-surface` with `shadow-card` |
| Option buttons and the "אחר כך" block | `bg-surface-2`, `bg-surface-3` when pressed |
| Counts, the newest line's tint, a lit drop target | `bg-accent-soft` |
| The note box | `bg-warning-soft` |
| The allergy | `text-danger`, with its icon |
| A ready card | `bg-success-soft` |

- The main button is `bg-accent`, and there is one per screen: "שליחת ההזמנה".
- No borders, no raw hex, no truncation: names wrap.
- Radii:
  - `rounded-card` (24px) for tiles and cards;
  - `rounded-control` (14px) for option buttons and the search field;
  - `rounded-sheet` (36px) for the phone's dock and the sheets.
- Type:
  - dish names `text-md` (17), weight 600 on tablet tiles and 500 on phone rows;
  - prices and hints `text-sm` (13) in `text-ink-2`;
  - section titles `text-lg` (20) at 700.
- Prices, quantities and times sit in an LTR span (`<ltr>`).

**Category words.** A strip 44px tall that scrolls sideways.
- Each word is a button at least 44px tall, with 12px of inline padding.
- The section in view is marked with `text-ink` at weight 600 and a 2px accent underline. The others are `text-ink-2` at weight 500.
- A tap scrolls to that section. The scroll is smooth, and instant under reduced motion.
- Scrolling moves the mark, through an IntersectionObserver on the section headings whose top margin is the sticky height.
- The marked word scrolls itself into view.

### 1.1 Tablet, landscape (reference 1180×820; also check 1024×768)

The start is on the right in Hebrew, so the menu is on the right and the order on the left. The floating glass tab bar stays.

```
 end (left)                                                     start (right)
┌────────────────────────────┐  ┌───────────────────────────────────────────────┐
│ H  head: "to send" + routes │  │ T  title row (scrolls away)                   │
│────────────────────────────│  ├───────────────────────────────────────────────┤
│ L  newest line (tinted,     │  │ S  [search field 280px][category words.....] │ sticky, opaque
│    with its extras row)     │  ├───────────────────────────────────────────────┤
│ L  line                     │  │ A  again row (open place only, 72px)          │
│ L  line                     │  │ "most ordered"                                │
│ ── later block (if held) ── │  │ [tile][tile][ quick-pick tile, 2 columns ]   │
│ L  held line                │  │ [tile][tile][tile][tile]                      │
│   ...column scrolls...      │  │ section title                                 │
│ "what was sent" (rounds)    │  │ [tile][ quick-pick tile ][tile] ...           │
│ "the whole order"           │  │                                               │
│────────────────────────────│  │   ...page scrolls...                          │
│ F  [ send the order · 5 ]   │  │                                               │
│    pinned, always in view   │  │                                               │
└────────────────────────────┘  └───────────────────────────────────────────────┘
                     [ floating glass tab bar ]
```

**Grid.** The page keeps its 24px gutters (PageBody `md:px-6`) and a 24px gap. The columns are `md:grid-cols-[minmax(0,1fr)_clamp(20rem,30vw,22rem)]`.
- At 1180px the order column is 22rem (352px) and the menu about 756px.
- At 1024px the order column is 22rem and the menu about 600px.
- This replaces today's `md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]` (order-view.tsx:1222).

**T, the title row** (scrolls with the page, 56px):
- the back link "השולחנות" with its chevron (44px, mirrored);
- the title "שולחן 6" (`text-xl` 700);
- its status under it (`text-sm ink-2`): "פנוי · בוחרים מנות ושולחים" or "נפתח ב-20:14 · יואב";
- when something waits, a card under the row (§2.1).

**S, the sticky search bar** (sticky at `top-0`, opaque `bg-bg`, 8px of padding top and bottom, 52px plus padding):
- The search field is 52px tall and 280px wide, `rounded-control`, with the search icon at the start, the placeholder "חיפוש מנה", and "ניקוי החיפוש" (44px, ×) once something is typed.
- The category words follow in the same row and scroll sideways.
- A container query on the menu column, `@min-[700px]`, puts both in one row. Under 700px the field takes the full width and the words go to a second row.

**The menu grid** is `grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))]` with a 12px gap: 4 columns of about 180px at 1180, and 3 of about 192px at 1024.
- **A plain tile:**
  - at least 96px tall, padding 14px, `rounded-card`, `bg-surface shadow-card`;
  - the name at the top (`text-md` 600, up to 3 lines, wraps);
  - its bottom row: the price at the start and, once it is in the draft, "−" (a 44px IconButton, `bg-surface-2` circle) and then the count (a 28px `bg-accent-soft` circle, `text-base` 700). They read as the app's Stepper does in RTL ("− 2 +"), with the tile itself as the "+".
  - A hint line, when there is one, goes between the name and the bottom row.
- **A quick-pick tile:**
  - `col-span-2`, about 372px;
  - the head row (48px, a button): the name and price at the start, "כל הבחירות" with a chevron at the end (`text-sm`, `text-accent` on the white surface, mirrored), and the dish's total count when above 0;
  - under it, the option grid: buttons at least 48px tall, `rounded-control bg-surface-2`, with an 8px gap.
  - Columns: n columns for up to 4 options, 3 columns for 5 or 6.
  - Each button holds the option's name (`text-base` 500, wraps), its extra price under it when there is one ("‎+8.00 ₪", `text-sm ink-2`), and a 20px `bg-accent-soft` count at its top end when above 0.
  - Height: about 132px with one row of options, about 188px with two.
- **A sheet tile:** a plain tile with "בוחרים {groups}" and a chevron.
- **An optional-only tile:** a plain tile with "אפשר תוספות".
- **The again row:** a horizontal scroller with `scroll-snap-type: x proximity` and the title "כבר הוזמן כאן".
  - Cards are 168×72, flat, `rounded-card`, with a 10px gap.
  - Each card shows the name and its picks ("בירה לאגר מהחבית · שליש", `text-base` 600, up to 2 lines), its note in `text-sm ink-2`, and its allergy in `text-sm` 600 `text-danger` with its icon.
  - A count sits at the top end when that exact line is in the draft.
- **What is in sight at 1180×820:** about 4–5 rows of tiles, 16–20 dishes. That is the whole of "הכי מוזמנים" and the first category without a scroll.

**The order column** is sticky at `top-4`, with `max-h` set to the viewport minus the tab bar (today's `md:max-h-[calc(100dvh-env(safe-area-inset-bottom)-10.5rem)]`). It is a flex column whose middle scrolls on its own:
- **H, the head** (56px): "לשליחה · שולחן 6" (`text-lg` 700), with "לאן זה הולך: מטבח · 4, בר · 1" under it (`text-sm ink-2`).
- **"עכשיו"**, the draft's lines in one flat card. The word "עכשיו" is shown as the block's title only while the "אחר כך" block is also shown. When empty: "עוד לא נבחרו מנות. מקישים על מנה, והיא נוחתת כאן."
- **"אחר כך · יחכה לקריאה"**, a `bg-surface-2` card with its title and its held lines. It shows only while a line is held, or during a drag, when it is a drop target 88px tall: "גוררים לכאן מה שיחכה, או מקישים 'לחכות עם זה' בשורה שלו".
- **A line** (DraftLineRow with a `compact` variant, padding 12px 14px):
  - **Row 1:** "‎2 ×" (`text-md` 700, tabular, LTR), then the name (`text-base` 600, wraps). Under the name, its picks ("מדיום · גבינה") and its unit price (`text-sm ink-2`). At the end, the grip, 44×44: GripVertical in `text-ink-2`, hidden from screen readers, with a tooltip for the mouse, "גוררים בין עכשיו לאחר כך".
  - **The note box** (`bg-warning-soft`) and **the allergy** (`text-danger` 600 with its icon), as today.
  - **Row 2, the tools,** which wrap with a 4px gap:
    - the Stepper;
    - "הערה" and "אלרגיה" (ghost buttons with words, icons kept);
    - "לחכות עם זה", or "להחזיר לעכשיו" on a held line;
    - "בחירות", when the item has choices and the line isn't the newest;
    - the trash, an IconButton named "הסרה מהטיוטה: {name}".
  - **The newest line** (the one last added or changed) carries the Badge "אחרונה" and a `bg-accent-soft` tint at 60%. It adds **Row 3**: its choice groups as option buttons, the same component as the menu's.
    - Optional groups toggle, for example "‎+ גבינה 6.00 ₪".
    - The required group shows its current pick pressed (`aria-pressed`); a tap on another changes this line.
    - With more than 2 groups or more than 6 options, "בחירות" opens the sheet in its place.
  - Heights: about 112px for a line with its tools in 2 rows, about 168px for the newest. At 352px the tools usually take 2 rows; at 320px they may take 3.
- **"מה שנשלח"** (Rounds, orders/rounds.tsx) and **"ההזמנה כולה"** come in the column's scroll, under the draft, as today.
- **F, the foot.** It is pinned and opaque, with a hairline on top (`border-line`), and is never below the fold (today it can be: draft-panel.tsx:186).
  - It holds SendOrderButton (packages/ui/order-draft.tsx:188-216), full width, at least 60px.
  - When lines are held, a line goes under the button: "ועוד 2 יחכו לקריאה".
  - Off shift, the button is "כניסה למשמרת".
  - The foot is hidden while the draft is empty.
  - **During a drag** the foot becomes two drop targets, each 76px tall and half the column wide:
    - "עכשיו" at the start, `bg-accent-soft` while the finger is over it;
    - "אחר כך" at the end, `bg-surface-2`, and `bg-accent-soft` while the finger is over it.
    - After the drop the foot is the send again.
- **What is in sight:** about 4 lines above the pinned foot at 820px tall.

### 1.2 Tablet, portrait (reference 820×1180; also check 768×1024)

The same two columns. The order column comes out at 20rem (320px) from the `clamp()`, and the menu at about 428px (376px at 768).
- **The sticky search bar** takes two rows: the field across the full width (52px), then the category words (44px).
- **The grid** has 2 columns of about 208px (182px at 768). A quick-pick tile spans both columns:
  - its options take one row for up to 4 (about 100px each, which fits "מדיום רייר"), and 3×2 for 5 or 6;
  - the head stays one row.
- **In sight:** about 7–8 rows of the grid (a quick-pick tile counts as a row), so on the demo menu "הכי מוזמנים" and ראשונות without a scroll.
- **The order column:** the tools wrap to 3 rows at 320px. About 6 lines show above the pinned foot.
- **With the on-screen keyboard up** (one tap on the field; iPadOS opens it only for a touch):
  - the order column's height stops at the keyboard's top, read from the visual viewport as `useKeyboardLift` reads it (packages/ui/use-keyboard-lift.ts), so the send stays in view;
  - results show right under the field: about 4 rows in portrait and 2 in landscape.

### 1.3 Phone (reference 390×844; also check 375×667 and 430×932)

One screen for adding. The Segmented control (order-view.tsx:1208-1221) is gone. The screen marks itself with ImmersiveScreen (packages/ui/immersive-screen.tsx), so the tab bar steps aside as it does in a conversation.

```
┌──────────────────────────────────────┐
│ T  glass title bar (safe-top + 52)   │  floating
├──────────────────────────────────────┤
│ W  category words (44, opaque)       │  sticky
├──────────────────────────────────────┤
│  status cards (ready, asking, refused)│
│  again row (open place only, 72)     │
│  "most ordered"   ┌───────────────┐  │
│                   │ plain row 56+ │  │
│                   │ quick-pick row│  │
│                   │  [opt][opt]   │  │
│                   │  [opt][opt]   │  │
│                   └───────────────┘  │
│  section title ...                   │
│              ...scrolls...           │
│ ┌──────────────────────────────────┐ │
│ │ A  last line · note · allergy · −│ │  glass dock, floating
│ │ B  [ search field              ] │ │
│ │ C  [the order · 5][  send · 5  ] │ │
│ └──────────────────────────────────┘ │
└──────────────────────────────────────┘
```

**T, the title bar.** Glass, fixed, `safe-area-top` + 52px.
- At the start, the back link "השולחנות" (chevron and word, at least 44×44).
- Then "שולחן 6" (`text-md` 600), with its status under it (`text-sm ink-2`), as on the tablet.

**W, the category words.** Sticky under T, opaque `bg-bg`, 44px. They hide while a search is typed.

**The content.**
- `px-4` (16px gutters). The top padding is T plus W.
- The bottom padding is the dock's height plus 16px. `scroll-padding-bottom` is set to the same, so a focused row is never under the dock (WCAG 2.4.11).
- Section titles: `text-lg` 700. Each section is one MenuItemList card (`rounded-card`, hairlines between rows).
- **The status cards come first** (§2.1): the "מוכן להגשה" card, then today's asking and refused cards (order-view.tsx:1226-1240).
- **For a new takeaway,** the "לקריאה ללקוח" field (today in the order column) comes first.
- **A plain row** (MenuItemRow, packages/ui/menu-item-row.tsx:41-103, extended):
  - at least 56px tall;
  - the name (`text-md` 500, wraps) with the price under it;
  - at the end, once it is in the draft, a cluster in the Stepper's order: "−", then the count, then "+".
  - "−" is its own 44px button, laid above the row's add button. The count and "+" belong to the row's add button, which spans the whole row.
- **A quick-pick row:**
  - the head (at least 48px, a button): the name and price, and "כל הבחירות ›" at the end;
  - under it the option grid, inside the card's 16px padding: buttons at least 48px tall with an 8px gap, as on the tablet;
  - columns: 2 or 3 options in one row, 4 in 2×2, 5 or 6 in 3×2;
  - total height: about 116px with one row of options, about 172px with two.
- **Sheet and optional-only rows:** as plain, with their hint.
- **The again row:** as on the tablet, with cards of 156×72.

**The dock.** One glass panel, `rounded-sheet` (36px), fixed 8px from the sides and `safe-area-bottom` + 8px from the bottom, padding 8px, rows 8px apart. It replaces the FloatingAction send (order-view.tsx:1250-1254). FloatingDock (packages/ui/floating-dock.tsx) gains an `immersive` placement, since today it sits 88px up for the tab bar.
- **Row A, the last line** (only while the draft has lines; at least 52px):
  - At the start, a button: "‎2 × המבורגר · מדיום" (`text-base` 600, wraps). Under it: its note ("הערה: בלי בצל"), its allergy in `text-danger`, or the word "אחרונה".
  - At the end, "הערה" and "אלרגיה" (ghost buttons with words, 44px), then "−" (an IconButton named "אחד פחות: המבורגר").
  - The start button opens the line's tools (`aria-expanded`). Row A grows upward with the spring, at most 50dvh and scrolling inside. It holds:
    - the Stepper ("כמה: המבורגר");
    - its choice groups as option buttons: extras toggle, and the required one shows its pick pressed, where a tap changes this line;
    - "לחכות עם זה";
    - "הסרה" (a danger ghost button);
    - "סיום".
  - It closes on "סיום", on Escape, on another tap of the line, or on any tap on the menu (and that tap does what it always does).
- **Row B, the search:**
  - The field is 48px, `bg-surface`, `rounded-control`, with the icon, "חיפוש מנה", and "ניקוי החיפוש" (×, 44px) once something is typed.
  - It has `enterkeyhint="search"`.
- **Row C, the actions** (only while the draft has lines, or the place has an open order). It is hidden while the keyboard is up.
  - "ההזמנה · 5": a quiet DockButton with a list icon, `bg-[var(--glass-strong)]`. It opens the order view.
  - The main action: SendOrderButton, "שליחת ההזמנה · 5 מנות" with "מטבח · 4, בר · 1" under it. Off shift, "כניסה למשמרת".
  - At an open place with an empty draft, only "ההזמנה".
- **Heights:**
  - With a draft: about 184px plus the bottom safe area, which leaves about 475px of menu at 390×844, about 6 plain rows or 3 quick-pick rows.
  - With an empty draft: only Row B, about 64px, which leaves about 595px.
  - On 375×667, about 360px of menu (to check on a device).

**With the keyboard up** (a tap on the field):
- The dock rides on the keyboard (`useKeyboardLift`), with Row A over Row B.
- W hides, and the results fill the space between T and the dock: about 285px on 390×844, so 4 plain rows or 2 quick-pick rows. While there are few, they sit just above the dock (`justify-end`), close to the thumb.
- With the field focused and empty, "נוספו לאחרונה" lists up to 6 recent adds. With none, the menu stays.

**The order view.** "ההזמנה" opens it. It is today's order column, full screen:
- the draft card "לשליחה" with today's full DraftLineRow, every tool visible;
- the "אחר כך" block when lines are held;
- "מה שנשלח" and "ההזמנה כולה";
- a dock with Row C only: "חזרה לתפריט" (quiet) and the send.

No drag, swipe or long press on the phone. They would fight the menu's scroll, the sheets' grabber, the finger-follow of the tab bar (packages/ui/app-shell.tsx:266-290) and the iOS back swipe, and only one destination fits on the screen anyway.

### 1.4 Desktop (1280px and up, short)

Three columns, as today. The menu is narrower than on a tablet, because of the 17.5rem sidebar (app-shell.tsx:590) and PageBody's `max-w-7xl` and `xl:px-8`.
- The columns: FloorList at 11rem (today 13rem; one tap to the next table, order-view.tsx:1469-1536), the menu, and the order at 22rem (today 24rem), with a 24px gap.
- At 1440 that leaves about 520px of menu. The grid uses `minmax(9.5rem,1fr)`: 3 columns, and a quick-pick tile spans 2.
- With a mouse, a drag starts after 6px in any direction, with no hold.
- With the keyboard (§2.4), typing anywhere goes to the search, and Enter adds.

### 1.5 The clickable prototype (before any code)

- **The page.** One HTML page, with no repo change and no library. The data is §4 and the words are §3. The tokens and glass come from docs/design/target-prototype.html (`:root` and its dark values), so it looks like the approved target.
- **On a computer,** a frame switcher: phone 390×844, tablet landscape 1180×820, tablet portrait 820×1180, and phone 375×667. **On a real device,** the page fills the screen with no frame, as the target page does under 500px, so the real keyboard and touch are tested.
- **The scenes,** chosen from a menu in the corner:
  - שולחן 6 פנוי (a free table);
  - שולחן 6 עם טיוטה (a draft);
  - שולחן 4 פתוח (an open table);
  - חיפוש "המב";
  - נגמר באמצע (sold out meanwhile);
  - בלי חיבור (offline);
  - צפייה (viewing).
- **A tap counter** sits in a corner and is off by default. It counts taps since "התחלה" for the measurements in §2.13. It is not part of the design.
- **Comparison:** today's screen is on the twins at /design/order-taking/floor/order?place=table-6&state=service (free) and ?place=table-4&state=service (open).

## 2. Every interaction and its result

"Said" means said in the existing live region (order-view.tsx:1258-1260) or announced. Motion follows §5.

### 2.1 Opening a place

| Interaction | Result |
|---|---|
| A tile on the floor | The place's screen. On the phone it **always opens on the menu**: today a place with an order opens on "ההזמנה" (order-view.tsx:265-267), and that rule goes. |
| A place with something ready | A `bg-success-soft` card over the menu: "מוכן להגשה · מטבח" with "פתיחה" (44px). That opens the order view at "מה שנשלח" (phone); from tablet up, the column already shows it. |
| A round asking, or a refused send | Today's cards, over the menu (order-view.tsx:1226-1240). |
| Off shift | The send button reads "כניסה למשמרת" (order-view.tsx:1004-1011). Adding still works, as today. |
| Viewing as another role | Every tile, row and option is greyed, with today's "failed.viewOnly" line. Nothing adds or drags (picker.tsx:104-108). |

### 2.2 Adding

| Interaction | Result | Said |
|---|---|---|
| A tap on a plain dish | One more: `addToDraft` (order-screens.ts:62-87), which joins the plain line of the same dish. The count on the row or tile goes up. Row A (phone) or the newest line (tablet) shows it. | "נוסף לטיוטה: חומוס, 2 בטיוטה" (picker.added) |
| A tap on an option button | One of the dish with that pick: `addChoiceLine` (order-screens.ts:383-427) with quantity 1, or the number typed in the search (§2.4). Lines with the same picks merge, so "מדיום" tapped 3 times makes one line of 3. The option's count and the dish's count go up. Each tap adds; a button never changes an earlier line. | "נוסף לטיוטה: המבורגר · מדיום, 3 בטיוטה" |
| A tap on a quick-pick head ("כל הבחירות") | Today's ChoiceSheet in its "new" mode: required groups first (choice-sheet.tsx:154-156), extras, "כמה", "הוספה". For extras chosen up front, or a quantity. | as today |
| A tap on a sheet dish | Today's ChoiceSheet. | as today |
| A tap on an optional-only dish (סלט ירוק) | One plain line, at once. Its extras are on the newest line (tablet, Row 3) or in Row A's tools (phone). "פטה" is one tap on the tablet and two on the phone (open the line, "פטה"). | "נוסף לטיוטה: סלט ירוק" |
| A tap on an again card | Exactly that line, once: item, picks, note and allergy, all shown in words on the card. It joins only a line that matches exactly. If a pick's name no longer matches the menu, the sheet opens with what still matches. | "נוסף לטיוטה: …" |
| A tap on a recent add (search focused and empty) | That item with those picks; no note. | "נוסף לטיוטה: …" |
| An add that needs a 41st line | Nothing is added. A toast: "40 שורות בסבב אחד. שולחים, ומוסיפים בסבב הבא." (today nothing is said) | the toast |
| A line at 99 | Nothing more is added, as today. | |

**After every add:**
- On the phone, Row A shows the line that took it.
- On the tablet, that line becomes the newest, tinted, with "אחרונה". The column scrolls it into view if it is out of sight (instantly under reduced motion).
- Focus stays where it was, so a keyboard's Enter or Space adds again.

### 2.3 Quantity

| Interaction | Result |
|---|---|
| More taps on the same dish or option | One more each (above). |
| "−" on a plain row or tile | One fewer of that dish's plain line (new `takeOneOff`). At 1, the line goes with "הוסר מהטיוטה: חומוס · ביטול" (today's undo, order-view.tsx:569-579). |
| "−" in Row A (phone) | One fewer on the last line, the one any slip lands on, so a wrong pick is fixed in 1 tap. At 1, it is removed with "ביטול". Row A then shows the newest line left. |
| The Stepper on a line | As today (`changeDraftLine`, order-screens.ts:90-104), 1 to 99. |
| "כמה" in a ChoiceSheet | As today. |
| "3 חומ" typed in the search | Each tap on a result adds 3 until the search is cleared. The results' title says "כל הקשה מוסיפה 3". |

Quick-pick dishes have no "−" on the menu, since a dish can have several lines. Their slip is the last add: "−" in Row A on the phone, and the newest line's Stepper on the tablet.

### 2.4 Search

**Where it is:**
- On the phone, in the dock (Row B), where the thumb is.
- From tablet up, sticky at the top of the menu column.
- It is never scrolled away.

**As you type:**
- Results replace the menu at once: the same rows or tiles, with their option grids.
- The count is said 600ms after typing stops (`SEARCH_SAID_AFTER_MS`, orders/search-said.ts): "נמצאו 3 תוצאות".
- On the phone the category words hide.
- Sold-out and no-department dishes come last, greyed.

**What matches**, in the new pure `menuMatches(menu, query, favourites)` in packages/domain, with unit tests. No index and no server: at most 300 items, on the phone.
1. **Writing.** Both sides are read loosely with today's `looseHebrew`: no niqqud, final letters as the others, lower case (packages/domain/hebrew-search.ts:8-15).
   - The typed text is split at the same marks as names: spaces, dashes, quotes, geresh, gershayim. Today line 23 splits at spaces only, so a full "פוקאצ'ה" finds nothing.
   - The maqaf (U+05BE) is turned into a space before matching, in the search only. `looseHebrew` strips it today (line 11), and packages/domain/cities.ts also uses `looseHebrew`, so the function itself stays as it is.
2. **A leading number** (1 to 99, then a space) sets the quantity (§2.3).
3. **Ranks**, best first. Each typed word must start a word of the name, of the category, or of an option:
   - **R1:** the whole name starts with what was typed ("המב" → המבורגר).
   - **R2:** every typed word starts a word of the name ("הפוך" → קפה הפוך). A Hebrew prefix letter (ה, ו, ב, ל, מ) dropped from the start of a typed word of 3 or more letters also matches ("מבורגר" → המבורגר).
   - **R3, option words.** The name matches some typed words and the rest start an option of the dish; or the typed words match only options.
     - "שניצל צ'יפס" → שניצל with "צ'יפס" marked. "מדיום" → המבורגר and אנטריקוט.
     - The matching option buttons are marked: a 2px accent ring, weight 600, and "מתאים לחיפוש" for screen readers. When an option's whole name is exactly what was typed, only that one is marked, so "מדיום" marks מדיום and not מדיום רייר.
     - A sheet dish found by an option ("יין לבן") opens its sheet with that pick made.
   - **R4, category:** all of its dishes ("קינ" → every dessert).
   - Ties go to "הכי מוזמנים" first, then menu order. Within a rank, sold out comes last.
4. **"דומים", a loose second pass,** only when R1–R4 find nothing. It is shown under the title "דומים".
   - It compares skeletons: ו, י and א inside words are dropped (never the first letter), ט and ת count alike, כ and ק alike, ס and שׂ alike, and doubled letters count once.
   - A typed word of 4 or more letters may be one letter off (wrong, missing or extra) from the start of a name word, or from the whole name written without spaces.
   - Typed words of 3 or more letters also match inside a name word.
   - Examples: "שניצעל" → שניצל, "פוקצה" → פוקאצ'ה, "בורגר" → המבורגר.
5. **Not matched:** descriptions (too much noise) and other names or short codes, which would need a migration (§6).

**Picking a result.**
- The tap or option tap adds, as in §2.2.
- The field keeps the focus and the keyboard. Result buttons call `preventDefault()` on `pointerdown`, the Composer's own way (packages/ui/composer.tsx:538-539).
- What was typed becomes selected (`select()`), so another tap adds another, and the next letter starts the next search. Today the text stays and has to be cleared by hand (picker.tsx:53, 106-108).

**No results:**
- "אין מנה שמתחילה ב-{query}", then "מנסים מילה אחרת מהשם, או את שם הקטגוריה.", and "ניקוי החיפוש".
- With "דומים" results, the first line shows above them.
- No live region: the announcer says it once typing settles, as today.

**Recent.**
- With the field focused and empty: "נוספו לאחרונה", up to 6 distinct item-and-picks this person added on this phone in the last 16 hours. They are kept on the device beside the drafts (`OUTBOX_KEEP_MS`, packages/domain/orders-outbox.ts:29).
- With none, the menu stays.

**Clearing.**
- "ניקוי החיפוש" empties the field and keeps the focus. Escape does the same.
- On the phone, Enter (the keyboard's search key) closes the keyboard, unless exactly one dish was found or a name was typed in full: then Enter adds it.

**A hardware keyboard** (tablet or desktop):
- A letter typed while no field or sheet has the focus goes into the search.
- ↓ and ↑ move a highlight through the results, and Enter adds the highlighted one (the first by default).
- On a quick-pick dish with no option marked, Enter moves the focus to its first option. On a sheet dish, Enter opens the sheet.

### 2.5 Choices

- **On the menu:** option buttons for quick-pick dishes (above). No default option is stored or guessed: a doneness is asked, with one tap.
- **On a line:**
  - Tablet: Row 3 of the newest line.
  - Phone: Row A's tools.
  - Any line: "בחירות", which opens today's ChoiceSheet in edit mode (choice-sheet.tsx; `changeDraftChoices`, order-screens.ts:430).
  - Extras toggle at once (`toggleChoice`, order-screens.ts:249). A pick-one group behaves as a radio. The rules are as the sheet's (`waitingGroups`, `keepPicks`).
  - A change applies to the whole line. To make one of three different, tap the other option on the menu and use "−" on the first.
- **A menu sync while the line's tools are open** (every 15s): removed options are dropped, a sold-out dish greys, and "{name} כבר לא בתפריט." is said (choice.gone), as the sheet does today.

### 2.6 Note and allergy

| Interaction | Result |
|---|---|
| "הערה" (Row A, a line, the order view) | Today's NoteForm sheet (orders/draft-panel.tsx:234-333). The field takes the focus. **New: "הערות אחרונות"** above the field, up to 6 chips (most used first) of the notes this person wrote on this phone in the last 16 hours. A chip saves and closes at once; the toast says "ההערה נשמרה: סלט ירוק" with "ביטול". |
| "אלרגיה" | The same sheet with the allergy switch already on (draft-panel.tsx:166-170), and **"אלרגיות אחרונות"** chips. An allergy without its words is refused: "כותבים ממה להיזהר, כדי שמי שמכין יידע." (draft-panel.tsx:278-291). |
| Either, on a line of more than 1 | A Stepper, "לכמה מתוך 3", 1 to N, default all. Saving for fewer splits the line: the noted ones become a new line right after it (new `splitDraftLine`). An allergy on 1 of 3 hummus: "אלרגיה", "−", "−", the words, "שמירת ההערה". |
| "שמירת ההערה" | Saved, as today. The note shows in its warning box, the allergy in red with its word. |
| "הסרת ההערה" | As today, with its undo toast (toast.noteRemoved). |
| A tap on the dish after a note | A new plain line: a line with a note never takes more taps (order-screens.ts:53-55). The dish's count shows the total. |

### 2.7 Holding ("אחר כך")

| Interaction | Result |
|---|---|
| "לחכות עם זה" on a line | Held (`changeDraftLine` with held). It moves to the "אחר כך · יחכה לקריאה" block, which appears (180ms). The toast says "עבר לאחר כך: עוגת שוקולד חמה" with "ביטול". |
| "להחזיר לעכשיו" on a held line | Back to "עכשיו". The toast says "חזר לעכשיו: …" with "ביטול". The block goes when it empties. |
| A drag (tablet, §2.9) | The same results. |
| Send | Held lines go as held tickets, as today (roundLinesOf, order-screens.ts:487-499). "להוציא" in "מה שנשלח" fires them: 1 tap. The foot says "ועוד 2 יחכו לקריאה" before the send. |

There is no switch or lit zone that sends new dishes to "אחר כך": no modes.

### 2.8 Remove with undo

- **The trash on a line, "הסרה" in Row A's tools, or "−" at 1:** the line goes. StatusToast says "הוסר מהטיוטה: {name}" with "ביטול", which puts it back where it was (`putDraftLineBack`, order-screens.ts:121). Nothing asks first.
- **Undoing a quick-pick slip:** "−" in Row A, or the newest line's Stepper.

### 2.9 Drag (tablet and desktop only)

**Why only here.**
- Dropping a dish on the one draft can never beat a tap:
  - pointing is faster and has about a third of the errors of dragging (MacKenzie, Sellen & Buxton, CHI 1991);
  - finger drag-and-drop on tablets measured 12.6% errors (Cassidy, Read & MacKenzie, 2019).
- Drag earns its place only where one screen shows several destinations at once: "עכשיו" and "אחר כך".
- WCAG 2.2 SC 2.5.7 asks for a single-pointer way for every drag. The table in §5 lists them.

**What can be dragged, and where:**

| Source | Starts with | Targets | Tap path |
|---|---|---|---|
| A plain tile, a result tile, an again card | a **sideways** move toward the order column: at least 12px horizontally, more than 1.5× the vertical move, toward the inline end (left in Hebrew). No hold. A mouse starts after 6px in any direction. | the order column anywhere = "עכשיו" (a large, forgiving target); the "אחר כך" block or the foot's "אחר כך" half = held; a plain line of the same dish and picks = one more on it | tap the tile, then "לחכות עם זה" on the new line |
| An option button of a quick-pick tile | the same | the same, with that pick | tap the option, then "לחכות עם זה" |
| A quick-pick head or a sheet tile | the same | the sheet opens on the drop, and the line goes where it was dropped | tap, choose, then "לחכות עם זה" |
| A draft line | its grip (44×44, `touch-action: none`): starts after 4px, no hold | the other block, or the foot's other half | "לחכות עם זה" / "להחזיר לעכשיו" |

**Touch and scroll.**
- Tiles have `touch-action: pan-y`. A vertical move scrolls, as always.
- A finger released before any move is a tap, however slow, so a slow tap still adds.
- A move away from the order column is neither a drag nor a tap.
- This follows the tab bar's own sideways gesture under `pan-y` (packages/ui/app-shell.tsx:266-280, 353).

**Not draggable:**
- sold out, no department, viewing;
- a dish when the round already has 40 lines: its copy says "40 שורות בסבב אחד" and nothing accepts it.

**What moves:**
- The original tile stays in place at 40% opacity.
- A lifted copy (the tile's own surface with `shadow-float`, scale 1.04, no glass) follows the finger, 40px above it, so the finger doesn't hide it.
- On drag start, the targets show at once: the foot's two halves, the "אחר כך" block (if it was hidden, as an 88px target), and matching lines tinted.
- A target under the copy, or within 24px of it, lights up (`bg-accent-soft`, 150ms), and its words change:
  - "משחררים כאן · יוצא עכשיו";
  - "משחררים כאן · יחכה לקריאה";
  - "מוסיפים לשורה הזאת".
- Android only: `navigator.vibrate(10)` when entering a target. iOS Safari has no vibration.
- No auto-scroll is needed, because the foot's targets are always in view.

**Dropping:**
- **On a target:** the copy shrinks into the line (180ms), and the result is the same as the tap path. It is said as the tap's is, or as "נוסף לאחר כך: …".
- **On "אחר כך":** a new held line, or one more on a held plain line of the same dish and picks. This is the new `held` option on `addToDraft` and `addChoiceLine`.
- **Moving a line:** the toast offers "ביטול".
- **Anywhere else** (back over the menu, outside the window): nothing changes, and the copy springs back (200ms).
- **Cancelling:** Escape, a second finger, `pointercancel`, or the page going hidden cancels the drag.
- **A dish sold out during a drag** (the sync): the copy says "נגמר", no target accepts it, and on release "נגמר: {name}" is said.

There is no reordering of lines: it would need its own single-pointer way, for little value to the kitchen.

### 2.10 Sold out, no department, viewing

- **On the menu:** greyed with the word (never colour alone), and it can't be tapped or dragged. It stays in its place and keeps its size. In search it comes last.
- **"הכי מוזמנים"** keeps a dish that sold out, greyed, in its place for the business day. Today public.order_favourites drops it (`and i.available`) and every row below moves up.
- **A dish in the draft sells out** (the 15s sync, orders-provider.tsx:240-247):
  - its line gets the danger mark "נגמר" at once, not only after a refused send;
  - a line over the lines says "נגמר בינתיים: המבורגר. מסירים או מחליפים, ואז שולחים.";
  - the send still goes. If the server refuses, today's refusal marks the lines (refusalMark, order-screens.ts:169-176; draft-panel.tsx:115-119).
- **No department:** "אין מחלקה שמכינה אותה", as today.

### 2.11 Send

**1 tap, no confirmation:** today's `send()` (order-view.tsx:597-648) through the outbox. The toast says "ההזמנה של שולחן 6 נשלחה".

**On the phone, from the menu:**
- The screen stays on the menu. Today it switches to the order view (order-view.tsx:607).
- Row A and the send go, since the draft is empty.
- The focus moves to "ההזמנה" in the dock. Today it goes to "מה שנשלח" (order-view.tsx:640), which the menu view now hides.

**On the phone, from the order view:** it stays there, with the focus on "מה שנשלח".

**From tablet up:**
- The lines slide into "מה שנשלח" (200ms).
- The focus goes to the "מה שנשלח" heading.
- The foot hides until the next add.

**Offline:** the send is kept on the device and goes with the connection, with today's ConnectionNote and the "עוד לא נשלח. יישלח כשיהיה חיבור" state.

### 2.12 Offline

- **Works on the open screen:** the menu with every choice is in memory and in IndexedDB (orders-provider.tsx:80, 190, 428-443; orders-outbox.ts:143-163). So search, ranking, "דומים", quick picks, adds, notes, recents, holds, drag and send all work with no connection.
- **"הכי מוזמנים"** comes from the server page only (orders/place/[place]/page.tsx:30-34). In the real build it is kept with the menu on the phone for the business day. In the prototype's offline scene it shows the last copy.
- **"כבר הוזמן"** shows the order's last read.
- **Opening another place** with no connection probably still fails (public/sw.js has no fetch cache). This design doesn't change that, and it should be checked separately.

### 2.13 Tap counts, today → this design

Counted from the code on the 13-dish demo menu (app/design/order-taking/data.ts), not measured.
- The waiter starts on the floor and is on shift.
- The floor tile counts as 1 in tasks 1, 5 and the standard order.
- Typing is counted apart from taps.

| Task | Phone today | Phone new | Tablet today | Tablet new |
|---|---|---|---|---|
| 1. A plain dish (חומוס), free table | 2 | 2 | 2–3 | 2 |
| 1. Same, at a table with an order | 3 | 2 | 2–3 | 2 |
| 1. A dish not in "הכי מוזמנים" (מלבי) | 2 + a long scroll | 3 (a category word), or 2 + a scroll | 3 | 2–3 |
| 2. Three of a plain dish | 3 | 3 | 3 | 3 |
| 2. One tap too many, undone | 3 | 1 ("−") | 1 | 1 |
| 2. Three burgers, same doneness | 5, 1 sheet | 3 | 5, 1 sheet | 3 |
| 2. Three burgers, three donenesses | 9, 3 sheets | 3 | 9, 3 sheets | 3 |
| 3. Burger מדיום + גבינה | 4, 1 sheet | 3 (מדיום, the line in Row A, גבינה) | 4, 1 sheet | 2 (מדיום, גבינה on the newest line) |
| 3. סלט ירוק + פטה | 6 | 3 | 4 | 2 |
| 4. Note on the dish just added | 3 + typing, +1 back | 2 + typing, or 2 with a recent note | 2 + typing | 2 + typing, or 2 |
| 4. Note on an older line | 3 + typing, +1 back | 3 + typing, +1 back (unchanged) | 2 + typing | 2 + typing (every line keeps "הערה") |
| 4. Allergy on 1 of 3 חומוס | about 8 + typing | 4 + typing (last line) | about 6 + typing | 4 + typing |
| 5. Five dishes (חומוס, פוקאצ'ה, שניצל + צ'יפס, המבורגר + מדיום, פסטה), free table | 10 + a scroll, 2 sheets; 11 with send | 7, no sheet; 8 with send | 11, 2 sheets; 12 with send | 6–7, no sheet; 7–8 with send |
| 5. The same five by search | about 15 + clearing each time + about 14 letters, 2 sheets | 7 + about 14 letters; 8 with send | the same | 7 + letters (with a hardware keyboard: 1 + letters and Enter) |
| 6. Send | 1 | 1 | 1 (sometimes a scroll first) | 1, always in view |
| 6. Next table | 2 | 2 | 2 (desktop 1) | 2 (desktop 1) |
| 7. Find by name | 2 + 2–3 letters (scroll up, clear first) | 2 + letters; each next search 1 + letters | 2 + letters | 2 + letters; hardware keyboard: letters + Enter |
| 7. A typo ("שניצעל") | nothing found | found under "דומים" | nothing | found |
| 2 more beers like before, open table | 7 | 4 (tile, the again card twice, send) | 6 | 4 |
| Two desserts for later (tablet) | — | — | 4 | 4 taps, or 2 drags |

**The standard order** (2 beers שליש, a burger מדיום, a green salad "בלי בצל", send):
- Phone: 13 taps + typing and 3 sheets today, against 8 taps + typing and no sheet. Or 8 with no typing from a recent note: tile, שליש, שליש, מדיום, סלט ירוק, הערה, then שמירה or a chip, then send.
- Tablet: 12 + typing today, against 8.

**What the counts don't show:**
- the phone never changes view to add, note or undo;
- no sheet opens for a single choice;
- the search never needs scrolling to or clearing;
- the send is never below the fold.

**To measure in the prototype**, with Orel and 2–3 staff, at 390, 375, 820, 1180 and 1440:
- the tasks above and the standard order, against today's twin;
- taps (the counter), time, and wrong lines (each "−" or "ביטול" after a slip);
- for the tablet, taps against drags.
- The quick picks pass only if wrong donenesses stay rare. That is the main risk of adding on the first touch.

## 3. The words

- **Keys.** They are under `app.orders` in messages/he.json, with their twins in messages/en.json.
- **"Restaurant".** That column is the restaurant's and the café's own sentence ("מנה", "שולחן"), where it differs. The prototype and the twin show it, as RestaurantWords does (app/design/order-taking/restaurant-words.tsx, from `restaurantWording` in data.ts:752). In the real build those sentences go into public.template_wording, as in 20261123000100_order_taking_choices.sql §3.
- **Style.** No exclamation marks. Counts use ICU plurals, and times and numbers go in `<ltr>`.

### 3.1 Words kept as they are

| Key | Hebrew | Restaurant | English |
|---|---|---|---|
| order.floorList | המקומות | השולחנות | The tables |
| order.noPlace.back | חזרה למקומות | חזרה לשולחנות | Back to the tables |
| order.free | פנוי · בוחרים פריטים ושולחים | פנוי · בוחרים מנות ושולחים | Free · choose items and send |
| order.openedAt | נפתח ב-<ltr>{time}</ltr> | | Opened at <ltr>{time}</ltr> |
| order.opened | נפתח ב-<ltr>{time}</ltr> · {name} | | Opened at <ltr>{time}</ltr> · {name} |
| order.view.order | ההזמנה | | The order |
| order.actions.title | ההזמנה כולה | | (as en.json) |
| order.label | לקריאה ללקוח | | To call the customer |
| picker.search | חיפוש בתפריט | | Search the menu |
| picker.searchPlaceholder | חיפוש פריט | חיפוש מנה | Search for an item |
| picker.nothingFound | אין פריט שמתחיל ב-{query} | אין מנה שמתחילה ב-{query} | No item starts with {query} |
| picker.foundCount | {count, plural, one {נמצאה תוצאה אחת} other {נמצאו # תוצאות}} | | {count, plural, one {1 result found} other {# results found}} |
| picker.most | הכי מוזמנים | | Ordered most |
| picker.categories | קטגוריות | | Categories |
| picker.soldOut | נגמר | | Sold out |
| picker.noRoute | אין מחלקה שמכינה אותו | אין מחלקה שמכינה אותה | No department prepares it |
| picker.inDraft | בטיוטה | | in the draft |
| picker.added | {count, plural, one {נוסף לטיוטה: {name}} other {נוסף לטיוטה: {name}, # בטיוטה}} | | (as en.json) |
| choice.rule.one | חובה לבחור אחת | | Choose one |
| choice.qty | כמה | | How many |
| choice.add | {count, plural, one {הוספה} other {הוספה של #}} | | {count, plural, one {Add it} other {Add #}} |
| choice.close | סגירה | | Close |
| choice.gone | {name} כבר לא בתפריט. | | {name} is no longer on the menu. |
| draft.title | לשליחה | | To send |
| draft.goes | לאן זה הולך: {routes} | | Where it goes: {routes} |
| draft.qty / less / more | כמה: {name} / אחד פחות: {name} / אחד יותר: {name} | | How many: {name} / One less: {name} / One more: {name} |
| draft.note / allergy / hold | הערה / אלרגיה / לחכות עם זה | | Note / Allergy / Hold this |
| draft.choices | בחירות | | Choices |
| draft.heldBadge | יחכה לקריאה | | Will wait to be called |
| draft.remove | הסרה מהטיוטה: {name} | | Remove from the draft: {name} |
| note.title | הערה · {name} | | Note · {name} |
| note.save / remove | שמירת ההערה / הסרת ההערה | | Save the note / Remove the note |
| note.allergyMissing | כותבים ממה להיזהר, כדי שמי שמכין יידע. | | Write what to avoid, so whoever prepares it knows. |
| send.label | שליחת ההזמנה | | Send the order |
| send.count | {count, plural, one {פריט אחד} two {שני פריטים} other {# פריטים}} | {count, plural, one {מנה אחת} two {שתי מנות} other {# מנות}} | {count, plural, one {1 item} other {# items}} |
| send.route | {department} · {count} | | {department} · {count} |
| send.clockIn | כניסה למשמרת | | (as en.json) |
| rounds.title | מה שנשלח | | What was sent |
| rounds.fire | להוציא | | Fire |
| ticketState.ready | מוכן · {department} | | Ready · {department} |
| ticketState.notSent | עוד לא נשלח. יישלח כשיהיה חיבור | | (as en.json) |
| toast.undo / open | ביטול / פתיחה | | Undo / Open |
| toast.sent | ההזמנה של {place} נשלחה | | (as en.json) |
| toast.removed | הוסר מהטיוטה: {name} | | (as en.json) |
| menu.soldOutFor | נגמר: {name} | | (as en.json) |
| line.qtyName | <ltr>{qty}</ltr> × {name} | | <ltr>{qty}</ltr> × {name} |
| line.note / allergy | הערה: {note} / אלרגיה: {note} | | Note: {note} / Allergy: {allergy} |

### 3.2 New words

| Key | Hebrew | Restaurant | English |
|---|---|---|---|
| picker.allChoices | כל הבחירות | | All choices |
| picker.allChoicesFor (screen reader) | כל הבחירות: {name} | | All choices: {name} |
| picker.pickAdd (screen reader, an option button) | {option}, {name}: הוספה | | {option}, {name}: add |
| picker.pickGroup (screen reader, the options' group) | {group}, {name} | | {group}, {name} |
| picker.chooseGroups (sheet dish hint) | בוחרים {groups} | | Choose {groups} |
| picker.extras (optional-only hint) | אפשר תוספות | | Extras can be added |
| picker.again (section) | כבר הוזמן כאן | | Ordered here already |
| picker.againAdd (screen reader, a card) | להוסיף שוב: {name} | | Add again: {name} |
| picker.recent (search, empty and focused) | נוספו לאחרונה | | Added lately |
| picker.near (loose results) | דומים | | Close matches |
| picker.nothingHint | מנסים מילה אחרת מהשם, או את שם הקטגוריה. | | Try another word of its name, or its category. |
| picker.clear | ניקוי החיפוש | | Clear the search |
| picker.qtyNext | {count, plural, other {כל הקשה מוסיפה #}} | | {count, plural, other {Each tap adds #}} |
| picker.matches (screen reader, a marked option) | מתאים לחיפוש | | Matches the search |
| picker.full (toast) | 40 שורות בסבב אחד. שולחים, ומוסיפים בסבב הבא. | | 40 lines in one round. Send, then add in the next round. |
| picker.readyCard | מוכן להגשה · {departments} | | Ready to serve · {departments} |
| dock.order | {count, plural, =0 {ההזמנה} other {ההזמנה · #}} | | {count, plural, =0 {The order} other {The order · #}} |
| dock.openLine (screen reader, Row A) | פתיחת השורה: {name} | | Open the line: {name} |
| dock.done | סיום | | Done |
| dock.backToMenu | חזרה לתפריט | | Back to the menu |
| draft.latest (badge) | אחרונה | | Latest |
| draft.now (block) | עכשיו | | Now |
| draft.later (block) | אחר כך · יחכה לקריאה | | Later · will wait to be called |
| draft.unhold | להחזיר לעכשיו | | Back to now |
| draft.emptyHere (tablet, empty draft) | עוד לא נבחרו פריטים. מקישים על פריט, והוא נוחת כאן. | עוד לא נבחרו מנות. מקישים על מנה, והיא נוחתת כאן. | Nothing chosen yet. Tap an item and it lands here. |
| draft.heldMore (under the send) | {count, plural, one {ועוד פריט אחד יחכה לקריאה} other {ועוד # יחכו לקריאה}} | {count, plural, one {ועוד מנה אחת תחכה לקריאה} other {ועוד # יחכו לקריאה}} | {count, plural, one {And 1 more will wait to be called} other {And # more will wait to be called}} |
| draft.soldOutMeanwhile | נגמר בינתיים: {names}. מסירים או מחליפים, ואז שולחים. | | Sold out meanwhile: {names}. Remove or replace them, then send. |
| draft.grip (mouse tooltip) | גוררים בין עכשיו לאחר כך | | Drag between now and later |
| note.forHowMany | לכמה מתוך {count} | | For how many of the {count} |
| note.recent | הערות אחרונות | | Recent notes |
| note.recentAllergies | אלרגיות אחרונות | | Recent allergies |
| toast.noteSaved | ההערה נשמרה: {name} | | Note saved: {name} |
| toast.movedLater | עבר לאחר כך: {name} | | Moved to later: {name} |
| toast.movedNow | חזר לעכשיו: {name} | | Back to now: {name} |
| toast.addedLater (said) | נוסף לאחר כך: {name} | | Added for later: {name} |
| drag.now | משחררים כאן · יוצא עכשיו | | Release here · goes now |
| drag.later | משחררים כאן · יחכה לקריאה | | Release here · will wait to be called |
| drag.toLine | מוסיפים לשורה הזאת | | Adds to this line |
| drag.laterEmpty | גוררים לכאן מה שיחכה, או מקישים "לחכות עם זה" בשורה שלו | | Drag here what should wait, or tap "Hold this" on its line |
| design.orderTaking.screens.quick* (link labels on /design/order-taking) | הוספה מהירה · שולחן פנוי / · טיוטה / · שולחן פתוח / · חיפוש / · נגמר באמצע / · בלי חיבור | | Fast adding · free table / · draft / · open table / · search / · sold out meanwhile / · offline |

**What a tile says to a screen reader:**
- a plain tile: "{name}, {price}", with "2 בטיוטה" and its hint as its description;
- an option button: "מדיום, המבורגר: הוספה", with "2 בטיוטה" as its description.

## 4. Sample menu data for the prototype

An invented Israeli restaurant. No real restaurant, product or brand.
- The shape is the twin's (app/design/order-taking/model.ts): prices in whole agorot with VAT, groups with min and max.
- It adds an optional `department` on an item, because the real MenuItem has one and the twin's only has its category's.
- It has 6 categories and 42 dishes:
  - 14 quick-pick dishes, one of them sold out;
  - 3 sheet dishes;
  - 3 optional-only dishes;
  - 3 dishes sold out;
  - 1 dish with no department.
- In the real twin it would be `&menu=large`, a file such as app/design/order-taking/data-large.ts, listed in tooling/hebrew-literals.ts as mock data (§6).

```ts
const one = (id: string, name: string, options: ChoiceOption[]): ChoiceGroup =>
  ({ id, name, min: 1, max: 1, options });
const upTo = (max: number, id: string, name: string, options: ChoiceOption[]): ChoiceGroup =>
  ({ id, name, min: 0, max, options });
const pick = (min: number, max: number, id: string, name: string, options: ChoiceOption[]): ChoiceGroup =>
  ({ id, name, min, max, options });
const o = (id: string, name: string, price = 0): ChoiceOption => ({ id, name, price });

export const largeDepartments = [
  { key: "kitchen", name: "מטבח" },
  { key: "bar", name: "בר" },
  // "pastry" (קונדיטוריה) was removed earlier: a dish still sent there has no department.
];

export const largeCategories = [
  { id: "breads",   name: "לחם ומטבלים",        department: "kitchen" },
  { id: "starters", name: "ראשונות וסלטים",     department: "kitchen" },
  { id: "mains",    name: "עיקריות",            department: "kitchen" },
  { id: "desserts", name: "קינוחים",            department: "kitchen" },
  { id: "soft",     name: "שתייה קלה וחמה",     department: "bar" },
  { id: "alcohol",  name: "בירה, יין ואלכוהול", department: "bar" },
];

export const largeItems = [
  // לחם ומטבלים
  { id: "bread",     categoryId: "breads", name: "לחם הבית",   price: 1800, groups: [] },
  { id: "focaccia",  categoryId: "breads", name: "פוקאצ'ה",     price: 2800, groups: [] },
  { id: "hummus",    categoryId: "breads", name: "חומוס",       price: 3200, groups: [] },
  { id: "matbucha",  categoryId: "breads", name: "מטבוחה",      price: 2200, groups: [] },
  { id: "labane",    categoryId: "breads", name: "לבנה וזעתר", price: 2600, groups: [] },
  { id: "spreads",   categoryId: "breads", name: "מגש מטבלים", price: 4600, groups: [   // sheet: pick 3
      pick(3, 3, "spreads", "מטבלים", [o("s-hummus", "חומוס"), o("s-matbucha", "מטבוחה"),
        o("s-labane", "לבנה"), o("s-tahini", "טחינה"), o("s-eggplant", "חציל שרוף"), o("s-beet", "סלק")]) ] },

  // ראשונות וסלטים
  { id: "salad",     categoryId: "starters", name: "סלט ירוק",     price: 3600, groups: [   // optional only
      upTo(2, "extras", "תוספות", [o("feta", "פטה", 600), o("egg", "ביצה קשה", 500), o("avocado", "אבוקדו", 800)]) ] },
  { id: "israeli",   categoryId: "starters", name: "סלט ישראלי",   price: 3200, groups: [   // optional only
      upTo(1, "dressing", "רוטב", [o("tahini", "טחינה"), o("oil-lemon", "שמן זית ולימון")]) ] },
  { id: "eggplant",  categoryId: "starters", name: "חציל שרוף",    price: 3800, groups: [] },
  { id: "cigars",    categoryId: "starters", name: "סיגרים מרוקאים", price: 4200, groups: [] },
  { id: "mushrooms", categoryId: "starters", name: "פטריות על הגריל", price: 3900, groups: [] },
  { id: "liver",     categoryId: "starters", name: "כבד עוף על פירה", price: 4400, groups: [] },
  { id: "beet",      categoryId: "starters", name: "קרפצ'יו סלק",   price: 3600, groups: [] },
  { id: "soup",      categoryId: "starters", name: "מרק עדשים",     price: 3400, groups: [] },

  // עיקריות
  { id: "schnitzel", categoryId: "mains", name: "שניצל", price: 6200, groups: [   // quick pick, 4
      one("side", "תוספת", [o("fries", "צ'יפס"), o("mash", "פירה"), o("rice", "אורז"), o("side-salad", "סלט")]) ] },
  { id: "burger",    categoryId: "mains", name: "המבורגר", price: 6800, groups: [   // quick pick, 4, plus extras
      one("doneness", "מידת עשייה", [o("mr", "מדיום רייר"), o("m", "מדיום"), o("mw", "מדיום וול"), o("wd", "וול דאן")]),
      upTo(3, "extras", "תוספות", [o("cheddar", "גבינת צ'דר", 600), o("egg", "ביצת עין", 600), o("b-mush", "פטריות", 500)]) ] },
  { id: "entrecote", categoryId: "mains", name: "אנטריקוט 300 גרם", price: 12800, groups: [   // quick pick, 5 (3×2)
      one("doneness", "מידת עשייה", [o("r", "רייר"), o("mr", "מדיום רייר"), o("m", "מדיום"), o("mw", "מדיום וול"), o("wd", "וול דאן")]),
      upTo(1, "side", "תוספת", [o("e-fries", "צ'יפס"), o("e-mash", "פירה"), o("e-veg", "ירקות קלויים", 600)]) ] },
  { id: "pargiyot",  categoryId: "mains", name: "פרגיות על האש", price: 7400, groups: [   // quick pick, 3
      one("side", "תוספת", [o("p-fries", "צ'יפס"), o("p-rice", "אורז"), o("p-veg", "ירקות קלויים")]) ] },
  { id: "pasta",     categoryId: "mains", name: "פסטה ברוטב עגבניות", price: 5600, groups: [   // quick pick, 3, plus extras
      one("shape", "סוג פסטה", [o("penne", "פנה"), o("spaghetti", "ספגטי"), o("gnocchi", "ניוקי", 600)]),
      upTo(2, "extras", "תוספות", [o("parmesan", "פרמזן", 400), o("pa-mush", "פטריות", 500)]) ] },
  { id: "fish",      categoryId: "mains", name: "דג היום",       price: 8400, groups: [] },   // sold out
  { id: "moussaka",  categoryId: "mains", name: "מוסקה",         price: 6400, groups: [] },
  { id: "risotto",   categoryId: "mains", name: "ריזוטו פטריות", price: 6600, groups: [] },
  { id: "kids",      categoryId: "mains", name: "ארוחת ילדים",   price: 4800, groups: [   // sheet: two required groups
      one("kid-main", "מנה", [o("nuggets", "שניצלונים"), o("mini-burger", "המבורגר קטן"), o("kid-pasta", "פסטה")]),
      one("kid-drink", "שתייה", [o("oj", "מיץ תפוזים"), o("k-lemonade", "לימונדה"), o("k-water", "מים")]) ] },

  // קינוחים
  { id: "malabi",     categoryId: "desserts", name: "מלבי",           price: 2600, groups: [] },
  { id: "cake",       categoryId: "desserts", name: "עוגת שוקולד חמה", price: 3400, groups: [   // optional only
      upTo(1, "on-side", "בצד", [o("vanilla", "כדור גלידת וניל", 800)]) ] },
  { id: "souffle",    categoryId: "desserts", name: "סופלה שוקולד",   price: 3800, groups: [] },   // sold out
  { id: "cheesecake", categoryId: "desserts", name: "עוגת גבינה",     price: 3600, groups: [], department: "pastry" },   // no department
  { id: "icecream",   categoryId: "desserts", name: "גלידה",          price: 2400, groups: [   // quick pick, 3
      one("flavour", "טעם", [o("ic-vanilla", "וניל"), o("ic-chocolate", "שוקולד"), o("ic-pistachio", "פיסטוק")]) ] },
  { id: "brulee",     categoryId: "desserts", name: "קרם ברולה",      price: 3200, groups: [] },

  // שתייה קלה וחמה
  { id: "lemonade", categoryId: "soft", name: "לימונדה",          price: 1600, groups: [] },
  { id: "water",    categoryId: "soft", name: "מים מינרליים",     price: 1200, groups: [] },
  { id: "soda",     categoryId: "soft", name: "משקה מוגז",        price: 1400, groups: [   // quick pick, 4
      one("kind", "סוג", [o("cola", "קולה"), o("diet", "קולה דיאט"), o("soda-water", "סודה"), o("tonic", "טוניק")]) ] },
  { id: "juice",    categoryId: "soft", name: "מיץ תפוזים סחוט", price: 1800, groups: [   // quick pick, 2
      one("size", "גודל", [o("glass", "כוס"), o("jug", "קנקן", 1800)]) ] },
  { id: "espresso", categoryId: "soft", name: "אספרסו",           price: 1000, groups: [   // quick pick, 2
      one("size", "גודל", [o("short", "קצר"), o("double", "כפול", 400)]) ] },
  { id: "coffee",   categoryId: "soft", name: "קפה הפוך",         price: 1400, groups: [   // quick pick, 2, plus milk
      one("size", "גודל", [o("small", "קטן"), o("large", "גדול", 400)]),
      upTo(1, "milk", "חלב", [o("soy", "סויה", 200), o("oat", "שיבולת שועל", 200), o("lactose-free", "נטול לקטוז")]) ] },
  { id: "tea",      categoryId: "soft", name: "תה",               price: 1200, groups: [   // quick pick, 3
      one("kind", "סוג", [o("mint", "נענע"), o("green", "ירוק"), o("chamomile", "קמומיל")]) ] },

  // בירה, יין ואלכוהול
  { id: "lager",   categoryId: "alcohol", name: "בירה לאגר מהחבית", price: 2800, groups: [   // quick pick, 2
      one("size", "גודל", [o("third", "שליש"), o("half", "חצי ליטר", 800)]) ] },
  { id: "wheat",   categoryId: "alcohol", name: "בירה חיטה מהחבית", price: 3200, groups: [   // quick pick, sold out
      one("size", "גודל", [o("w-third", "שליש"), o("w-half", "חצי ליטר", 800)]) ] },
  { id: "bottle",  categoryId: "alcohol", name: "בירה בבקבוק",      price: 2600, groups: [] },
  { id: "wine",    categoryId: "alcohol", name: "יין הבית",         price: 3400, groups: [   // sheet: two required groups
      one("colour", "צבע", [o("red", "אדום"), o("white", "לבן"), o("rose", "רוזה")]),
      one("amount", "כמות", [o("wine-glass", "כוס"), o("wine-bottle", "בקבוק", 9000)]) ] },
  { id: "arak",    categoryId: "alcohol", name: "עראק",             price: 1800, groups: [] },
  { id: "sangria", categoryId: "alcohol", name: "סנגריה",           price: 3600, groups: [   // quick pick, 2
      one("size", "גודל", [o("s-glass", "כוס"), o("s-jug", "קנקן", 6000)]) ] },
];

export const largeSoldOut = ["fish", "souffle", "wheat"];

/** The 8 ordered most, fixed for the business day. */
export const largeMostOrdered = ["schnitzel", "burger", "lager", "lemonade", "coffee", "hummus", "focaccia", "salad"];

export const largeTables = 12; // table-1 to table-12, names "1" to "12"

/** Thursday 19.11.2026, 20:42, as the twin's clock starts (DEMO_START). People are the twin's: שירן, יואב, מאיה, נועה. */
export const largeOrders = [
  {
    // Table 4: four guests, one round of 2 lines.
    id: "order-4", placeId: "table-4", openedBy: "yoav", openedAt: "20:14",
    rounds: [{ id: "round-4a", at: "20:16", by: "yoav", tickets: [
      { department: "bar", held: false, state: "served",
        lines: [{ itemId: "lager", qty: 2, choices: ["שליש"], note: null, allergy: null }] },
      { department: "kitchen", held: false, state: "new", seen: true,   // "על המסך · מטבח"
        lines: [{ itemId: "salad", qty: 1, choices: ["פטה"], note: null, allergy: "אגוזים" }] },
    ] }],
  },
  // To keep the floor alive: table 2 all served, table 7 with the bar's drinks ready.
  { id: "order-2", placeId: "table-2", openedBy: "maya", openedAt: "20:05",
    rounds: [{ id: "round-2a", at: "20:07", by: "maya", tickets: [
      { department: "kitchen", state: "served", lines: [{ itemId: "hummus", qty: 1 }, { itemId: "focaccia", qty: 1 }] } ] }] },
  { id: "order-7", placeId: "table-7", openedBy: "shiran", openedAt: "20:33",
    rounds: [{ id: "round-7a", at: "20:35", by: "shiran", tickets: [
      { department: "bar", state: "ready", lines: [{ itemId: "lemonade", qty: 2 }, { itemId: "coffee", qty: 1, choices: ["גדול"] }] } ] }] },
];

/** `&state=draft` at table 6 (the draft's DraftLine shape, @domain/order-screens). */
export const largeDraftTable6 = [
  { id: "d1", item: "hummus", quantity: 1, note: null, allergy: false, held: false, choices: [] },
  { id: "d2", item: "burger", quantity: 2, note: null, allergy: false, held: false,
    choices: [{ group: "doneness", option: "m" }] },
  { id: "d3", item: "salad",  quantity: 1, note: "רוטב בצד", allergy: false, held: false,
    choices: [{ group: "extras", option: "feta" }] },
  { id: "d4", item: "cake",   quantity: 2, note: null, allergy: false, held: true, choices: [] },
];

/** What this phone remembers (16 hours): notes, allergies, recent adds. */
export const largeRecentNotes = ["בלי בצל", "רוטב בצד", "בלי חריף", "חריף בצד", "בלי שום"];
export const largeRecentAllergies = ["אגוזים", "בוטנים", "גלוטן", "שומשום"];
export const largeRecentAdds = [
  { item: "burger", choices: [{ group: "doneness", option: "m" }] },
  { item: "lager",  choices: [{ group: "size", option: "third" }] },
  { item: "hummus", choices: [] },
  { item: "coffee", choices: [{ group: "size", option: "large" }] },
  { item: "lemonade", choices: [] },
  { item: "schnitzel", choices: [{ group: "side", option: "fries" }] },
];
```

**What the prototype's scenes use:**
- **"נגמר באמצע":** at table 6 with the draft above, המבורגר sells out 5 seconds after the screen opens.
- **"חיפוש":** the field holds "המב".
- **"צפייה":** the same as a free table, everything greyed.

## 5. Accessibility

**WCAG 2.5.7: every drag has a single-pointer way.**

| Drag | The same without dragging |
|---|---|
| A tile, option, card or result into the order | a tap on it |
| A tile or option to "אחר כך" | a tap, then "לחכות עם זה" on the new line |
| A tile onto a matching line (+1) | a tap (it joins), or "+" on the line's Stepper |
| A line to "אחר כך" / back | "לחכות עם זה" / "להחזיר לעכשיו" |

**No other gestures.** Nothing is done only by a long press or a swipe, which keeps the draft's promise of no long press (draft-panel.tsx:41-42). iOS's own press menu is turned off on tiles (`-webkit-touch-callout: none`, `user-select: none`), so a long press is just a slow tap.

**Screen readers.**
- The drag isn't exposed: the grip is `aria-hidden` and not focusable, and the buttons are the path.
- A plain tile or row is a button named "{name}, {price}", with "{n} בטיוטה" and its hint as its description.
- A quick-pick dish is a group named "{group}, {name}". Its head is "כל הבחירות: {name}" (`aria-haspopup="dialog"`). Each option is "{option}, {name}: הוספה" with its count, and is not `aria-pressed`, because it acts.
- On a line, the required option shows its pick with `aria-pressed`, and extras are toggles.
- Arrow keys never pick, so moving through options can't add a wrong doneness.
- Every add, drop and move is said in the live region (order-view.tsx:1258-1260): "נוסף לטיוטה: המבורגר · מדיום, 2 בטיוטה", "נוסף לאחר כך: …", "עבר לאחר כך: …".
- Search counts are said after 600ms, as today. No live region repeats them.
- Results come in reading order, the same order as on screen.
- Row A is a disclosure (`aria-expanded`), with its tools right after it in the reading order.
- Sheets keep today's focus handling: in on open, back to the opener on close.

**Focus.**
- After an add, the focus stays on what was pressed.
- After a send: the dock's "ההזמנה" on the phone menu, and the "מה שנשלח" heading elsewhere.
- Escape closes Row A's tools and returns the focus to the line.
- `scroll-padding` keeps a focused row out from under the sticky header and the dock (WCAG 2.4.11).

**Keyboard:** Tab and Enter or Space add. The search shortcuts are in §2.4. Escape clears the search, closes the tools or cancels a drag.

**Targets:** tiles at least 96px tall, rows 56px, option buttons 48px with 8px between them, and everything else at least 44px (the "−", the grip, the words, the chips). The drop targets are larger than they look, with a 24px margin.

**Nothing timed** except the existing undo toast. Row A changes only with the next add.

**Colour is never alone.** "נגמר", "אחרונה", "אלרגיה" and the drop words are written. The allergy also has its icon.

**Reduced motion.**
- Off: the badge pop, the name's flight to Row A, the line's tint fade, the column's smooth scroll, the lift and scale, the shrink on a drop, and the spring back.
- Counts change in place.
- The dragged copy still follows the finger (direct manipulation) and vanishes on release.
- Animations run in JS check `matchMedia("(prefers-reduced-motion: reduce)")`, because globals.css stops only CSS animations and transitions.

**Reduced transparency and more contrast:** the glass turns opaque, as it does today.

**Text size and language:**
- Everything wraps and grows. The option grids take more rows at larger text.
- Hebrew first and RTL: logical utilities only, chevrons mirrored (`rtl:-scale-x-100`), and prices, quantities and times in `<ltr>`.
- The English twin draws the same screens left to right.

## 6. What it would take in the real code

**What it touches:** no database table, no RLS, nothing in the send, the kitchen or the till. The only migration in the real build is words, for the restaurant's and the café's sentences. No new npm package.

### Drag needs no library

- Pointer events with `setPointerCapture` cover finger, pen and mouse. The app already drags this way twice: the sheet's grabber (packages/ui/sheet.tsx:113-121, 196) and the tab bar's finger-follow (packages/ui/app-shell.tsx:266-290).
- What a library mainly adds is not needed here:
  - sortable lists and collision strategies: lines aren't reordered;
  - keyboard and screen-reader drag: here the buttons are that path, by design;
  - a touch sensor built around a hold delay: here a drag starts with a sideways move, with no hold.
- A library would also put a few tens of kilobytes on the waiter's phone, on a screen where Orel counts speed as a feature.
- The hook is about 250 lines: `useDragToTarget` in packages/ui. Its decisions (the start rule, hit-testing with the 24px margin, cancelling) are pure functions with unit tests, as packages/ui/sheet.test.ts does for the sheet.

### Files

**packages/domain, pure, each with unit tests:**
- `menu-search.ts`: `menuMatches` (ranks R1–R4, the "דומים" pass, the leading quantity), plus the two fixes in `nameMatches` (the typed text split like names, the maqaf as a space in the search only; cities.ts untouched).
- `order-quick.ts`:
  - `quickPicks(item)`;
  - `takeOneOff(lines, item)`;
  - `splitDraftLine(lines, id, count, change)`;
  - `againLines(order, menu)`: sent lines to distinct adds, choice names mapped back to option ids;
  - the newest-line rule.
- `order-screens.ts`: a `{ held }` option on `addToDraft` and `addChoiceLine`, where a held plain line takes more of the same held add.
- `recent-picks.ts`: recent notes, allergies and adds (add, rank by use, expire after `OUTBOX_KEEP_MS`).
- About 450 lines, and about 550 of tests.

**packages/ui, each on /design in the same change:**
- **The menu:**
  - `menu-tile.tsx` (MenuTile and MenuTileGrid);
  - `quick-picks.tsx` (the option grid, also used on lines);
  - `menu-item-row.tsx` (quick picks and "−");
  - `category-words.tsx` (the strip with its scroll mark);
  - `again-strip.tsx`.
- **The order:**
  - `order-dock.tsx` (rows A, B and C, and FloatingDock's `immersive` placement);
  - `order-draft.tsx` (DraftLineRow `compact`, `latest`, the grip and Row 3, plus the order blocks and drop targets);
  - `recent-chips.tsx`;
  - `use-drag-to-target.ts`.
- About 1,300 lines, with about 300 in the gallery.

**app:**
- `orders/quick-view.tsx` (QuickOrderView: the menu, the dock or the column, the order view on the phone) and `orders/quick-picker.tsx`.
- Changes to:
  - `orders/draft-panel.tsx`: NoteForm's recent chips and its "לכמה מתוך" Stepper;
  - `orders/choice-sheet.tsx`: a held target, and a pick made in advance from search;
  - `orders/orders-db.ts`: a `recent` store, so `ORDERS_DB_VERSION` goes from 1 to 2; the upgrade at line 162 already creates missing stores.
- About 1,000 lines.

**The twin:**
- `app/design/order-taking/(mode)/floor/quick/page.tsx` and a `QuickTwin` in `(mode)/twins.tsx`;
- `data-large.ts` with §4, listed in tooling/hebrew-literals.ts with its reason;
- `&menu=large` in demo-store.tsx and scenario.ts, also for today's `/floor/order`, so both screens can be compared on the same menu;
- the links in app/design/order-taking/page.tsx;
- the restaurant's sentences in `restaurantWording` (data.ts:752).
- About 600 lines.

**Words:** about 45 keys in he.json and en.json.

### Pull requests

The first three change nothing a waiter sees, except two search bugs fixed.

1. **Fast adding: the logic** (packages/domain, plus the two `nameMatches` fixes, which also fix today's picker). Size M.
2. **Fast adding: the parts**: packages/ui and the /design gallery. Size L.
3. **Fast adding: the prototype twin**: QuickOrderView only on `/design/order-taking/floor/quick?place=table-6&state=service`, plus `&state=draft|search|soldOut|offline|viewing`, `?place=table-4&state=service`, and `&menu=large`. Also the twin's words, and an e2e smoke at 390, 820 and 1440. Size L.
   - Orel tries it on a phone and an iPad and decides (§7).
   - If the standalone HTML prototype (§1.5) already answers his questions, PRs 1–3 are the start of the real build rather than a second prototype.
4. **The real screen**, after his yes and after the pilot is closed, as his 27.11 priority asks:
   - /orders/place and takeaways draw QuickOrderView;
   - the Segmented path and the old Picker go;
   - a words migration (public.template_wording, restaurant and café);
   - "הכי מוזמנים" kept on the phone for the business day, and a sold-out dish kept in its place;
   - the e2e specs of orders updated at 390, 820 and 1440, the offline one included.
   - About +500 and −700 lines, plus a migration of about 60.
5. **Only if Orel asks for it: notes set by the business.**
   - It is a `quickNotes` field in modules/order_taking/manifest.ts, `level: "owner"`, with the template's words.
   - It needs more than the field:
     - the SQL check in set_module_settings (its latest version is in 20261126000400_employee_files_settings.sql);
     - the defaults test (modules/order_taking/settings.db.test.ts);
     - a list editor in @domain/settings-form, which has none today.
   - A migration and about 400 lines.

### Not touched, and what each would need

- **Seats:** a column on order_lines, plus the send, prepLineSchema (strict), the kitchen, "ההזמנות שלי" and the till.
- **Numbered courses:** order_tickets.held is a yes or no.
- **A default option per group:** quick picks make it unneeded.
- **Short codes or other names:** a menu_items column, order_menu, menuSchema, the item sheet and menu-import.
- **A shared waiter tablet:** #191 §15 defers it until staff refuse their own phones. Today a tablet can be locked only as a kitchen screen or a till (packages/db/order-stations.ts).

## 7. Open questions for Orel

1. בטאבלטים שראית, מה גררו ולאן?
   - (א) מנה מהתפריט לתוך ההזמנה של השולחן. אז באב הטיפוס מקישים כדי להוסיף, ההזמנה תמיד ליד התפריט, ורואים את המנה נוחתת. גרירה יש רק ל"אחר כך" (מומלץ).
   - (ב) מנה שכבר בהזמנה: ל"אחר כך", לסועד מסוים או לחשבון נפרד. סועדים וחשבונות נפרדים הם שינוי במסד הנתונים.
   - (ג) מנות לתוך התפריט עצמו, כשבונים אותו.
2. על מה המלצרים יקבלו הזמנות בעסק אמיתי?
   - (א) בטלפון של כל מלצר, ואב הטיפוס מתחיל בטלפון (מומלץ).
   - (ב) בטאבלט משותף. זה דבר חדש: היום טאבלט ננעל רק כמסך מטבח או כקופה, וטאבלט משותף למלצרים נדחה עד שהצוות יסרב לטלפונים.
   - (ג) בשניהם באותה מידה.
3. הקשה על "מדיום" מוסיפה את ההמבורגר מיד, בלי "הוספה", ו"אחד פחות" מתקן טעות בהקשה אחת. זה בסדר?
   - (א) כן, ובאב הטיפוס סופרים כמה פעמים טועים (מומלץ).
   - (ב) לא, משאירים את החלון עם "הוספה".
4. ההערות המוכנות ("בלי בצל"):
   - (א) לעת עתה, ההערות האחרונות שנכתבו באותו טלפון (מומלץ).
   - (ב) רשימה שהעסק קובע במסך הניהול. זה עוד שדה בהגדרות ועורך רשימה.
5. אחרי שתאשר אב טיפוס, מתי בונים?
   - (א) אחרי סגירת הפיילוט, או מיד כשמסעדה מסכימה להיות בפיילוט (מומלץ).
   - (ב) מיד, לפני שאר הפיילוט.
   - (ג) רק כשמסעדה אמיתית תבקש.
