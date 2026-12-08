import { historyMonths, payrollHistory } from "@domain/holiday-pay";
import { hoursWindow } from "@domain/hours-window";
import { payTotals } from "@domain/pay-month";
import {
  type PayrollInput,
  type PayrollPerson,
  type PayrollSettings,
  payrollMonth,
  payrollRange,
  payrollReadRange,
} from "@domain/payroll";
import { payrollCalendar } from "@domain/payroll-calendar";
import {
  closedSnapshot,
  monthDifferences,
  readSnapshot,
} from "@domain/payroll-diff";
import { exportShiftsOf } from "@domain/payroll-export";
import { ISRAELI_CITIES } from "@domain/shabbat";
import {
  addMonths,
  entryDate,
  monthOf,
  monthRange,
  type TimeEntry,
} from "@domain/time-clock";
import { clockAt } from "@domain/today";
import postgres from "postgres";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

/**
 * The hours read once (the measuring plan's fix F4), against the local
 * database: the pay numbers exactly as before. Before is the one read of
 * `clock_in < to and (clock_in >= from or open)` it was, under the old rule
 * of 20261115001100_roles_clock.sql written out (asked as the database's
 * owner with the viewer's claims); after is the app's own reads
 * (packages/db/time-clock.ts: the open ones, then keyset pages of what
 * starts in a span) through the request's one window (`@domain/hours-window`)
 * under the new policies, as the viewer, in the asks of the pay screen, its
 * closed month before, Today's pay card and the file for payroll. PostgREST
 * is stood in for by SQL the same filters make, at most 1000 rows a request,
 * so the keyset's microsecond instants and the policies are the database's
 * own. On the seeded data (the demo businesses' hours, as each of their
 * people) and on a business made here past several pages, with ties, open
 * shifts, cancelled ones and a neighbour: the same entries for every ask, and
 * the same month's totals, the hours engine's month, a closed snapshot's
 * comparison with no difference and the file's shifts. CI's database job
 * runs it (`pnpm test:db`), in one transaction it rolls back.
 */

const sql = postgres(
  process.env.DATABASE_URL ??
    "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
  { max: 1, onnotice: () => {} },
);

afterAll(() => sql.end());

class Rollback extends Error {}
type Tx = postgres.TransactionSql;

/**
 * The transaction the stand-in for PostgREST asks in, and each request it
 * answered: a page after a row (the keyset's `id.gt`), or at an offset
 * (`range`).
 */
const current = vi.hoisted(() => ({
  tx: null as unknown,
  requests: [] as { afterRow: boolean; byOffset: boolean }[],
}));

// The columns as PostgREST writes them: instants to the microsecond, in UTC.
const instant = (column: string) =>
  `to_json(e.${column}) #>> '{}' as ${column}`;
const BREAKS = (rule: string) => `coalesce((
    select json_agg(json_build_object('id', b.id, 'started_at', b.started_at,
      'ended_at', b.ended_at, 'unpaid', b.unpaid, 'removed_at', b.removed_at)
      order by b.started_at, b.id)
    from public.time_breaks b where b.entry_id = e.id${rule ? ` and ${rule}` : ""}
  ), '[]'::json) as time_breaks`;
const COLUMNS = (breaksRule: string) =>
  [
    "e.id::text as id",
    "e.user_id::text as user_id",
    instant("clock_in"),
    instant("clock_out"),
    "e.source",
    "e.in_proof",
    "e.out_proof",
    instant("confirmed_at"),
    "e.note",
    "e.edited_by::text as edited_by",
    instant("edited_at"),
    instant("created_at"),
    instant("restored_at"),
    BREAKS(breaksRule),
  ].join(", ");

const TYPES: Record<string, string> = {
  id: "uuid",
  user_id: "uuid",
  business_id: "uuid",
  clock_in: "timestamptz",
  clock_out: "timestamptz",
  cancelled_at: "timestamptz",
};

