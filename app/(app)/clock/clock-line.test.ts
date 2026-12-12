import { beforeEach, describe, expect, it, vi } from "vitest";

// The clock's row on Today (fix F6): shifts to fix first, then how many
// entries wait for the person's approval, then where they stand. The number
// waiting is counted in the database (`countEntriesToConfirm`, at most four
// groups) and asked beside the open entries, not after them; until Migrate
// brings the count, the entries themselves are counted as before. With the
// database stood in for, and React's `cache` stood in for by one that
// remembers per request as the server's does.

vi.mock("server-only", () => ({}));

const scope = vi.hoisted(() => {
  let memo = new Map<unknown, Map<string, unknown>>();
  return {
    reset: () => {
      memo = new Map();
    },
    cache:
      <A extends unknown[], R>(fn: (...args: A) => R) =>
      (...args: A): R => {
        const byFn = memo.get(fn) ?? new Map<string, unknown>();
        memo.set(fn, byFn);
        const key = JSON.stringify(args);
        if (!byFn.has(key)) byFn.set(key, fn(...args));
        return byFn.get(key) as R;
      },
  };
});
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  cache: scope.cache,
}));

const mocks = vi.hoisted(() => ({
  currentMember: vi.fn(),
  currentModules: vi.fn(),
  getTimeEntries: vi.fn(),
  countEntriesToConfirm: vi.fn(),
  getEntriesToConfirm: vi.fn(),
}));
vi.mock("../member", () => ({ currentMember: mocks.currentMember }));
vi.mock("../modules", () => ({
  currentModules: mocks.currentModules,
  currentModuleSettings: vi.fn(),
}));
vi.mock("@db/time-clock", () => ({
  countEntriesToConfirm: mocks.countEntriesToConfirm,
  getCancelledEntries: vi.fn(),
  getClockEditors: vi.fn(),
  getClockPeople: vi.fn(),
  getEntriesToConfirm: mocks.getEntriesToConfirm,
  getTimeEntries: mocks.getTimeEntries,
}));
vi.mock("@db/departments", () => ({ getDepartments: vi.fn() }));
vi.mock("@db/payroll-details", () => ({
  getEmploymentPeriods: vi.fn(),
  getPayrollDetails: vi.fn(),
}));
vi.mock("@db/schedule", () => ({ getOwnPublishedShifts: vi.fn() }));
vi.mock("@db/wages", () => ({ getWages: vi.fn() }));
vi.mock("./absences", () => ({ ownAbsences: vi.fn() }));

const { currentClockLine, currentConfirmCount } = await import("./clock");
const { timeEntry } = await import("@domain/time-clock");

const BUSINESS = "11111111-1111-4111-a111-111111111111";
const ME = "00000000-0000-4000-a000-000000000001";
const NOA = "00000000-0000-4000-a000-000000000003";
// Tuesday 8 December 2026, 10:00 in Israel.
const NOW = new Date("2026-12-08T08:00:00.000Z");

const memberAs = (role: string, perms: string[] = []) => ({
  userId: ME,
  name: "Dana",
  viewing: null,
  membership: {
    role,
    perms,
    business: {
      id: BUSINESS,
      name: "Demo",
      slug: "demo",
      place: { timeZone: "Asia/Jerusalem", shabbatCity: null },
    },
  },
});

