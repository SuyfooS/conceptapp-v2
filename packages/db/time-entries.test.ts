import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

/**
 * A business's entries read as PostgREST answers them, the filters applied
 * as the database applies them: instants compared to the microsecond (what
 * PostgREST writes, `2026-08-01T05:00:00.123456+00:00`), ids as uuids, an
 * `or` as its parts, the orders asked for, at most `max_rows` (1000) a
 * request. The measuring plan's fix F4: the window's entries by keyset pages,
 * and the same rows in the same order as the one read by offset they were.
 */

type Row = Record<string, unknown>;
type Asked = {
  filters: [string, ...unknown[]][];
  orders: string[];
  limit: number | null;
  range: [number, number] | null;
  rows: number;
};

const db = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  asked: [] as {
    filters: [string, ...unknown[]][];
    orders: string[];
    limit: number | null;
    range: [number, number] | null;
    rows: number;
  }[],
}));

/** An instant as the database compares it: microseconds since 1970. */
function micros(text: string): number {
  const at = /^(.*T\d\d:\d\d:\d\d)(?:\.(\d+))?(Z|[+-]\d\d:\d\d)$/.exec(text);
  if (!at) throw new Error(`not an instant: ${text}`);
  const whole = Date.parse(`${at[1]}${at[3]}`);
  const fraction = (at[2] ?? "").padEnd(6, "0").slice(0, 6);
  return whole * 1000 + Number(fraction);
}

const INSTANTS = new Set(["clock_in", "clock_out", "cancelled_at"]);

