import { describe, expect, it } from "vitest";
import { historyMonths } from "./holiday-pay";
import {
  entriesOfSpan,
  type HoursReads,
  hoursWindow,
  LEAST_SLICE_MS,
  type Span,
  slicesOf,
  spansMissing,
} from "./hours-window";
import { payrollReadRange } from "./payroll";
import { addMonths, monthRange, type TimeEntry } from "./time-clock";

const TZ = "Asia/Jerusalem";

/**
 * An entry as the database keeps it: `micros` is its clock_in in
 * microseconds, which the database compares and PostgREST writes out
 * (`2026-08-01T05:00:00.123456+00:00`); JavaScript reads the millisecond.
 */
type Row = TimeEntry & { micros: number };

function row(n: number, micros: number, open = false): Row {
  const ms = Math.floor(micros / 1000);
  const fraction = String(micros % 1_000_000).padStart(6, "0");
  const clockIn = `${new Date(ms).toISOString().slice(0, 19)}.${fraction}+00:00`;
  return {
    micros,
    id: `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`,
    userId: `11111111-1111-4111-a111-${(n % 40).toString(16).padStart(12, "0")}`,
    clockIn,
    clockOut: open ? null : new Date(ms + 8 * 3_600_000).toISOString(),
    source: "punch",
    breaks: [],
    inProof: "scan",
    outProof: open ? null : "scan",
    confirmedAt: null,
    note: null,
    editedBy: null,
    editedAt: null,
    createdAt: null,
    restoredAt: null,
  };
}

const byKey = (a: Row, b: Row) =>
  a.micros - b.micros || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** What `getTimeEntries(from, to)` answered before the window: one read, `clock_in < to and (clock_in >= from or open)`. */
function reference(all: readonly Row[], from: Date, to: Date): string[] {
  return all
    .filter(
      (one) =>
        one.micros < to.getTime() * 1000 &&
        (one.micros >= from.getTime() * 1000 || one.clockOut === null),
    )
    .sort(byKey)
    .map((one) => one.id);
}

/**
 * The reads as the database answers them, counting every row the spans'
 * reads serve (`served`). The open ones come in the open read too, once:
 * at most one a person, the price of answering who is still at work without
 * reading the months before.
 */
function database(all: readonly Row[]) {
  const served = new Map<string, number>();
  const asked = { open: 0, between: [] as Span[] };
  const serve = (rows: Row[]) => {
    for (const one of rows) served.set(one.id, (served.get(one.id) ?? 0) + 1);
    return rows;
  };
  const reads: HoursReads = {
    open: async () => {
      asked.open += 1;
      return all.filter((one) => one.clockOut === null).sort(byKey);
    },
    between: async (from, to) => {
      asked.between.push({ from: from.getTime(), to: to.getTime() });
      return serve(
        all
          .filter(
            (one) =>
              one.micros >= from.getTime() * 1000 &&
              one.micros < to.getTime() * 1000,
          )
          .sort(byKey),
      );
    },
  };
  return { reads, served, asked };
}

/** A busy business's hours from April to November 2026: ties, odd microseconds, open entries old and new. */
function business(): Row[] {
  const start = Date.UTC(2026, 3, 1) * 1000;
  const rows: Row[] = [];
  let n = 0;
  for (let i = 0; i < 2400; i += 1) {
    // About 11 a day, some at the very same moment, some a microsecond apart.
    const micros = start + Math.floor(i / 3) * 2_400_000_000 + (i % 3) * 7;
    rows.push(row(n++, micros, i % 997 === 0));
  }
  // Exactly on a month's first instant in Jerusalem, and a microsecond before.
  const august = monthRange("2026-08", TZ).from.getTime() * 1000;
  rows.push(row(n++, august), row(n++, august), row(n++, august - 1));
  // Open from long before any window, and open at the end.
  rows.push(row(n++, Date.UTC(2026, 0, 5) * 1000, true));
  rows.push(row(n++, Date.UTC(2026, 10, 29, 6) * 1000 + 999, true));
  return rows;
}

