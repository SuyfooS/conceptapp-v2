import { describe, expect, it } from "vitest";
import {
  busiestDay,
  busyGrid,
  CHART_TONES,
  changeOf,
  chartTicks,
  clockBusySchema,
  coveragePerDay,
  coverageRowSchema,
  hoursCompared,
  hoursRowSchema,
  insightsWindow,
  listOrderRowSchema,
  listStatus,
  listStatusRowSchema,
  minutesPerDay,
  ordersInsightSchema,
  ordersSeries,
  roundCells,
  soleTopDay,
  staffedCells,
  wholeHours,
  worthChecking,
} from "./insights";

describe("insightsWindow", () => {
  it("opens the week so far, from the business's first day, and compares as many days", () => {
    // Wednesday 10 February 2027; weeks start on Sunday.
    const w = insightsWindow("week", undefined, "2027-02-10", 0);
    expect(w.start).toBe("2027-02-07");
    expect(w.end).toBe("2027-02-10");
    expect(w.days).toEqual([
      "2027-02-07",
      "2027-02-08",
      "2027-02-09",
      "2027-02-10",
    ]);
    expect(w.previous).toEqual({ start: "2027-01-31", end: "2027-02-03" });
    expect(w.current).toBe(true);
    expect(w.before).toBe("2027-01-31");
    expect(w.after).toBeNull();
  });

  it("starts the week on Monday where the business does", () => {
    const w = insightsWindow("week", "2027-02-10", "2027-02-10", 1);
    expect(w.start).toBe("2027-02-08");
  });

  it("shows a past week whole, with the next one to go to", () => {
    const w = insightsWindow("week", "2027-01-27", "2027-02-10", 0);
    expect(w.start).toBe("2027-01-24");
    expect(w.end).toBe("2027-01-30");
    expect(w.days).toHaveLength(7);
    expect(w.current).toBe(false);
    expect(w.after).toBe("2027-01-31");
  });

  it("never opens a day after today, nor something that isn't a date", () => {
    expect(insightsWindow("week", "2027-03-01", "2027-02-10", 0).start).toBe(
      "2027-02-07",
    );
    expect(insightsWindow("week", "nope", "2027-02-10", 0).start).toBe(
      "2027-02-07",
    );
    expect(insightsWindow("week", "2027-02-31", "2027-02-10", 0).end).toBe(
      "2027-02-10",
    );
  });

  it("opens the month so far and compares the same days of the month before", () => {
    const w = insightsWindow("month", undefined, "2027-03-10", 0);
    expect(w.start).toBe("2027-03-01");
    expect(w.end).toBe("2027-03-10");
    expect(w.days).toHaveLength(10);
    expect(w.previous).toEqual({ start: "2027-02-01", end: "2027-02-10" });
  });

  it("stops the month before at its last day when this one is longer", () => {
    const w = insightsWindow("month", "2027-03-20", "2027-04-02", 0);
    expect(w.end).toBe("2027-03-31");
    expect(w.previous).toEqual({ start: "2027-02-01", end: "2027-02-28" });
    expect(w.after).toBe("2027-04-01");
  });

  it("never asks the database for more than its 93 days", () => {
    for (const period of ["week", "month"] as const) {
      const w = insightsWindow(period, "2027-01-31", "2027-02-10", 0);
      const span =
        (Date.parse(w.end) - Date.parse(w.previous.start)) / 86_400_000 + 1;
      expect(span).toBeLessThanOrEqual(93);
    }
  });
});