function compare(column: string, a: unknown, b: unknown): number {
  if (INSTANTS.has(column)) {
    return micros(String(a)) - micros(String(b));
  }
  const x = String(a);
  const y = String(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

/** One filter of an `or`'s text, `column.operator.value`, as a test. */
function orPart(text: string): (row: Row) => boolean {
  const [column = "", op = "", ...rest] = text.split(".");
  const value = rest.join(".");
  if (op === "is" && value === "null") return (row) => row[column] == null;
  if (op === "in") {
    const values = value.replace(/^\(|\)$/g, "").split(",");
    return (row) => values.includes(String(row[column]));
  }
  const by = (row: Row) =>
    row[column] == null ? null : compare(column, row[column], value);
  if (op === "gt") return (row) => (by(row) ?? -1) > 0;
  if (op === "gte") return (row) => (by(row) ?? -1) >= 0;
  if (op === "lt") return (row) => (by(row) ?? 1) < 0;
  if (op === "eq") return (row) => by(row) === 0;
  throw new Error(`not taken here: ${text}`);
}

/** An `or`'s parts, split at the commas outside parentheses. */
function orParts(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === "(") depth += 1;
    else if (text[i] === ")") depth -= 1;
    else if (text[i] === "," && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

function read() {
  const asked: Asked = {
    filters: [],
    orders: [],
    limit: null,
    range: null,
    rows: 0,
  };
  const keep: ((row: Row) => boolean)[] = [];
  const answer = () => {
    db.asked.push(asked);
    const rows = db.rows
      .filter((row) => keep.every((test) => test(row)))
      .sort((a, b) => {
        for (const column of asked.orders) {
          const by = compare(column, a[column], b[column]);
          if (by !== 0) return by;
        }
        return 0;
      });
    const [first, last] = asked.range ?? [0, (asked.limit ?? 1000) - 1];
    const page = rows.slice(first, Math.min(last + 1, first + 1000));
    asked.rows = page.length;
    return { data: page, error: null };
  };
  const note = (filter: [string, ...unknown[]]) => {
    asked.filters.push(filter);
    return builder;
  };
  const builder = {
    select: () => builder,
    eq: (column: string, value: unknown) => {
      keep.push((row) => row[column] === value);
      return note(["eq", column, value]);
    },
    is: (column: string, value: null) => {
      keep.push((row) => (row[column] ?? null) === value);
      return note(["is", column, value]);
    },
    not: (column: string, op: string, value: null) => {
      if (op !== "is") throw new Error(`not ${op} is not taken here`);
      keep.push((row) => (row[column] ?? null) !== value);
      return note(["not", column, op, value]);
    },
    gt: (column: string, value: string) => {
      keep.push(orPart(`${column}.gt.${value}`));
      return note(["gt", column, value]);
    },
    gte: (column: string, value: string) => {
      keep.push(orPart(`${column}.gte.${value}`));
      return note(["gte", column, value]);
    },
    lt: (column: string, value: string) => {
      keep.push(orPart(`${column}.lt.${value}`));
      return note(["lt", column, value]);
    },
    or: (text: string) => {
      const any = orParts(text).map(orPart);
      keep.push((row) => any.some((test) => test(row)));
      return note(["or", text]);
    },
    order: (column: string) => {
      asked.orders.push(column);
      return builder;
    },
    limit: (count: number) => {
      asked.limit = count;
      return builder;
    },
    range: (first: number, last: number) => {
      asked.range = [first, last];
      return builder;
    },
    // biome-ignore lint/suspicious/noThenProperty: a stand-in for the query builder, which is awaited.
    then: (
      resolve: (value: ReturnType<typeof answer>) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => Promise.resolve(answer()).then(resolve, reject),
  };
  return builder;
}

vi.mock("./supabase/server", () => ({
  createClient: async () => ({ from: () => read() }),
}));

const {
  afterEntryFilters,
  getEntriesStartingIn,
  getOpenEntries,
  getTimeEntries,
} = await import("./time-clock");

const BUSINESS = "00000000-0000-4000-b000-000000000001";
const OTHER = "00000000-0000-4000-b000-000000000002";
const NOA = "11111111-1111-4111-a111-111111111111";
const DAN = "22222222-2222-4222-a222-222222222222";

/** An instant `micros` microseconds since 1970 as PostgREST writes it. */
function written(at: number): string {
  const ms = Math.floor(at / 1000);
  const fraction = String(at % 1_000_000).padStart(6, "0");
  return `${new Date(ms).toISOString().slice(0, 19)}.${fraction}+00:00`;
}

let made = 0;
function entry(at: number, more: Row = {}): Row {
  made += 1;
  return {
    id: `00000000-0000-4000-8000-${made.toString(16).padStart(12, "0")}`,
    business_id: BUSINESS,
    user_id: made % 2 === 0 ? NOA : DAN,
    clock_in: written(at),
    clock_out: written(at + 8 * 3_600_000_000),
    cancelled_at: null,
    source: "punch",
    in_proof: "scan",
    out_proof: "scan",
    confirmed_at: null,
    note: null,
    edited_by: null,
    edited_at: null,
    created_at: written(at),
    restored_at: null,
    time_breaks: [],
    ...more,
  };
}

/** The one read it was: `clock_in < to and (clock_in >= from or open)`, live, by clock_in then id. */
function oneRead(from: Date, to: Date, userId?: string): string[] {
  return db.rows
    .filter(
      (row) =>
        row.business_id === BUSINESS &&
        row.cancelled_at === null &&
        (userId === undefined || row.user_id === userId) &&
        micros(String(row.clock_in)) < to.getTime() * 1000 &&
        (micros(String(row.clock_in)) >= from.getTime() * 1000 ||
          row.clock_out === null),
    )
    .sort(
      (a, b) =>
        compare("clock_in", a.clock_in, b.clock_in) ||
        compare("id", a.id, b.id),
    )
    .map((row) => String(row.id));
}

/** The live entries that start in [from, to), by clock_in then id. */
function startingIn(from: Date, to: Date): string[] {
  return oneRead(from, to).filter((id) => {
    const row = db.rows.find((one) => one.id === id);
    return micros(String(row?.clock_in)) >= from.getTime() * 1000;
  });
}

/**
 * Four months and a week of a busy business, as the pay window reads them:
 * 2,600 entries, each third at the same microsecond as the one before (a
 * tie the id breaks) and the rest a microsecond apart, with the window's
 * edges: entries at its first instant and a microsecond before, at its last
 * and at its end; open ones from long before, inside and after it;
 * cancelled ones, and another business's.
 */
const FROM = new Date("2026-07-31T21:00:00.000Z");
const TO = new Date("2026-12-05T22:00:00.000Z");
function busy(): Row[] {
  made = 0;
  const start = FROM.getTime() * 1000;
  const rows: Row[] = [];
  for (let i = 0; i < 2600; i += 1) {
    const at =
      start + Math.floor(i / 3) * 3_600_000_000 + (i % 3 === 2 ? 1 : 0);
    rows.push(entry(at));
  }
  const edge = FROM.getTime() * 1000;
  const end = TO.getTime() * 1000;
  rows.push(
    entry(edge - 1),
    entry(edge),
    entry(end - 1),
    entry(end),
    entry(Date.UTC(2026, 0, 4) * 1000, { clock_out: null }),
    entry(edge + 5_000_000_000, { clock_out: null }),
    entry(end + 1, { clock_out: null }),
    entry(edge + 9, { cancelled_at: written(edge + 99) }),
    entry(edge + 7, { business_id: OTHER }),
    entry(Date.UTC(2026, 6, 1) * 1000, { business_id: OTHER, clock_out: null }),
  );
  return rows;
}

beforeEach(() => {
  db.rows = busy();
  db.asked = [];
});

describe("a business's entries over a span", () => {
  it("are the rows the one read by offset gave, in its order, past PostgREST's 1000 rows", async () => {
    const entries = await getTimeEntries(BUSINESS, FROM, TO);
    expect(entries.map((one) => one.id)).toEqual(oneRead(FROM, TO));
    expect(entries.length).toBeGreaterThan(2600);
    // And one person's, and a span inside it, and one where nothing starts.
    expect(
      (await getTimeEntries(BUSINESS, FROM, TO, NOA)).map((one) => one.id),
    ).toEqual(oneRead(FROM, TO, NOA));
    const inside = {
      from: new Date("2026-09-01T00:00:00Z"),
      to: new Date("2026-09-02T00:00:00Z"),
    };
    expect(
      (await getTimeEntries(BUSINESS, inside.from, inside.to)).map(
        (one) => one.id,
      ),
    ).toEqual(oneRead(inside.from, inside.to));
  });

  it("asks each page after the row before, never at an offset, so each page is its own rows", async () => {
    await getTimeEntries(BUSINESS, FROM, TO);
    const pages = db.asked.filter((one) =>
      one.filters.some(([op, column]) => op === "gte" && column === "clock_in"),
    );
    // Past 2,600 rows start in the span: three pages, the last short.
    const count = startingIn(FROM, TO).length;
    expect(count).toBeGreaterThan(2600);
    expect(pages.map((one) => one.rows)).toEqual([1000, 1000, count - 2000]);
    expect(
      db.asked.every((one) => one.range === null && one.limit === 1000),
    ).toBe(true);
    expect(db.asked.every((one) => one.orders.join() === "clock_in,id")).toBe(
      true,
    );
    // The first page from the span's start, the next ones after the row before.
    expect(pages[0]?.filters.filter(([op]) => op === "or")).toEqual([]);
    const first = await getEntriesStartingIn(BUSINESS, FROM, TO);
    const last = first[999];
    if (!last) throw new Error("no thousandth row");
    expect(pages[1]?.filters).toContainEqual(["gte", "clock_in", last.clockIn]);
    expect(pages[1]?.filters).toContainEqual([
      "or",
      `clock_in.gt.${last.clockIn},id.gt.${last.id}`,
    ]);
    // No `or` of the window itself: the open ones are their own read.
    expect(
      db.asked
        .flatMap((one) => one.filters)
        .filter(
          ([op, text]) => op === "or" && String(text).includes("clock_out"),
        ),
    ).toEqual([]);
  });

  it("goes past a tie at a page's edge: two rows at the same microsecond, the page ending between them", async () => {
    // The span's 1000th and 1001st rows put at one instant: the id goes on.
    const span = startingIn(FROM, TO);
    const thousandth = db.rows.find((row) => row.id === span[999]);
    const next = db.rows.find((row) => row.id === span[1000]);
    if (!thousandth || !next) throw new Error("no edge");
    next.clock_in = thousandth.clock_in;
    const got = await getEntriesStartingIn(BUSINESS, FROM, TO);
    expect(got.map((one) => one.id)).toEqual(startingIn(FROM, TO));
    expect(got[999]?.clockIn).toBe(got[1000]?.clockIn);
  });

  it("reads only the open ones for now to now (who is at work), started before now", async () => {
    const now = new Date("2026-11-20T12:00:00Z");
    const open = await getTimeEntries(BUSINESS, now, now);
    expect(open.map((one) => one.id)).toEqual(oneRead(now, now));
    expect(open.every((one) => one.clockOut === null)).toBe(true);
    // One read: nothing starts in an empty span.
    expect(db.asked).toHaveLength(1);
    expect(db.asked[0]?.filters).toContainEqual(["is", "clock_out", null]);
    expect(db.asked[0]?.filters).toContainEqual([
      "lt",
      "clock_in",
      now.toISOString(),
    ]);
    // And a span that ends before it starts, as the one read did: the open
    // one from just after the window's end lies between its end and its
    // start, so it isn't among them.
    const late = new Date("2026-12-07T00:00:00Z");
    const backwards = await getTimeEntries(BUSINESS, late, now);
    expect(backwards.map((one) => one.id)).toEqual(oneRead(late, now));
    expect(backwards).toHaveLength(2);
  });

  it("reads every open one, whenever it started, for the pay window's request", async () => {
    const open = await getOpenEntries(BUSINESS);
    expect(open.map((one) => one.id)).toEqual(
      db.rows
        .filter(
          (row) =>
            row.business_id === BUSINESS &&
            row.cancelled_at === null &&
            row.clock_out === null,
        )
        .sort((a, b) => compare("clock_in", a.clock_in, b.clock_in))
        .map((row) => String(row.id)),
    );
    expect(open).toHaveLength(3);
  });

  it("starts a page after its row by the microsecond PostgREST wrote, and leaves the row out", () => {
    const row = {
      clock_in: "2026-08-03T05:52:13.123456+00:00",
      id: "00000000-0000-4000-8000-0000000003e8",
    };
    expect(afterEntryFilters(row)).toEqual({
      from: "2026-08-03T05:52:13.123456+00:00",
      or: "clock_in.gt.2026-08-03T05:52:13.123456+00:00,id.gt.00000000-0000-4000-8000-0000000003e8",
    });
    // As the database reads them: the row itself, and one a microsecond
    // before or at its instant with a smaller id, come before; a larger id at
    // its instant, and anything later, after.
    const test = orParts(afterEntryFilters(row).or).map(orPart);
    const startsAfter = (candidate: Row) =>
      compare("clock_in", candidate.clock_in, row.clock_in) >= 0 &&
      test.some((one) => one(candidate));
    expect(startsAfter(row)).toBe(false);
    expect(
      startsAfter({ ...row, id: "00000000-0000-4000-8000-0000000003e7" }),
    ).toBe(false);
    expect(
      startsAfter({
        ...row,
        clock_in: "2026-08-03T05:52:13.123455+00:00",
        id: "f",
      }),
    ).toBe(false);
    expect(
      startsAfter({ ...row, id: "00000000-0000-4000-8000-0000000003e9" }),
    ).toBe(true);
    expect(
      startsAfter({
        ...row,
        clock_in: "2026-08-03T05:52:13.123457+00:00",
        id: "0",
      }),
    ).toBe(true);
  });
});