const entry = (n: number, userId: string, clockIn: string, more = {}) =>
  timeEntry.parse({
    id: `e0000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    userId,
    clockIn,
    clockOut: null,
    source: "punch",
    ...more,
  });

const deferred = <T>() => {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

const flush = async () => {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
};

beforeEach(() => {
  scope.reset();
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  mocks.currentMember.mockResolvedValue(memberAs("manager", ["clock.edit"]));
  mocks.currentModules.mockResolvedValue(["time_clock"]);
  mocks.getTimeEntries.mockResolvedValue([]);
  mocks.countEntriesToConfirm.mockResolvedValue([
    { own: false, ownerOnly: false, entries: 600 },
    { own: false, ownerOnly: true, entries: 20 },
    { own: true, ownerOnly: false, entries: 2 },
  ]);
  mocks.getEntriesToConfirm.mockResolvedValue([]);
});

describe("the clock's row on Today", () => {
  it("says how many entries wait for the manager, counted in the database", async () => {
    expect(await currentClockLine()).toEqual({ kind: "confirm", count: 600 });
    // Since the start of last month in the business: 1 November in Israel.
    expect(mocks.countEntriesToConfirm).toHaveBeenCalledWith(
      BUSINESS,
      new Date("2026-10-31T22:00:00.000Z"),
    );
    expect(mocks.getEntriesToConfirm).not.toHaveBeenCalled();
  });

  it("counts what the owner approves too", async () => {
    mocks.currentMember.mockResolvedValue(memberAs("owner"));
    expect(await currentClockLine()).toEqual({ kind: "confirm", count: 622 });
  });

  it("asks for the count beside the open entries, not after them", async () => {
    const open = deferred<never[]>();
    mocks.getTimeEntries.mockReturnValue(open.promise);
    const line = currentClockLine();
    await flush();
    expect(mocks.countEntriesToConfirm).toHaveBeenCalledTimes(1);
    open.resolve([]);
    expect(await line).toEqual({ kind: "confirm", count: 600 });
  });

  it("says the shifts to fix first, before the count", async () => {
    mocks.getTimeEntries.mockResolvedValue([
      entry(1, NOA, "2026-12-06T06:00:00.000Z"),
    ]);
    expect(await currentClockLine()).toEqual({ kind: "overdue", count: 1 });
  });

  it("says the shifts to fix even when the count fails, which it then never waits for", async () => {
    const failure = new Error("canceling statement due to statement timeout");
    mocks.countEntriesToConfirm.mockRejectedValue(failure);
    mocks.getTimeEntries.mockResolvedValue([
      entry(1, NOA, "2026-12-06T06:00:00.000Z"),
    ]);
    expect(await currentClockLine()).toEqual({ kind: "overdue", count: 1 });
    // With nothing to fix, the count is the row's: its failure is Today's.
    scope.reset();
    mocks.getTimeEntries.mockResolvedValue([]);
    await expect(currentClockLine()).rejects.toBe(failure);
  });

  it("says where the person stands when nothing waits", async () => {
    mocks.countEntriesToConfirm.mockResolvedValue([]);
    mocks.getTimeEntries.mockResolvedValue([
      entry(2, ME, "2026-12-08T06:00:00.000Z"),
    ]);
    expect(await currentClockLine()).toEqual({ kind: "working", at: "08:00" });
  });

  it("asks nothing for a worker, and says their own shift open too long", async () => {
    mocks.currentMember.mockResolvedValue(memberAs("worker"));
    mocks.getTimeEntries.mockResolvedValue([
      entry(3, ME, "2026-12-06T06:00:00.000Z"),
    ]);
    expect(await currentClockLine()).toEqual({ kind: "ownOverdue" });
    expect(await currentConfirmCount()).toBe(0);
    expect(mocks.countEntriesToConfirm).not.toHaveBeenCalled();
  });

  it("counts the entries themselves until Migrate brings the count", async () => {
    mocks.countEntriesToConfirm.mockResolvedValue(null);
    mocks.getEntriesToConfirm.mockResolvedValue([
      entry(4, NOA, "2026-12-01T06:00:00.000Z", {
        clockOut: "2026-12-01T14:00:00.000Z",
        inProof: "none",
        outProof: "scan",
      }),
      // Set for themselves: only an owner approves it.
      entry(5, NOA, "2026-12-02T06:00:00.000Z", {
        clockOut: "2026-12-02T14:00:00.000Z",
        inProof: "self",
        outProof: "scan",
      }),
      // The manager's own.
      entry(6, ME, "2026-12-03T06:00:00.000Z", {
        clockOut: "2026-12-03T14:00:00.000Z",
        inProof: "none",
        outProof: "scan",
      }),
    ]);
    expect(await currentClockLine()).toEqual({ kind: "confirm", count: 1 });
  });
});