describe("ordersSeries", () => {
  const days = ["2027-02-07", "2027-02-08"];
  const row = (d: string, list: string, lines: number) =>
    listOrderRowSchema.parse({
      day: d,
      list,
      name: `L ${list}`,
      lists: 1,
      lines,
      quantity: lines,
    });

  it("counts the times an item was asked, per list and day, most asked first", () => {
    const out = ordersSeries(
      [
        row(days[0] as string, "a", 2),
        row(days[1] as string, "b", 5),
        row(days[1] as string, "a", 1),
      ],
      days,
    );
    expect(out.series.map((s) => s.key)).toEqual(["b", "a"]);
    expect(out.series[1]?.values).toEqual([2, 1]);
    expect(out.totals).toEqual([2, 6]);
    expect(out.total).toBe(8);
  });

  it("adds what is past the colours into the rest", () => {
    const rows = ["a", "b", "c", "d", "e"].map((k, i) =>
      row(days[0] as string, k, 10 - i),
    );
    const out = ordersSeries(rows, days);
    expect(out.series).toHaveLength(CHART_TONES);
    const rest = out.series.at(-1);
    expect(rest?.name).toBeNull();
    expect(rest?.total).toBe(7 + 6);
    expect(out.total).toBe(10 + 9 + 8 + 7 + 6);
  });

  it("leaves out days outside the window and lists that asked nothing", () => {
    const out = ordersSeries(
      [row("2027-01-01", "a", 3), row(days[0] as string, "b", 0)],
      days,
    );
    expect(out.series).toEqual([]);
    expect(out.total).toBe(0);
  });
});

describe("listStatus", () => {
  it("adds up how lists ended, open ones apart", () => {
    const rows = [
      {
        day: "2027-02-07",
        list: "a",
        name: "Open",
        onTime: 2,
        late: 1,
        missed: 0,
        open: 0,
      },
      {
        day: "2027-02-08",
        list: "a",
        name: "Open",
        onTime: 1,
        late: 0,
        missed: 1,
        open: 1,
      },
      {
        day: "2027-02-08",
        list: "b",
        name: "Close",
        onTime: 1,
        late: 0,
        missed: 0,
        open: 0,
      },
    ].map((r) => listStatusRowSchema.parse(r));
    const out = listStatus(rows);
    expect(out.all).toEqual({
      onTime: 4,
      late: 1,
      missed: 1,
      open: 1,
      ended: 6,
    });
    expect(out.lists.map((l) => [l.key, l.ended, l.onTime])).toEqual([
      ["a", 5, 3],
      ["b", 1, 1],
    ]);
  });
});

describe("minutesPerDay", () => {
  it("puts each day's minutes in its place, zero where nothing was recorded", () => {
    const rows = [
      hoursRowSchema.parse({ day: "2027-02-08", minutes: 555, people: 2 }),
    ];
    expect(minutesPerDay(rows, ["2027-02-07", "2027-02-08"])).toEqual({
      minutes: [0, 555],
      people: [0, 2],
      total: 555,
    });
  });
});

describe("coveragePerDay", () => {
  const row = (day: string, over: Partial<Record<string, number>> = {}) =>
    coverageRowSchema.parse({
      day,
      shifts: 0,
      needed: 0,
      filled: 0,
      short: 0,
      away: 0,
      swaps_asked: 0,
      swaps_approved: 0,
      swaps_waiting: 0,
      swaps_lapsed: 0,
      ...over,
    });

  it("puts each day in its place, what is still open beside what is filled, and sums the period", () => {
    const rows = [
      row("2027-02-07", {
        shifts: 2,
        needed: 4,
        filled: 3,
        short: 1,
        away: 1,
        swaps_asked: 4,
        swaps_approved: 1,
        swaps_waiting: 1,
        swaps_lapsed: 1,
      }),
      row("2027-02-09", { shifts: 1, needed: 3, short: 1 }),
    ];
    expect(
      coveragePerDay(rows, ["2027-02-07", "2027-02-08", "2027-02-09"]),
    ).toEqual({
      filled: [3, 0, 0],
      missing: [1, 0, 3],
      short: [1, 0, 1],
      away: [1, 0, 0],
      awayCounted: true,
      total: {
        shifts: 3,
        needed: 7,
        filled: 3,
        short: 2,
        away: 1,
        swapsAsked: 4,
        swapsApproved: 1,
        swapsWaiting: 1,
        swapsLapsed: 1,
      },
    });
  });

  it("leaves out a row for a day outside the window", () => {
    const c = coveragePerDay(
      [row("2027-02-01", { shifts: 1, needed: 2, filled: 2 })],
      ["2027-02-07"],
    );
    expect(c.total.needed).toBe(0);
    expect(c.filled).toEqual([0]);
  });

  it("refuses a negative count from the database", () => {
    expect(() => row("2027-02-07", { needed: -1 })).toThrow();
  });

  it("says when days away aren't counted, with the clock off", () => {
    expect(coveragePerDay([], ["2027-02-07"], false).awayCounted).toBe(false);
  });
});

