# PLAN: an AI assistant for each business ("עוזר AI")

Written 20 December 2026, in a live session, from Orel's request and answers of the same day.
Facts were read at `86f0723b`.

## 0. בקצרה

עוזר AI לכל עסק: מכיר את העסק, הנתונים והזיכרון שלו, ורק שלו. עונה, מנתח, ועושה פעולות
רק אחרי אישור מפורש בכל פעם. כפתור קטן וצף עם אייקון AI בפינה (בצד הסוף של המסך), כמו
בכל אפליקציה. בעלים ומנהלים כברירת מחדל, ועובדים רק כשהבעלים מדליקים להם בתפקידים. תוספת
בתשלום: צוות ConceptApp מדליק אותו לעסק שמשלם. המודל: Claude Haiku 5.5, בערך 1 עד 3 דולר
לעסק בחודש בשימוש רגיל, עם תקרה חודשית לכל עסק.

## 1. Orel's decisions (20 December 2026)

1. **Who:** owners and managers by default. Workers only when the owner switches it on in
   the roles screen ("only in settings").
2. **What:** it answers, analyses and acts. An action runs **only after the person's explicit
   yes**, each time.
3. **Where:** a small floating button with an AI icon at the bottom of every screen, as other
   apps have. The app is RTL, so the button sits at the bottom end (`end-`); the exact spot
   is checked against the tab bar, `FloatingAction` and `FloatingDock` in AI1b.
4. **Paid:** an add-on per business, not in the base plan.
5. **Data:** it may read the business's data, names and pay included, but only what the person
   using it may read. **Before a real business uses it, the lawyer approves sending its data to
   Anthropic** (the processor), and `docs/templates/database-definitions.md` and
   `security-procedure.md` say so. Until then, the demo and test businesses only.

## 2. The design

### 2.1 Isolation: the person's own session

- Every read the assistant makes runs through the Supabase client of the person using it, so
  RLS and `private.holds_perm` decide, as they do for every screen. The business is the one
  the person is in (`business-cookie`); the model never chooses it.
- What only the model may write goes through the server with the secret key, for the person
  (`actor`) whose session it checked, as the app's other server writes do: its replies, a
  proposal, claiming an approved action to run, how it ended, and the usage. So a person can't
  forge the model's turns, propose to themselves, or mark done an action that never ran.
- Its tools are the app's existing reads (the analytics' `insights_*`, the schedule, the
  clock, lists), each returning a short summary, never raw tables. No free SQL.
- An action is a proposal stored in `assistant_actions`. The person sees it and presses
  "אישור" or "לא" (`assistant_decide`, under their own session, within 15 minutes). Then the
  server claims it (`assistant_claim`: once, within 2 minutes of the yes) and runs it through
  the app's own server action for that kind, under the person's session, with every check
  that action has. So the assistant can never do what the person couldn't do themselves.
- The card is drawn from the action's `kind` and `payload` by a fixed view per kind, never
  from the model's summary alone, and only a press on it approves: the model's tools never
  include approving or claiming. Each kind is on an allowlist with a Zod schema.
- The model's answers are plain text or safe markdown: no remote images, only checked links.
- Conversations are one person's own, as a private chat is: never the owner's, the team's or
  a view session's to read. `docs/AGENT.md`'s "Never" covers them.

### 2.2 Memory per business

- `assistant_memories`: short facts about the business (at most 200, 500 characters each),
  with who added them. Read, written and removed only by those who use the assistant **and**
  edit the management page (owners always, managers by default): so nothing kept from an
  owner's conversation (pay, a person's file) reaches a worker given the assistant, and
  nothing a worker writes reaches an owner's assistant (the security review of AI1a). A
  worker's assistant has no business memory.
- The model reads them as data in a marked block, never as instructions, and its save tool
  refuses pay and personal details.
- From AI3: a weekly summary of the business, written by the assistant itself.

### 2.3 The model and its cost

Claude Haiku 5.5 through the Messages API with tool use, from the Next.js server, with prompt
caching for the fixed part. Prices of December 2026, per million tokens: Haiku 5.5 $0.10 in,
$0.50 out (five times that past 100K tokens in one request, so tools return summaries);
Sonnet 5.5 $2 in, $10 out.

A question with two or three tool calls is about 30K tokens in and 2K out: about $0.004 on
Haiku. Twenty a day is $1–3 a month per business; Sonnet would be $30–50.

`assistant_usage` adds up tokens and cost per business and month, written by the server
alone. The module's setting `monthlyBudgetUsd` (the team's: 5, 10, 25 or 50, default 10) is
the cap: past it, the assistant says so and waits for the next month.

The API key (`ANTHROPIC_API_KEY`) is Orel's, in Vercel only. A nightly run never sets it.

## 3. The PRs

| PR | What | Proof |
|---|---|---|
| **AI1a** | The database alone: the module (off everywhere), `assistant.use` and its area on the roles screen (none or use), conversations, messages, memories, actions with their yes or no, usage | pgTAP `assistant.test.sql`: who uses it (owner, manager, a worker given the key; never a worker, the accountant, a manager who left, another business, the team's view session, the module off, anon); a conversation its person's alone; memories the business's owners' and managers' alone; an action approved only by its person, once, while fresh, and claimed to run once; the model's turns, proposals and usage the server's alone |
| **AI1b** | The floating button and its panel (`@ui/assistant`, `/design`), shown once a model is connected, for who holds `assistant.use`, never in a view session; `/assistant` (GET the newest conversation, POST a question) talking to Haiku 5.5 (thinking off, effort low, the rules and the business's part cached) with read tools only (analytics' reads under the person's session, `remember` for keepers and on the first call only), the history cut to 32,000 characters; each question begun in the database (`20261220000300_assistant_guard.sql`: one at a time per person, 30 an hour, the month's cap counting 5 cents for each question on its way), a person's own turns capped there; a stand-in model for tests only (`ASSISTANT_STAND_IN=on`, never on Vercel). Not streamed: answers are short, and a tool round between makes streaming worth little. The demo restaurant stays off until Orel says | unit tests (cost, cap, history, the loop, the route, the model's request), pgTAP `assistant_guard.test.sql`, e2e `assistant.spec.ts` at 390/820/1440 with the stand-in |
| AI2 | Actions with approval: a short first set (publish the week, send a list, add a shift), each through its existing server action; the card with "אישור" and "לא" | unit and e2e: nothing runs without a yes, an expired proposal never runs |
| AI3 | Memory on screen (what it remembers, remove), the weekly summary, deleting old conversations | pgTAP and e2e |
| AI4 | The console: usage per business and month, and switching the add-on on | — |

## 4. What waits

- The lawyer's approval, before any real business (decision 5).
- The add-on's price to the business: Orel's.
- Voice, WhatsApp, and the assistant writing to anyone but the person using it.