/** The pay window of `month` (the hours engine's, with its history months), as the pay screens read it. */
const windowOf = (month: string) =>
  payrollReadRange(month, TZ, historyMonths(month).from);

describe("the spans not read yet", () => {
  const s = (from: number, to: number): Span => ({ from, to });

  it("is all of it when nothing was read, and nothing for an empty or backwards span", () => {
    expect(spansMissing([], s(10, 20))).toEqual([s(10, 20)]);
    expect(spansMissing([], s(10, 10))).toEqual([]);
    expect(spansMissing([s(0, 100)], s(20, 10))).toEqual([]);
  });

  it("leaves out what was read, in any order, and keeps the gaps oldest first", () => {
    expect(spansMissing([s(40, 50), s(12, 20)], s(10, 60))).toEqual([
      s(10, 12),
      s(20, 40),
      s(50, 60),
    ]);
    // Covered whole, by one or by two that touch.
    expect(spansMissing([s(0, 100)], s(10, 60))).toEqual([]);
    expect(spansMissing([s(30, 60), s(10, 30)], s(10, 60))).toEqual([]);
    // Overlapping reads, one inside another, and empty ones.
    expect(
      spansMissing([s(10, 40), s(15, 20), s(35, 45), s(50, 50)], s(0, 60)),
    ).toEqual([s(0, 10), s(45, 60)]);
    // Reads beside it, touching its edges, take nothing from it.
    expect(spansMissing([s(0, 10), s(60, 70)], s(10, 60))).toEqual([s(10, 60)]);
  });
});

describe("the slices of a span", () => {
  const DAY = 86_400_000;
  const s = (from: number, to: number): Span => ({ from, to });

  /** One after another from the span's start, the last ending at its end, each whole milliseconds. */
  function expectCut(slices: readonly Span[], span: Span) {
    expect(slices[0]?.from).toBe(span.from);
    expect(slices.at(-1)?.to).toBe(span.to);
    slices.forEach((slice, index) => {
      expect(slice.to).toBeGreaterThan(slice.from);
      expect(Number.isInteger(slice.from) && Number.isInteger(slice.to)).toBe(
        true,
      );
      if (index > 0) expect(slice.from).toBe(slices[index - 1]?.to);
    });
  }

  it("cuts a long span into at most so many, a week each at least, one after another to its end", () => {
    // The pay window at 300: four months, as eight slices of about a fortnight.
    const window = windowOf("2026-11");
    const span = toSpan(window);
    const eight = slicesOf(span, 8);
    expect(eight).toHaveLength(8);
    expectCut(eight, span);
    const sizes = eight.map((one) => one.to - one.from);
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThan(8);
    // Three weeks and a bit: three slices, never shorter than a week.
    const weeks = s(0, 3 * 7 * DAY + 5 * DAY);
    const three = slicesOf(weeks, 8);
    expect(three).toHaveLength(3);
    expectCut(three, weeks);
    for (const one of three) {
      expect(one.to - one.from).toBeGreaterThanOrEqual(LEAST_SLICE_MS);
    }
    // An odd length: whole milliseconds, the rest in the last.
    const odd = s(1_000, 1_000 + 8 * LEAST_SLICE_MS + 7);
    const cut = slicesOf(odd, 8);
    expect(cut).toHaveLength(8);
    expectCut(cut, odd);
    expect(cut.at(-1)?.to).toBe(odd.to);
  });

  it("keeps a span shorter than two weeks whole, and gives none for an empty or backwards one", () => {
    expect(slicesOf(s(0, 5 * DAY), 8)).toEqual([s(0, 5 * DAY)]);
    expect(slicesOf(s(0, 13 * DAY), 8)).toEqual([s(0, 13 * DAY)]);
    expect(slicesOf(s(0, 1), 8)).toEqual([s(0, 1)]);
    expect(slicesOf(s(10, 10), 8)).toEqual([]);
    expect(slicesOf(s(20, 10), 8)).toEqual([]);
  });

  it("reads a span whole for one slice, or for no number of them", () => {
    const span = toSpan(windowOf("2026-11"));
    for (const most of [1, 0, -3, 0.5, Number.NaN]) {
      expect(slicesOf(span, most)).toEqual([span]);
    }
    expect(slicesOf(span, 2.9)).toHaveLength(2);
  });
});