describe("numbers in words", () => {
  it("rounds minutes to whole hours", () => {
    expect(wholeHours(555)).toBe(9);
    expect(wholeHours(29)).toBe(0);
  });

  it("says a change only when there is something to compare", () => {
    expect(changeOf(0, 0)).toBeNull();
    expect(changeOf(5, 0)).toEqual({ by: 5, way: "up" });
    expect(changeOf(3, 8)).toEqual({ by: 5, way: "down" });
    expect(changeOf(4, 4)).toEqual({ by: 0, way: "same" });
  });

  it("finds the day that asked most, the first on a tie", () => {
    expect(busiestDay([1, 4, 4], ["a", "b", "c"])).toBe("b");
    expect(busiestDay([0, 0], ["a", "b"])).toBeNull();
  });

  it("names the day with the most only when no other day has as many", () => {
    expect(soleTopDay([1, 4, 2], ["a", "b", "c"])).toEqual({
      day: "b",
      only: false,
    });
    expect(soleTopDay([1, 4, 4], ["a", "b", "c"])).toBeNull();
    expect(soleTopDay([0, 0], ["a", "b"])).toBeNull();
    expect(soleTopDay([0, 3, 0], ["a", "b", "c"])).toEqual({
      day: "b",
      only: true,
    });
  });

  it("draws whole gridlines that reach the highest value", () => {
    for (const max of [1, 3, 7, 10, 12, 48, 99, 130, 1234]) {
      const ticks = chartTicks(max);
      expect(ticks[0]).toBe(0);
      expect(ticks.at(-1)).toBeGreaterThanOrEqual(max);
      expect(ticks.every(Number.isInteger)).toBe(true);
      expect(ticks.length).toBeLessThanOrEqual(6);
    }
    expect(chartTicks(0)).toEqual([0]);
  });
});

describe("hoursCompared", () => {
  it("compares the days both stretches have", () => {
    expect(
      hoursCompared({
        minutes: [600, 300],
        previous: [600, 600],
        partialLast: false,
      }),
    ).toEqual({ now: 900, before: 1200 });
    // A month of 31 days against one of 28: the first 28 of each.
    expect(
      hoursCompared({
        minutes: Array(31).fill(60),
        previous: Array(28).fill(60),
        partialLast: false,
      }),
    ).toEqual({ now: 28 * 60, before: 28 * 60 });
  });

  it("leaves today out of both sides while the period is under way", () => {
    expect(
      hoursCompared({
        minutes: [600, 600, 60],
        previous: [600, 600, 600],
        partialLast: true,
      }),
    ).toEqual({ now: 1200, before: 1200 });
    // Today alone: nothing to compare yet.
    expect(
      hoursCompared({ minutes: [180], previous: [600], partialLast: true }),
    ).toEqual({ now: 0, before: 0 });
  });
});

