# PLAN: landing pages that connect to the app

Written 6–8 December 2026, in a live session, from Orel's request of 6 December ("the last, and
more advanced"). Facts were read at `362e878d`; `origin/main` is now `66f99cb9`. Last in the order
of `docs/agent/plans/new-features-overview.md`, and it waits for triggers (section 8).

Orel, 8 December: the landing pages are **separate sites**, each on the business's own domain,
that connect to the app. A page inside ConceptApp would sit on our domain, not the business's.
(A page we host could also be served on the business's domain through Vercel's custom domains;
that stays an option, not the plan.)

## 0. בקצרה

לכל עסק שרוצה, אנחנו בונים אתר משלו, בדומיין שלו. האתר מתחבר לאפליקציה בחיבור מאובטח:
1. **שליחת הודעה:** טופס באתר, וההודעה מגיעה לאפליקציה כ"פנייה", עם התראה למי שמטפל בפניות.
   עונים בוואטסאפ או בטלפון בלחיצה. האפליקציה לא שולחת SMS ללקוחות.
2. **הזמנת מקום:** האתר מציג שעות פנויות לפי ההגדרות של העסק, הלקוח מבקש, והעסק מאשר
   באפליקציה. בהתחלה בקשה שמאשרים, לא הזמנה מיידית.
3. **סטטיסטיקות:** כמה נכנסו לאתר, כמה שלחו הודעה או ביקשו מקום, במסך הנתונים. בלי עוגיות
   ובלי לשמור מי נכנס.
4. **מידע מהאפליקציה לאתר:** שעות פתיחה, "פתוח עכשיו", התפריט מתוך מצב מלצרות, רק מה שהעסק
   בוחר לפרסם.
מחכה ל: טקסט הפרטיות והתנאים מעורך הדין, מפתח ה-CAPTCHA הסודי ממך, ועסק שרוצה אתר.

## 1. Goal

A site the ConceptApp team builds for a business, on the business's own domain, that can: take
a message for the business, take a reservation request, count its visits into the business's
analytics, and show what the business chooses to publish from the app (hours, open now, menu).

## 2. What exists

- **Placeholders.** `modules/reservations/manifest.ts` ("the day's book and the public booking
  form (later phase)", hidden settings `slotMinutes`, `durationMinutes`, `maxPartySize`, key
  `reservations.edit`) and `modules/storefront/manifest.ts` ("the business's public page", hidden
  `published`, `tagline`, key `storefront.edit`). Both in the `module_key` enum, off in every
  template and business (`20261107000800_templates_for_every_business.sql:68-80`). Their screens
  render the generic `ModuleScreen`. No reservation tables.
- **No public API.** No `app/api`, no CORS header anywhere; `frame-ancestors 'none'` and
  `X-Frame-Options: DENY` (`packages/domain/security-headers.ts:22-25,52`), so no site can frame
  the app, and this plan keeps it so.
- **Sessionless precedents.** `app/errors/route.ts` (origin check, 2 KB cap, in-memory limit,
  a row cap, always 204); `app/(station)/station/write/route.ts` (same origin, no session);
  `app/cron/*` (bearer secret). Rate limits only for sign-in (`private.auth_limits`).
