# The four new features: order and how they connect

Written 8 December 2026, in a live session, from Orel's request of 6 December. Facts were read at
`362e878d`. Each feature has its own plan in this folder; this page says in what order they come
and why.

## Orel's answers, 8 December

1. **Order:** analytics first.
2. **"סניפים":** departments in the same business now (kitchen, storeroom, stand, bar). Separate
   branches of one owner wait for a real business with several branches.
3. **Landing pages:** separate sites on the business's own domain, connecting to the app (his
   words: a site inside ConceptApp would not be on the business's clean domain).
4. **Who sees analytics:** owners and managers by default, settable per role.

## The order

| # | Feature | Plan | Why here |
|---|---|---|---|
| 1 | Analytics (A1a, A1b, then A2…) | `analytics-plan.md`, mock `docs/agent/pages/analytics-mock.html` | The data is already there (lists, hours, the schedule); it needs one new permission key, which the roles of today already carry. Something an owner sees and pays for. It needs no change to roles. |
| 2 | Departments D1 | `departments-plan.md` | Shifts and punches remember their department, which feeds analytics' department cards (A5). Needs nothing from roles. |
| 3 | Roles R13, then R17 | `roles-depth-plan.md` | R13 only if Orel reverses his 15 November decision (view as the least for schedule, clock, lists, chat); the clock stays out of "none" until the lawyer answers. R17 (templates bring roles) cuts the team's setup time. |
| 4 | Departments D2 | `departments-plan.md` | The department's screen and "התקבל" on orders. |
| — | Departments D3, roles R14–R16, R18 | both plans | On a trigger: a business with a department manager (D3, after R13); an owner who asks (R15, R16, R18); Orel keeping switches (R14). |
| — | Branches | `departments-plan.md` section 8 | Only on a trigger: a real business with several branches. |
| 5 | Landing pages that connect | `landing-connect-plan.md` | A public door into the app; waits for the pilot to close, the lawyer's texts, the CAPTCHA secret, a price for the site and a business that wants one. Reservations wait for conversations with owners. |

Only D3 waits for the roles work. Analytics lands before R13 in today's lists, as an area of its
own that goes from none to view, and moves with the rest when R13 reads areas from the manifests.

## How they connect

- **Analytics ← departments.** Analytics' first cards read lists, hours and the schedule per
  business and per list's department. Hours per department and a department's own schedule come
  with departments D1 (`time_entries.department_id`, `shift_assignments.department_id`); the
  analytics cards that need them are later PRs (A4, A5).
- **Analytics ← roles.** `insights.view` is a new area key, default manager, that goes from none to
  view. Each read also needs its own area's key (lists, the clock). A department manager seeing
  only their department's analytics needs departments D3 (leads with a department scope).
- **Roles ← departments.** Departments D3's department managers are the roles plan's switches,
  scoped to a department.
- **Landing → analytics.** Site visits and messages become an analytics card (landing C2).
- **Landing → reservations.** The reservations module, a placeholder today, becomes the first
  module a site writes to.

## What each first PR is

| Feature | First PR | Size |
|---|---|---|
| Analytics | A1a: the module (off), `insights.view` and four reads (orders, items, lists on time, hours), with pgTAP. A1b: the screen, the chart components, the home card, the module on | Medium each; no new table |
| Roles | R13: every area can be "none" per role | Medium; RLS on five areas |
| Departments | D1: shifts and punches remember their department | Medium; two columns and a backfill |
| Landing | C1: the connection and messages, after its triggers | Large; a security review first |

## Not changed by these plans

- The pilot's scope and every earlier decision of Orel's, except where a plan puts a reversal to
  him in words: R13 (roles plan, default 1) and `schedule.swaps` (R14).
- The "no totals" decision in waiter mode: analytics counts items, never money, unless Orel
  decides otherwise (analytics plan, default 6).
- No SMS or push to customers; no new paid service without Orel.

## After the reviews (8 December 2026)

Business, design, database and security reviews read all four plans and the mock. Each plan ends
with a section saying what changed. The questions they raised for Orel, besides the defaults:
1. Hiding the schedule, lists or chat from a role reverses his 15 November decision; the clock
   stays until the lawyer answers (roles plan).
2. The site takes messages and publishes hours and the menu; reservations wait for conversations
   with owners (landing plan).
3. A site is a service of its own, with a setup price and a monthly price (landing plan).