describe("worthChecking", () => {
  const days = [
    "2027-02-07",
    "2027-02-08",
    "2027-02-09",
    "2027-02-10",
    "2027-02-11",
  ];
  const none = { nextWeek: null, lists: null, orders: null };
  const list = (key: string, name: string, late: number, missed: number) => ({
    key,
    name,
    onTime: 4,
    late,
    missed,
    open: 0,
    ended: 4 + late + missed,
  });

  it("says nothing when nothing stands out, or nothing is seen", () => {
    expect(worthChecking(none)).toEqual([]);
    expect(
      worthChecking({
        nextWeek: { start: "2027-02-14", short: 0 },
        lists: [list("a", "פתיחה", 1, 1)],
        orders: { totals: [5, 5, 6, 5, 6], days },
      }),
    ).toEqual([]);
  });

  it("puts next week's short shifts first, then lists and a busy day, three at most", () => {
    const found = worthChecking({
      nextWeek: { start: "2027-02-14", short: 2 },
      lists: [list("a", "פתיחה", 2, 1), list("b", "סגירה", 3, 1)],
      orders: { totals: [4, 5, 12, 5, 4], days },
    });
    expect(found).toEqual([
      { kind: "nextWeek", week: "2027-02-14", short: 2 },
      { kind: "late", list: "b", name: "סגירה", late: 4, ended: 8 },
      { kind: "late", list: "a", name: "פתיחה", late: 3, ended: 7 },
    ]);
  });

  it("counts a list late or not done, and names two at most", () => {
    const found = worthChecking({
      ...none,
      lists: [
        list("a", "א", 0, 3),
        list("b", "ב", 3, 0),
        list("c", "ג", 5, 0),
        list("d", "ד", 2, 0),
      ],
    });
    expect(found.map((f) => f.kind === "late" && f.list)).toEqual(["c", "a"]);
  });

  it("names a day that asked half as much again as a usual day", () => {
    const busy = (totals: number[]) =>
      worthChecking({ ...none, orders: { totals, days } });
    expect(busy([4, 5, 8, 5, 4])).toEqual([
      { kind: "busy", day: "2027-02-09", ratio: 1.6 },
    ]);
    // The ratio is cut down to one decimal, never rounded up.
    expect(busy([6, 6, 10, 6, 0])).toEqual([
      { kind: "busy", day: "2027-02-09", ratio: 1.6 },
    ]);
    expect(busy([4, 5, 7, 5, 4])).toEqual([]);
    // Two days share the most: neither is named.
    expect(busy([4, 9, 9, 4, 4])).toEqual([]);
    // Too few days that asked for a usual day.
    expect(busy([2, 0, 9, 0, 2])).toEqual([]);
  });
});

// What public.insights_orders gives (A4a), as the database writes it.
describe("ordersInsightSchema", () => {
  const read = {
    dayEnds: "05:00",
    days: [{ day: "2027-02-07", rounds: 3, quantity: 8 }],
    busy: [
      { weekday: 0, hour: 1, rounds: 1, quantity: 4 },
      { weekday: 0, hour: 12, rounds: 2, quantity: 4 },
    ],
    dishes: [
      {
        item: "6f1c1e0a-9f4e-4d55-8f39-2f1e7c0b9a11",
        name: "בירה",
        lines: 1,
        quantity: 4,
      },
    ],
  };

  it("reads the days, the grid and the dishes", () => {
    expect(ordersInsightSchema.parse(read)).toEqual(read);
    const none = { dayEnds: "04:30", days: [], busy: [], dishes: [] };
    expect(ordersInsightSchema.parse(none)).toEqual(none);
  });

  it("refuses an hour or a weekday the clock doesn't have", () => {
    const at = (cell: { weekday: number; hour: number }) =>
      ordersInsightSchema.safeParse({
        ...read,
        busy: [{ ...cell, rounds: 1, quantity: 1 }],
      }).success;
    expect(at({ weekday: 6, hour: 23 })).toBe(true);
    expect(at({ weekday: 7, hour: 1 })).toBe(false);
    expect(at({ weekday: 0, hour: 24 })).toBe(false);
    expect(
      ordersInsightSchema.safeParse({ ...read, dayEnds: "5:00" }).success,
    ).toBe(false);
  });
});