/** A read of time_entries as PostgREST would run it for the filters given. */
function read() {
  const where: string[] = [];
  const params: string[] = [];
  const orders: string[] = [];
  let limit = 1000;
  let offset = 0;
  let afterRow = false;
  let byOffset = false;
  const param = (column: string, value: string) => {
    params.push(value);
    return `$${params.length}::${TYPES[column] ?? "text"}`;
  };
  const one = (text: string): string => {
    const [column = "", op = "", ...rest] = text.split(".");
    const value = rest.join(".");
    if (!(column in TYPES)) throw new Error(`no column ${column} here`);
    if (op === "is" && value === "null") return `e.${column} is null`;
    const sign = { gt: ">", gte: ">=", lt: "<", eq: "=" }[op];
    if (!sign) throw new Error(`no ${op} here`);
    return `e.${column} ${sign} ${param(column, value)}`;
  };
  const builder = {
    select: () => builder,
    eq: (column: string, value: string) => {
      where.push(one(`${column}.eq.${value}`));
      return builder;
    },
    gt: (column: string, value: string) => {
      where.push(one(`${column}.gt.${value}`));
      return builder;
    },
    gte: (column: string, value: string) => {
      where.push(one(`${column}.gte.${value}`));
      return builder;
    },
    lt: (column: string, value: string) => {
      where.push(one(`${column}.lt.${value}`));
      return builder;
    },
    is: (column: string, value: null) => {
      if (value !== null) throw new Error("is null only");
      where.push(one(`${column}.is.null`));
      return builder;
    },
    or: (text: string) => {
      if (text.includes("(")) throw new Error(`no nested or here: ${text}`);
      if (text.split(",").some((part) => part.startsWith("id.gt."))) {
        afterRow = true;
      }
      where.push(`(${text.split(",").map(one).join(" or ")})`);
      return builder;
    },
    order: (column: string) => {
      if (!(column in TYPES)) throw new Error(`no column ${column} here`);
      orders.push(`e.${column}`);
      return builder;
    },
    limit: (count: number) => {
      limit = Math.min(count, 1000);
      return builder;
    },
    range: (first: number, last: number) => {
      byOffset = true;
      offset = first;
      limit = Math.min(last - first + 1, 1000);
      return builder;
    },
    // biome-ignore lint/suspicious/noThenProperty: a stand-in for the query builder, which is awaited.
    then: (
      resolve: (value: { data: unknown[]; error: null }) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => {
      const tx = current.tx as Tx | null;
      if (!tx)
        return Promise.reject(new Error("no transaction")).then(
          resolve,
          reject,
        );
      current.requests.push({ afterRow, byOffset });
      const text = `select ${COLUMNS("")} from public.time_entries e${where.length ? ` where ${where.join(" and ")}` : ""}${orders.length ? ` order by ${orders.join(", ")}` : ""} limit ${limit} offset ${offset}`;
      return tx
        .unsafe(text, params)
        .then((rows) => ({ data: [...rows], error: null }))
        .then(resolve, reject);
    },
  };
  return builder;
}

vi.mock("./supabase/server", () => ({
  createClient: async () => ({
    from: (table: string) => {
      if (table !== "time_entries") throw new Error(`no ${table} here`);
      return read();
    },
  }),
}));

const { entryOf, getEntriesStartingIn, getOpenEntries } = await import(
  "./time-clock"
);

/** 20261115001100_roles_clock.sql's rule, on `t` (an entry or a break), asked with the claims set. */
const OLD_RULE = (
  t: string,
) => `private.module_enabled(${t}.business_id, 'time_clock')
  and (
    (${t}.user_id = (select auth.uid()) and private.is_member(${t}.business_id))
    or ${t}.business_id in (select private.businesses_holding('clock.edit'))
    or private.has_perm(${t}.business_id, 'clock.payroll')
    or private.viewing_payroll(${t}.business_id)
  )`;

async function rolledBack(run: (tx: Tx) => Promise<void>): Promise<void> {
  try {
    await sql.begin(async (tx) => {
      await tx`set local timezone = 'UTC'`;
      current.tx = tx;
      await run(tx);
      throw new Rollback();
    });
  } catch (error) {
    if (!(error instanceof Rollback)) throw error;
  } finally {
    current.tx = null;
  }
}

async function claims(tx: Tx, user: string) {
  await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: user, role: "authenticated" })}, true)`;
}

type Span = { from: Date; to: Date };

/** Before: the one read it was, by the old rule, as the database's owner. */
async function asItWas(
  tx: Tx,
  viewer: string,
  business: string,
  span: Span,
): Promise<TimeEntry[]> {
  await tx`reset role`;
  await claims(tx, viewer);
  const rows = await tx.unsafe(
    `select ${COLUMNS(OLD_RULE("b"))} from public.time_entries e
     where e.business_id = $1::uuid and e.cancelled_at is null
       and e.clock_in < $3::timestamptz
       and (e.clock_in >= $2::timestamptz or e.clock_out is null)
       and ${OLD_RULE("e")}
     order by e.clock_in, e.id`,
    [business, span.from.toISOString(), span.to.toISOString()],
  );
  return rows.map((row) =>
    entryOf(row as unknown as Parameters<typeof entryOf>[0]),
  );
}

/**
 * After: the asks given, at once, through one request's window, as the
 * viewer under RLS; with `slices`, each span read in that many slices at
 * most, side by side, as the business's window is (fix F6).
 */
async function asItIs(
  tx: Tx,
  viewer: string,
  business: string,
  spans: readonly Span[],
  slices = 1,
): Promise<TimeEntry[][]> {
  await claims(tx, viewer);
  await tx`set local role authenticated`;
  try {
    const window = hoursWindow(
      {
        open: () => getOpenEntries(business),
        between: (from, to) => getEntriesStartingIn(business, from, to),
      },
      { slices },
    );
    return await Promise.all(
      spans.map((span) => window.entries(span.from, span.to)),
    );
  } finally {
    await tx`reset role`;
  }
}

const SIX: PayrollSettings = {
  workWeek: "six",
  shortDay: 4,
  restStart: "candleLighting",
  restStartTime: "14:00",
  roundToMinutes: 0,
};

const personOf = (userId: string): PayrollPerson => ({
  userId,
  payrollNumber: null,
  restDay: 6,
  hoursLaw: "applies",
  youthUntil: null,
  compulsoryEducation: true,
  periods: [{ startedOn: "2024-01-01", endedOn: null }],
  wages: [{ agorot: 3800, from: "2024-01-01", setAt: "2024-01-01T08:00:00Z" }],
});

/** The hours engine's month as the pay screens give it its input (`payrollInputOf`). */
function engine(
  month: string,
  timeZone: string,
  entries: readonly TimeEntry[],
  now: Date,
) {
  const range = payrollRange(month);
  const people = [...new Set(entries.map((one) => one.userId))]
    .sort()
    .map(personOf);
  const input: PayrollInput = {
    month,
    timeZone,
    now,
    entries,
    people,
    settings: SIX,
    calendar: payrollCalendar(
      ISRAELI_CITIES.telAviv,
      range.from,
      range.to,
      SIX,
    ),
    history: payrollHistory(entries, month, timeZone, now),
    absences: [],
  };
  return { result: payrollMonth(input), people };
}

const windowOf = (month: string, timeZone: string): Span =>
  payrollReadRange(month, timeZone, historyMonths(month).from);

/** The month's own entries, by the business's day. */
const inMonth = (entries: readonly TimeEntry[], month: string, tz: string) =>
  entries.filter((one) => monthOf(entryDate(one, tz)) === month);

const totalsOf = (
  entries: readonly TimeEntry[],
  month: string,
  tz: string,
  now: Date,
) =>
  [...payTotals(entries, month, tz, now).entries()].sort(([a], [b]) =>
    a < b ? -1 : 1,
  );

/**
 * Every ask of a pay screen's request for `month` the same before and
 * after, and the pay numbers with them: the screen (the month, its window
 * twice, the month before's window), Today's pay card (the three months
 * before and this one, and the window), the file for payroll (the window
 * and the month before's, from a read of its own). With `slices`, every
 * span read in that many slices at most (fix F6).
 */
async function samePay(
  tx: Tx,
  viewer: string,
  business: string,
  month: string,
  tz: string,
  now: Date,
  slices = 1,
): Promise<number> {
  const prior = addMonths(month, -1);
  const screen = [
    monthRange(month, tz),
    windowOf(month, tz),
    windowOf(month, tz),
    windowOf(prior, tz),
  ];
  const today = [
    {
      from: monthRange(addMonths(month, -3), tz).from,
      to: monthRange(month, tz).to,
    },
    windowOf(month, tz),
  ];
  const got = [
    ...(await asItIs(tx, viewer, business, screen, slices)),
    ...(await asItIs(tx, viewer, business, today, slices)),
  ];
  // The file's route shares one read too (`oneHoursRead`), its own.
  const file = await asItIs(
    tx,
    viewer,
    business,
    [windowOf(month, tz), windowOf(prior, tz)],
    slices,
  );
  const asked = [...screen, ...today, windowOf(month, tz), windowOf(prior, tz)];
  const answers = [...got, ...file];
  const was: TimeEntry[][] = [];
  for (const span of asked) was.push(await asItWas(tx, viewer, business, span));
  answers.forEach((answer, index) => {
    expect(answer, `ask ${index}`).toEqual(was[index]);
  });

  const [monthNow = [], windowNow = [], , windowPrior = []] = got;
  const [monthWas = [], windowWas = [], , windowPriorWas = []] = was;
  // The month's totals, and the hours engine's month.
  expect(totalsOf(monthNow, month, tz, now)).toEqual(
    totalsOf(monthWas, month, tz, now),
  );
  expect(engine(month, tz, windowNow, now).result).toEqual(
    engine(month, tz, windowWas, now).result,
  );
  // The month before closed with what was read before: nothing changed since.
  const closed = engine(prior, tz, windowPriorWas, now);
  const stored = JSON.parse(
    JSON.stringify(
      closedSnapshot(
        closed.result,
        SIX,
        { timeZone: tz, shabbatCity: "telAviv" },
        closed.people,
      ),
    ),
  );
  const snapshot = readSnapshot(stored);
  if (!snapshot) throw new Error("the snapshot didn't read back");
  expect(
    monthDifferences(
      snapshot.month,
      engine(prior, tz, windowPrior, now).result,
    ),
  ).toEqual([]);
  // The file's shifts, of the month and of the month before.
  const nameOf = () => null;
  expect(
    exportShiftsOf(inMonth(windowNow, month, tz), month, tz, now, nameOf),
  ).toEqual(
    exportShiftsOf(inMonth(windowWas, month, tz), month, tz, now, nameOf),
  );
  expect(
    exportShiftsOf(inMonth(windowPrior, prior, tz), prior, tz, now, nameOf),
  ).toEqual(
    exportShiftsOf(inMonth(windowPriorWas, prior, tz), prior, tz, now, nameOf),
  );
  return windowWas.length + windowPriorWas.length;
}

const BUSINESS = "f4f40000-0000-4000-b000-0000000000d1";
const NEIGHBOUR = "f4f40000-0000-4000-b000-0000000000d2";
const person = (n: number) =>
  `f4f40000-0000-4000-a000-${String(n).padStart(12, "0")}`;
const OWNER = person(100);
const ACCOUNTANT = person(101);
const NEIGHBOUR_OWNER = person(102);
const NEIGHBOUR_WORKER = person(103);
const PEOPLE = 30;

/**
 * A business of 30 people with 85 days of hours to the end of November
 * 2026 (about 2,500 entries, past two pages of 1000 in a window): at odd
 * microseconds, every person with two others at the very same instant, a
 * break most days, the last day still open for five, one open since before
 * every window, some cancelled, one person's corrected; and a neighbour's,
 * of a worker on no other staff, whose books the accountant keeps too (a
 * login on one staff at most, any number of businesses as an accountant:
 * memberships_one_staff_idx).
 */
async function busyBusiness(tx: Tx) {
  await tx`
    insert into auth.users (id, aud, role, phone)
    select (${"f4f40000-0000-4000-a000-"}::text || lpad(n::text, 12, '0'))::uuid,
      'authenticated', 'authenticated', '97250082' || lpad(n::text, 4, '0')
    from generate_series(0, 103) as n`;
  await tx`
    insert into public.businesses (id, slug, name)
    values (${BUSINESS}, 'hwdb-a', 'Hours window A'), (${NEIGHBOUR}, 'hwdb-b', 'Hours window B')`;
  await tx`
    insert into public.business_modules (business_id, module_key, enabled, settings)
    values (${BUSINESS}, 'time_clock', true, '{}'), (${NEIGHBOUR}, 'time_clock', true, '{}')`;
  await tx`
    insert into public.memberships (business_id, user_id, role)
    select ${BUSINESS}::uuid, (${"f4f40000-0000-4000-a000-"}::text || lpad(n::text, 12, '0'))::uuid, 'worker'
    from generate_series(0, ${PEOPLE - 1}) as n`;
  await tx`
    insert into public.memberships (business_id, user_id, role)
    values (${BUSINESS}, ${OWNER}, 'owner'), (${BUSINESS}, ${ACCOUNTANT}, 'accountant'),
      (${NEIGHBOUR}, ${NEIGHBOUR_OWNER}, 'owner'), (${NEIGHBOUR}, ${NEIGHBOUR_WORKER}, 'worker'),
      (${NEIGHBOUR}, ${ACCOUNTANT}, 'accountant')`;
  // Day d for person n: three people share each instant (n % 10), to the
  // microsecond. Person 5 has one shift, open since June.
  await tx`
    insert into public.time_entries (business_id, user_id, clock_in, clock_out, in_proof, out_proof)
    select ${BUSINESS}::uuid, (${"f4f40000-0000-4000-a000-"}::text || lpad(n::text, 12, '0'))::uuid,
      timestamptz '2026-09-06 04:00:00+00' + d * interval '1 day'
        + (n % 10) * interval '1 hour' + ((d * 7919 + (n % 10) * 104729) % 999983) * interval '1 microsecond',
      case when d = 85 and n < 5 then null
        else timestamptz '2026-09-06 12:00:00+00' + d * interval '1 day'
          + (n % 10) * interval '1 hour' + ((d * 7919 + (n % 10) * 104729) % 999983) * interval '1 microsecond' end,
      'scan',
      case when d = 85 and n < 5 then null else 'scan' end
    from generate_series(0, ${PEOPLE - 1}) as n
    cross join generate_series(0, 85) as d
    where n <> 5`;
  await tx`
    insert into public.time_entries (business_id, user_id, clock_in, in_proof)
    values (${BUSINESS}, ${person(5)}, '2026-06-15 05:00:00.123456+00', 'scan')`;
  // From a month and more before, so the windows start inside them.
  await tx`
    insert into public.time_entries (business_id, user_id, clock_in, clock_out, in_proof, out_proof)
    select ${BUSINESS}::uuid, (${"f4f40000-0000-4000-a000-"}::text || lpad(n::text, 12, '0'))::uuid,
      timestamptz '2026-06-01 05:00:00.5+00' + d * interval '1 day',
      timestamptz '2026-06-01 13:00:00.5+00' + d * interval '1 day', 'scan', 'scan'
    from generate_series(6, ${PEOPLE - 1}) as n
    cross join generate_series(0, 90) as d
    where n % 4 = 0`;
  await tx`
    insert into public.time_breaks (entry_id, business_id, user_id, started_at, ended_at, unpaid)
    select e.id, e.business_id, e.user_id, e.clock_in + interval '3 hours',
      e.clock_in + interval '3 hours 20 minutes', true
    from public.time_entries e
    where e.business_id = ${BUSINESS} and extract(dow from e.clock_in) <> 2`;
  // Cancelled ones (each with an end), and a corrected one.
  await tx`
    update public.time_entries e
    set cancelled_at = e.clock_out + interval '1 hour', cancel_reason = 'Clocked in by mistake'
    where e.business_id = ${BUSINESS} and e.clock_out is not null
      and extract(day from e.clock_in) = 15 and e.user_id = ${person(7)}`;
  await tx`
    update public.time_entries e
    set clock_out = e.clock_out + interval '17 minutes', out_proof = 'manager',
      edited_by = ${OWNER}, edited_at = e.clock_out + interval '1 day', note = 'Forgot to clock out'
    where e.business_id = ${BUSINESS} and e.user_id = ${person(8)}
      and e.clock_in >= '2026-10-10' and e.clock_in < '2026-10-11'`;
  await tx`
    insert into public.time_entries (business_id, user_id, clock_in, clock_out, in_proof, out_proof)
    select ${NEIGHBOUR}::uuid, ${NEIGHBOUR_WORKER}::uuid,
      timestamptz '2026-09-06 04:00:00+00' + d * interval '1 day',
      timestamptz '2026-09-06 12:00:00+00' + d * interval '1 day', 'scan', 'scan'
    from generate_series(0, 80) as d`;
}

describe("the hours read once, against the database", () => {
  it("gives the pay numbers as before on the seeded data, as each of its people", async () => {
    await rolledBack(async (tx) => {
      const businesses = await tx<{ id: string; tz: string }[]>`
        select b.id::text as id, b.timezone as tz
        from public.businesses b
        where exists (
          select 1 from public.time_entries e
          where e.business_id = b.id and e.cancelled_at is null)
        order by b.id`;
      const now = new Date();
      let checked = 0;
      for (const business of businesses) {
        const people = await tx<{ id: string }[]>`
          select m.user_id::text as id from public.memberships m
          where m.business_id = ${business.id} and m.active
          order by m.user_id`;
        const month = monthOf(clockAt(now, business.tz).date);
        for (const viewer of people) {
          for (const shown of [month, addMonths(month, -1)]) {
            checked += await samePay(
              tx,
              viewer.id,
              business.id,
              shown,
              business.tz,
              now,
            );
          }
        }
      }
      // The seed's demo hours were read (last month's, as its reset makes them).
      expect(businesses.length).toBeGreaterThan(0);
      expect(checked).toBeGreaterThan(0);
    });
  }, 120_000);

  it("gives them as before past several pages, with ties, open and cancelled shifts, for each who reads", async () => {
    await rolledBack(async (tx) => {
      await busyBusiness(tx);
      const now = new Date("2026-11-30T12:00:00Z");
      const tz = "Asia/Jerusalem";
      for (const viewer of [
        OWNER,
        ACCOUNTANT,
        person(3),
        person(5),
        NEIGHBOUR_OWNER,
      ]) {
        current.requests = [];
        const read = await samePay(tx, viewer, BUSINESS, "2026-11", tz, now);
        // Never a page at an offset.
        expect(current.requests.filter((one) => one.byOffset)).toEqual([]);
        if (viewer === OWNER || viewer === ACCOUNTANT) {
          // The window is past two pages, and was read by keyset: more than
          // one request for a span, the next a page after its last row.
          expect(read).toBeGreaterThan(2000);
          expect(
            current.requests.filter((one) => one.afterRow).length,
          ).toBeGreaterThan(0);
        }
        if (viewer === NEIGHBOUR_OWNER) expect(read).toBe(0);
        // In eight slices side by side, as the pay screens read the
        // business's window since fix F6: the same answers and numbers, by
        // keyset, never an offset.
        current.requests = [];
        expect(await samePay(tx, viewer, BUSINESS, "2026-11", tz, now, 8)).toBe(
          read,
        );
        expect(current.requests.filter((one) => one.byOffset)).toEqual([]);
        if (viewer === OWNER || viewer === ACCOUNTANT) {
          expect(current.requests.length).toBeGreaterThan(8);
        }
      }
      // A worker's own, and nothing of another business for the neighbour.
      const [own] = await asItIs(tx, person(3), BUSINESS, [
        windowOf("2026-11", tz),
      ]);
      expect(own?.every((one) => one.userId === person(3))).toBe(true);
      expect(own?.length).toBeGreaterThan(0);
      // The accountant keeps both businesses' books: the neighbour's hours
      // there, and none of them in this business's window.
      const [theirs] = await asItIs(tx, ACCOUNTANT, NEIGHBOUR, [
        windowOf("2026-11", tz),
      ]);
      expect(theirs?.length).toBeGreaterThan(0);
      expect(theirs?.every((one) => one.userId === NEIGHBOUR_WORKER)).toBe(
        true,
      );
      const [books] = await asItIs(tx, ACCOUNTANT, BUSINESS, [
        windowOf("2026-11", tz),
      ]);
      expect(books?.length).toBeGreaterThan(2000);
      const [sliced] = await asItIs(
        tx,
        ACCOUNTANT,
        BUSINESS,
        [windowOf("2026-11", tz)],
        8,
      );
      expect(sliced).toEqual(books);
      expect(books?.some((one) => one.userId === NEIGHBOUR_WORKER)).toBe(false);
      // Each row of a window once, in order, by clock_in then id.
      const [all] = await asItIs(tx, OWNER, BUSINESS, [
        windowOf("2026-11", tz),
      ]);
      expect(new Set(all?.map((one) => one.id)).size).toBe(all?.length);
      const ties = (all ?? []).filter(
        (one, index, list) =>
          index > 0 && list[index - 1]?.clockIn === one.clockIn,
      );
      expect(ties.length).toBeGreaterThan(100);
      expect((all ?? []).some((one) => one.clockOut === null)).toBe(true);
    });
  }, 120_000);
});