- **Turnstile** in `packages/domain/turnstile.ts` and `useCaptcha`; the app never calls
  `siteverify` (Supabase's CAPTCHA decides).
- **Chat** is members only, and stays so (`docs/AGENT.md` refuses any outsider branch).
- **Notifications:** `public.notifications` with ids only in params, push, preferences; a new kind
  is added through `private.notify_for_<module>` and `@domain/notifications`.
- **The ConceptApp landing page** (PR #57) is our own marketing page, not a business's site.

## 3. The design

### 3.1 The connection

- Table `business_sites (id, business_id, public_id, origins text[], published, created_at)`:
  `public_id` random (not the slug, not a uuid that appears elsewhere); `origins` the exact
  `https://` origins allowed (the business's domain, `www.` and a preview). Edited by the ConceptApp
  team in the console only (`level: "team"`), since the team builds the sites.
- Module `storefront` becomes "האתר של העסק" (words only; the key stays): its settings say what
  is published (hours, open now, menu, reservations on or off), at owner level.
- **Routes** (route handlers, versioned, under `app/connect/v1/[site]/`):

| Route | Method | Does |
|---|---|---|
| `info` | GET | What the business publishes: name, hours, open now, menu (from order taking, names and prices only if the business publishes prices), reservations on or off |
| `visit` | POST | One count for a page path and a day (no cookie, no IP stored) |
| `inquiry` | POST | A message: name, phone, text, Turnstile token |
| `slots` | GET | Free reservation times for a day |
| `reservation` | POST | A reservation request: name, phone, date, time, how many, note, Turnstile token |

- **Every request:** the `public_id` resolves to a published site of an enabled module, else
  404 with the same body as an unknown id; CORS answers only the site's exact origins, never `*`,
  never credentials; bodies capped (4 KB); Zod at the boundary; no session read, no cookie set.
- **Writes:** server code with the secret key calls definer functions
  (`connect_inquiry(site, …)`, `connect_reservation(site, …)`), which recheck the site, the module
  and the limits. Turnstile is checked with `siteverify` on our server (Turnstile's secret key,
  Orel's, a new server setting), with the site's hostname.
- **Limits** in the database (`private.connect_limits`): per site and per hashed address (salted,
  kept a day) per hour, and per site per day, like `private.auth_limits`. Over the limit the answer
  is the same 202 and nothing is written, so a bot learns nothing.

### 3.2 Messages: "פניות"

- Table `inquiries (id, business_id, site_id, name, phone, text, status new|handled, handled_by,
  created_at, handled_at)`, RLS to holders of a new key `storefront.inbox` (default owner and
  manager, settable). Deleted after a period set by the business (default 90 days, by the
  per-minute tick's daily job).
- Screen `/inquiries`: new first; each opens with "וואטסאפ" and "שיחה" (links, the app sends
  nothing) and "טופל" with undo. Phone a list, tablet list and open message, desktop a table.
- Notification `storefront.inquiry` to holders: in the app and by push, without the text or the
  phone (ids only, as every notification).

### 3.3 Reservations

- Generic, for every kind of business: a time, how many (its word from the template: "סועדים",
  "אנשים", or hidden for a barber), a note. Services and choosing a staff member wait.
- Tables `reservations (id, business_id, site_id, starts_at, party, name, phone, note, status
  requested|confirmed|declined|cancelled|came|no_show, decided_by, …)` and the module's settings
  (slot length, how long a booking holds a place, the most per slot or per party, how far ahead,
  closed days follow the business's hours and Shabbat setting).
- `slots` counts confirmed and requested bookings against the settings.
- **A request, not an instant booking** at first: the business confirms in the app; the customer
  hears back by WhatsApp from the person who confirms (a prepared message, as invites do). Instant
  confirmation is a later setting.
- Screen `/reservations` ("הזמנות", the module's page): the day's book by time, requests on top,
  confirm or decline with undo, came / didn't come. Key `reservations.edit` becomes settable.

### 3.4 Statistics

- `site_visits (site_id, day, path, count)`, one row per day and path, upserted; no address, no
  cookie, no user agent kept.
- Analytics card "האתר" (the analytics plan's card list): visits per day, messages, reservation
  requests, and how many became confirmed.
- What the site shows *from* the app is only what `info` returns (3.1).

### 3.5 The sites themselves

Built by the ConceptApp team in a separate repository from one starter (Next.js, static), one
deployment per business on its own domain. The starter includes a small client
(`connect.ts`) for the routes above and the Turnstile widget. This repo holds the API, its
documentation (`docs/connect-api.md`) and its tests, not the sites.

## 4. Screens in the app

- `/inquiries` and `/reservations`, each from Home's "what needs you" for holders, and a tab only
  where a business turns it on (the tab bar holds five).
- The console: a business's "אתר" section: the site's `public_id`, its origins, published or not,
  a test button that calls `info` from the server.
- `/manage`: what the site may publish, at owner level.

## 5. The PRs, and the first

| PR | What |
|---|---|
| **C1** | `business_sites`, the routes' frame (resolution, CORS, caps, limits, Turnstile on our server), `info`, `inquiry`, the inbox screen and its notification, the console section |
| C2 | `visit` and the analytics card |
| C3 | Reservations: settings, `slots`, `reservation`, the day's book. Out until after the pilot and Orel's conversations with owners (section 10) |
| C4 | Publishing hours, open now and the menu through `info` |
| C5 | The starter site, in its own repository |

**Scope of the first PR (C1):** the connection and messages only, with a security review and a
database review, and a test site on a preview domain.

## 6. Risks

1. **A public door into the database.** Every route is a way in for bots and abuse: definer
   functions recheck everything, limits in the database, Turnstile verified on our server, no
   session, exact CORS, the same answer for every refusal. The security review is required.
2. **Personal data of customers** (names, phones) in a new table: a privacy text on each site, a
   retention period, deletion on request through the console, and nothing in notifications or logs.
3. **No SMS to customers.** The app sends nothing to them (`docs/AGENT.md`); confirmations go by a
   person's WhatsApp. If Orel wants automatic messages, that is a cost and a provider decision.
4. **Domains and Turnstile.** Each business domain must be on the Turnstile widget's hostname
   list (Orel's Cloudflare account), or each site gets its own widget.
5. **Every kind of business.** Reservations stay generic; the word for "how many" and the
   fields come from the template.

## 7. What waits

Services and staff in reservations, deposits and payments, instant confirmation, reminders to
customers, reviews, a customer list ("צד הלקוחות", ROADMAP stage 7), several sites per business.

## 8. Triggers before C1

1. The lawyer's privacy and terms texts (already waiting, `pilot-close-plan.md` "Waits for a
   trigger").
2. Turnstile's secret key for our server and the hostname list, from Orel.
3. A business that wants a site, and production up (`docs/production.md`), since customers'
   details are real data.
4. The pilot closed: reservations and the storefront wait until after it (CLAUDE.md principle 1).
5. A price for building and hosting a site, decided before C1 (section 10).

## 9. Defaults to put to Orel

1. Separate sites on the business's domain that connect through our API (Orel chose this on
   8 December).
2. The site takes messages and publishes hours and the menu; reservations and appointments wait
   for the conversations with owners. Alternatives: table booking for restaurants now; or the
   generic reservation of 3.3.
3. The customer hears back by the business's WhatsApp, not by SMS from the app. Alternative: SMS
   (a cost per message and a provider).
4. Messages and reservations are kept 90 days, then deleted, and a business can set at most 365.
   Alternative: kept until deleted by hand.
5. Visits counted per day and page, no cookies, nothing about who. Alternative: a full analytics
   tool on the site (cookies, a consent banner).
6. The sites live in their own repository, built from one starter. Alternative: in this repository.
7. Only the ConceptApp team connects a site (origins, publishing). Alternative: the owner, from
   `/manage`.
8. A site is a service of its own, with a setup price and a monthly price. Alternatives: part of
   the subscription; or only on a dearer plan.

## 10. After the reviews (8 December 2026)

Business, security, database and design reviews read this plan against the code. What changed:

**Scope and price (business).**
- Reservations wait. CLAUDE.md principle 1 and `docs/AGENT.md` hold reservations and the storefront
  until after the pilot. The generic reservation of 3.3 (a time and how many) is table booking; a
  barber or a clinic needs a service and a staff member, which is the customer side Orel sent to
  conversations with owners first (7 November, ROADMAP stage 7). C3 is out until then (default 2).
- Every site is work for the team: building it, a deployment, the domain, its origins in the
  console, its hostname on the Turnstile list. That is the opposite of "a template plus settings",
  so a site is priced as a service before C1 (default 8).

**C1 must have (security, database).**
- **Only our server calls the functions.** A new function in `public` is executable by anon unless
  revoked: anyone with the publishable key could call `rpc/connect_inquiry` and skip Turnstile, the
  Origin check and the limits. `connect_*` is revoked from public, anon and authenticated and
  granted to `service_role` only; `business_sites` has RLS with no anon or authenticated policy;
  pgTAP for both.
- **No demo business gets a site.** Anyone can enter a demo business as a manager, so customers'
  names and phones would be public. `connect_*` refuses when `private.is_demo_business` is true,
  and the demo reset deletes these rows.
- **Turnstile is strict here.** CLAUDE.md's "the app never refuses a missing token" does not carry
  over: a missing token, an unset secret key, a failed or timed-out `siteverify` are
  all refused. `hostname` is checked against the hosts of the site's stored origins, not the
  request's `Origin`, and `action` is checked. The key lives only in the deployment's settings and server-only code;
  `tooling/captcha.test.ts` keeps its name out of every file, so C1 settles how it is named.
- **Origin and body.** CORS doesn't stop simple cross-site POSTs: the server refuses a missing or
  unlisted `Origin` and requires `application/json`. Bodies through `readBodyAtMost`
  (`app/errors/intake.ts`), the address through `callerAddress` (`app/(auth)/otp.ts`),
  `Vary: Origin` when the origin is reflected.
- **Addresses** are hashed with an HMAC whose key lives outside the database (a salt beside the
  hashes lets anyone try every IPv4 address).
- **`public_id`** has at least 128 bits; `info` returns no internal ids.
- **Customers' data.** Phones stored as E.164 with an international check; limits counted per
  hashed phone too, so nobody floods one person with a business's calls; the message text capped;
  bodies never logged; retention at most 365 days for both tables; owners can delete a person's
  rows by phone in the app. A processor agreement and naming Cloudflare in the privacy text are for
  the lawyer.
- **The console's test** builds its URL from our own base, never from `origins` (SSRF).
- `/inquiries` joins `PRIVATE` and the proxy matcher, with its `tooling/proxy.test.ts` line.

**C2.** `visit` stores the pathname only, never the query, at most 200 characters, with a cap on
distinct paths per site per day; without Turnstile, a bot could otherwise write rows without end.

**C3, when it comes.** `slots` must not count unconfirmed requests (or only briefly), or bots fill a
day; limits per phone; declining many at once; `slots` serves one day inside the booking horizon,
cached briefly. `connect_reservation` counts and then inserts, so two requests for the last place
both pass: it takes an advisory transaction lock per business and slot first, and no other lock
after it.

**Facts corrected.** Rate limits exist beyond sign-in (`private.punch_attempts`,
`private.file_denials`). `businesses.opening_hours` exists but has no editor and nothing reads it,
so C4 builds its editor.

**Design.** On `/inquiries`, "וואטסאפ" is the main action in the accent and "שיחה" the second, not
two equal buttons.