// The busy hours' grid (A4b): rows from the week's first day, hours from
// when the business day ends, only the span that sent anything.
describe("busyGrid", () => {
  const busy = [
    { weekday: 0, hour: 1, rounds: 1, quantity: 4 },
    { weekday: 0, hour: 12, rounds: 2, quantity: 4 },
    { weekday: 5, hour: 20, rounds: 5, quantity: 12 },
    { weekday: 5, hour: 21, rounds: 3, quantity: 7 },
  ];

  it("lays the week out from its first day, the hours from the day's end", () => {
    const grid = busyGrid({
      cells: roundCells(busy),
      dayEnds: "05:00",
      weekStartsOn: 0,
    });
    expect(grid.weekdays).toEqual([0, 1, 2, 3, 4, 5, 6]);
    // 12:00 to 01:00 of the night after: 14 hours.
    expect(grid.hours).toEqual([
      12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 0, 1,
    ]);
    expect(grid.values[0]).toEqual([2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
    expect(grid.values[5]?.slice(8, 10)).toEqual([5, 3]);
    expect(grid.values[1]?.every((n) => n === 0)).toBe(true);
    expect(grid.total).toBe(11);
    expect(grid.busiest).toEqual({ weekday: 5, hour: 20, value: 5 });
    expect(grid.minute).toBe(0);
  });

  it("starts the week where the business does", () => {
    const grid = busyGrid({
      cells: roundCells(busy),
      dayEnds: "04:30",
      weekStartsOn: 1,
    });
    expect(grid.weekdays).toEqual([1, 2, 3, 4, 5, 6, 0]);
    expect(grid.values[6]?.[0]).toBe(2);
    // Each hour from half past, as the day ends.
    expect(grid.minute).toBe(30);
  });

  it("names no busiest hour on a tie, and draws nothing when nothing was sent", () => {
    const tie = busyGrid({
      cells: roundCells([
        ...busy,
        { weekday: 4, hour: 19, rounds: 5, quantity: 9 },
      ]),
      dayEnds: "05:00",
      weekStartsOn: 0,
    });
    expect(tie.busiest).toBeNull();
    const none = busyGrid({ cells: [], dayEnds: "05:00", weekStartsOn: 0 });
    expect(none.hours).toEqual([]);
    expect(none.values).toEqual([[], [], [], [], [], [], []]);
    expect(none.total).toBe(0);
    expect(none.busiest).toBeNull();
  });
});

describe("clockBusySchema", () => {
  it("takes the clock's cells, and refuses an hour the window never had", () => {
    const busy = [{ weekday: 5, hour: 20, minutes: 390, hours: 1 }];
    expect(clockBusySchema.parse({ busy })).toEqual({ busy });
    expect(() =>
      clockBusySchema.parse({ busy: [{ ...busy[0], hours: 0 }] }),
    ).toThrow();
    expect(() =>
      clockBusySchema.parse({ busy: [{ ...busy[0], hour: 24 }] }),
    ).toThrow();
  });
});

describe("staffedCells", () => {
  it("says how many were at work on average, to a tenth", () => {
    const { cells, dayStarts } = staffedCells([
      { weekday: 0, hour: 8, minutes: 120, hours: 1 },
      { weekday: 0, hour: 9, minutes: 200, hours: 2 },
      { weekday: 5, hour: 12, minutes: 20, hours: 3 },
    ]);
    expect(cells).toEqual([
      { weekday: 0, hour: 8, value: 2 },
      { weekday: 0, hour: 9, value: 1.7 },
      { weekday: 5, hour: 12, value: 0.1 },
    ]);
    // Nobody from 13:00 to 07:59: the day starts at 08:00.
    expect(dayStarts).toBe("08:00");
  });

  it("keeps a night past midnight on the evening it began", () => {
    const { cells, dayStarts } = staffedCells([
      { weekday: 5, hour: 18, minutes: 240, hours: 1 },
      { weekday: 5, hour: 23, minutes: 360, hours: 1 },
      { weekday: 6, hour: 0, minutes: 300, hours: 1 },
      { weekday: 6, hour: 1, minutes: 120, hours: 1 },
      { weekday: 0, hour: 0, minutes: 60, hours: 1 },
    ]);
    // Nobody from 02:00 to 17:59: Friday's night stays Friday's, and
    // Saturday's past midnight is Saturday's.
    expect(dayStarts).toBe("18:00");
    expect(cells.map(({ weekday, hour }) => [weekday, hour])).toEqual([
      [5, 18],
      [5, 23],
      [5, 0],
      [5, 1],
      [6, 0],
    ]);
    const grid = busyGrid({ cells, dayEnds: dayStarts, weekStartsOn: 0 });
    expect(grid.hours).toEqual([18, 19, 20, 21, 22, 23, 0, 1]);
    expect(grid.values[5]).toEqual([4, 0, 0, 0, 0, 6, 5, 2]);
    expect(grid.busiest).toEqual({ weekday: 5, hour: 23, value: 6 });
  });

  it("starts at the quietest hour when someone is always at work, and at midnight with nobody", () => {
    const always = Array.from({ length: 24 }, (_, hour) => ({
      weekday: 1,
      hour,
      minutes: hour === 4 ? 60 : 180,
      hours: 1,
    }));
    expect(staffedCells(always).dayStarts).toBe("04:00");
    expect(staffedCells([])).toEqual({ cells: [], dayStarts: "00:00" });
  });
});