describe("a span's entries from what was read", () => {
  const all = business();
  const aug = monthRange("2026-08", TZ);
  const span = { from: aug.from.getTime(), to: aug.to.getTime() };

  it("are the open ones that started before it, then those that start in it, once each", () => {
    const parts = [
      { from: span.from - 86_400_000, to: span.from + 10 * 86_400_000 },
      { from: span.from + 10 * 86_400_000, to: span.to + 86_400_000 },
    ].map((part) => ({
      span: part,
      entries: all
        .filter(
          (one) =>
            one.micros >= part.from * 1000 && one.micros < part.to * 1000,
        )
        .sort(byKey),
    }));
    const open = all.filter((one) => one.clockOut === null).sort(byKey);
    // The parts given newest first: they are put in order.
    const got = entriesOfSpan(open, [...parts].reverse(), span);
    expect(got.map((one) => one.id)).toEqual(reference(all, aug.from, aug.to));
    // The first instant of the month is in it, a microsecond before isn't.
    const first = all.filter((one) => one.micros === span.from * 1000);
    expect(first).toHaveLength(2);
    for (const one of first) expect(got).toContain(one);
    expect(got.map((one) => Date.parse(one.clockIn))).not.toContain(
      span.from - 1,
    );
    expect(
      all.filter((one) => one.micros === span.from * 1000 - 1),
    ).toHaveLength(1);
    expect(got.map((one) => one.id)).not.toContain(
      all.find((one) => one.micros === span.from * 1000 - 1)?.id,
    );
  });

  it("are the open ones that started before its end for a span that ends before it starts (now to now)", () => {
    const now = Date.UTC(2026, 10, 29, 12);
    const open = all.filter((one) => one.clockOut === null).sort(byKey);
    expect(
      entriesOfSpan(open, [], { from: now, to: now }).map((one) => one.id),
    ).toEqual(reference(all, new Date(now), new Date(now)));
    expect(
      entriesOfSpan(open, [], { from: now + 1000, to: now }).map(
        (one) => one.id,
      ),
    ).toEqual(reference(all, new Date(now + 1000), new Date(now)));
    // One open since the 29th's morning lies between its end and its start:
    // before its end it isn't, so it isn't among them.
    const from = Date.UTC(2026, 11, 1);
    const to = Date.UTC(2026, 10, 29);
    const got = entriesOfSpan(open, [], { from, to }).map((one) => one.id);
    expect(got).toEqual(reference(all, new Date(from), new Date(to)));
    const between = open.filter((one) => {
      const at = Date.parse(one.clockIn);
      return at >= to && at < from;
    });
    expect(between).toHaveLength(1);
    expect(got).not.toContain(between[0]?.id);
  });
});

describe("the hours read once for a request", () => {
  const all = business();
  const month = "2026-11";
  const before = addMonths(month, -1);

  /** Every ask answered as before, and no row read twice. */
  async function asks(spans: readonly { from: Date; to: Date }[], slices = 1) {
    const db = database(all);
    const window = hoursWindow(db.reads, { slices });
    const got = await Promise.all(
      spans.map((span) => window.entries(span.from, span.to)),
    );
    got.forEach((entries, index) => {
      const span = spans[index];
      if (!span) throw new Error("no span");
      expect(entries.map((one) => one.id)).toEqual(
        reference(all, span.from, span.to),
      );
    });
    expect([...db.served.values()].every((times) => times === 1)).toBe(true);
    expect(db.asked.open).toBe(1);
    return db;
  }

  it("reads the pay screen's month, its window and the window of the month before once (/clock/pay)", async () => {
    const db = await asks([
      monthRange(month, TZ),
      windowOf(month),
      windowOf(month),
      windowOf(before),
    ]);
    // Every row the three need, and none of the rest.
    const union = {
      from: windowOf(before).from,
      to: windowOf(month).to,
    };
    const needed = all
      .filter(
        (one) =>
          one.micros >= union.from.getTime() * 1000 &&
          one.micros < union.to.getTime() * 1000,
      )
      .map((one) => one.id);
    expect(new Set(db.served.keys())).toEqual(new Set(needed));
    expect(spansMissing(db.asked.between, toSpan(union))).toEqual([]);
  });

  it("reads Today's pay card once: the months it sums and the engine's window (Today, as the accountant)", async () => {
    const db = await asks([
      {
        from: monthRange(addMonths(month, -3), TZ).from,
        to: monthRange(month, TZ).to,
      },
      windowOf(month),
    ]);
    // The months it sums are inside the window: what is read is the window.
    const window = windowOf(month);
    const read = db.asked.between.reduce(
      (sum, span) => sum + (span.to - span.from),
      0,
    );
    expect(read).toBe(window.to.getTime() - window.from.getTime());
  });

  it("reads the file for payroll's month, then the closed month before, by its missing part alone (the export)", async () => {
    const db = database(all);
    const window = hoursWindow(db.reads);
    const now = await window.entries(windowOf(month).from, windowOf(month).to);
    expect(now.map((one) => one.id)).toEqual(
      reference(all, windowOf(month).from, windowOf(month).to),
    );
    const asked = db.asked.between.length;
    const then = await window.entries(
      windowOf(before).from,
      windowOf(before).to,
    );
    expect(then.map((one) => one.id)).toEqual(
      reference(all, windowOf(before).from, windowOf(before).to),
    );
    expect(db.asked.between.slice(asked)).toEqual([
      toSpan({ from: windowOf(before).from, to: windowOf(month).from }),
    ]);
    expect([...db.served.values()].every((times) => times === 1)).toBe(true);
  });

  it("answers any asks, at once or one after another, as one read each did", async () => {
    // A fixed sequence of spans, deterministic, over the eight months.
    let seed = 7;
    const next = () => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed / 2_147_483_648;
    };
    const start = Date.UTC(2026, 2, 20);
    const length = Date.UTC(2026, 11, 5) - start;
    for (let round = 0; round < 60; round += 1) {
      const spans = Array.from({ length: 1 + Math.floor(next() * 5) }, () => {
        const a = start + Math.floor(next() * length);
        const b = start + Math.floor(next() * length);
        // Now and then a span that ends where it starts, or before.
        return next() < 0.15
          ? { from: new Date(a), to: new Date(a) }
          : { from: new Date(Math.min(a, b)), to: new Date(Math.max(a, b)) };
      });
      await asks(spans);
      // And one after another, on a window of its own.
      const db = database(all);
      const window = hoursWindow(db.reads);
      for (const span of spans) {
        expect(
          (await window.entries(span.from, span.to)).map((one) => one.id),
        ).toEqual(reference(all, span.from, span.to));
      }
      expect([...db.served.values()].every((times) => times === 1)).toBe(true);
    }
  });

  it("answers every ask as before in eight slices, each a read of its own, all at once (the business's window)", async () => {
    // The pay screen's asks: the window first, cut in eight, then what the
    // month before adds, cut as its own gap.
    const db = await asks(
      [windowOf(month), monthRange(month, TZ), windowOf(before)],
      8,
    );
    const first = toSpan(windowOf(month));
    const gap = { from: toSpan(windowOf(before)).from, to: first.from };
    expect(db.asked.between).toEqual([
      ...slicesOf(first, 8),
      ...slicesOf(gap, 8),
    ]);
    // Today's pay card, as the accountant: the months it sums in eight,
    // then the window's edges beyond them, each a gap of its own.
    const months = {
      from: monthRange(addMonths(month, -3), TZ).from,
      to: monthRange(month, TZ).to,
    };
    const today = await asks([months, windowOf(month)], 8);
    expect(today.asked.between).toEqual([
      ...slicesOf(toSpan(months), 8),
      ...spansMissing([toSpan(months)], toSpan(windowOf(month))).flatMap(
        (edge) => slicesOf(edge, 8),
      ),
    ]);
    expect(spansMissing(today.asked.between, toSpan(windowOf(month)))).toEqual(
      [],
    );
    // The same asks, at once or one after another, as the sets above.
    let seed = 11;
    const next = () => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed / 2_147_483_648;
    };
    const start = Date.UTC(2026, 2, 20);
    const length = Date.UTC(2026, 11, 5) - start;
    for (let round = 0; round < 40; round += 1) {
      const spans = Array.from({ length: 1 + Math.floor(next() * 4) }, () => {
        const a = start + Math.floor(next() * length);
        const b = start + Math.floor(next() * length);
        return { from: new Date(Math.min(a, b)), to: new Date(Math.max(a, b)) };
      });
      await asks(spans, 8);
      const one = database(all);
      const window = hoursWindow(one.reads, { slices: 8 });
      for (const span of spans) {
        expect(
          (await window.entries(span.from, span.to)).map((row) => row.id),
        ).toEqual(reference(all, span.from, span.to));
      }
      expect([...one.served.values()].every((times) => times === 1)).toBe(true);
    }
  });

  it("puts an entry at a slice's edge, or a microsecond either side, in one slice alone", async () => {
    const window = windowOf(month);
    const edges = slicesOf(toSpan(window), 8)
      .slice(1)
      .map((one) => one.from);
    let n = 90_000;
    const rows = [
      ...all,
      ...edges.flatMap((edge) => [
        row(n++, edge * 1000 - 1),
        row(n++, edge * 1000),
        row(n++, edge * 1000),
        row(n++, edge * 1000 + 1),
      ]),
    ];
    const db = database(rows);
    const got = await hoursWindow(db.reads, { slices: 8 }).entries(
      window.from,
      window.to,
    );
    expect(got.map((one) => one.id)).toEqual(
      reference(rows, window.from, window.to),
    );
    expect([...db.served.values()].every((times) => times === 1)).toBe(true);
  });

  it("keeps an entry once when two slices both serve it (its start moved between their reads)", async () => {
    const window = windowOf(month);
    const [first, second] = slicesOf(toSpan(window), 8);
    if (!first || !second) throw new Error("no slices");
    const moved = row(95_000, (first.to - 3_600_000) * 1000);
    const later = {
      ...moved,
      micros: (second.from + 3_600_000) * 1000,
      clockIn: new Date(second.from + 3_600_000).toISOString(),
    };
    const reads: HoursReads = {
      open: async () => [],
      between: async (from) =>
        from.getTime() === first.from
          ? [moved]
          : from.getTime() === second.from
            ? [later]
            : [],
    };
    const got = await hoursWindow(reads, { slices: 8 }).entries(
      window.from,
      window.to,
    );
    expect(got).toEqual([moved]);
  });

  it("answers the open ones alone, read once, for now to now (who is at work)", async () => {
    const now = new Date(Date.UTC(2026, 10, 29, 12));
    const db = await asks([
      { from: now, to: now },
      { from: now, to: now },
    ]);
    expect(db.asked.between).toEqual([]);
  });

  it("fails every ask that waits on a read that failed", async () => {
    const failure = new Error("canceling statement due to statement timeout");
    const window = hoursWindow({
      open: async () => [],
      between: async () => {
        throw failure;
      },
    });
    const span = windowOf(month);
    await expect(
      Promise.all([
        window.entries(span.from, span.to),
        window.entries(monthRange(month, TZ).from, monthRange(month, TZ).to),
      ]),
    ).rejects.toBe(failure);
  });
});

function toSpan(span: { from: Date; to: Date }): Span {
  return { from: span.from.getTime(), to: span.to.getTime() };
}
