import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// What one request reads for the schedule when Today draws it whole for
// whoever builds it (fix F6): the published schedule, this week's build and
// next week's together. `week_shifts` and `team_away` are POSTs, which Next
// never sends once for all who ask, so the readers share them: one
// `week_shifts` per week and one `team_away` for both weeks, and a saved
// week's shifts asked for as soon as its row is in. With the database stood
// in for, and React's `cache` stood in for by one that remembers per request
// as the server's does (in vitest `cache` calls straight through).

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
  currentModuleSettings: vi.fn(),
  currentScheduleTeam: vi.fn(),
  getWeek: vi.fn(),
  getWeekAvailability: vi.fn(),
  getWeekSchedule: vi.fn(),
  getTeamAway: vi.fn(),
}));
vi.mock("../member", () => ({ currentMember: mocks.currentMember }));
vi.mock("../modules", () => ({
  currentModules: mocks.currentModules,
  currentModuleSettings: mocks.currentModuleSettings,
}));
vi.mock("../team", () => ({
  currentColleagues: async () => [],
  currentScheduleTeam: mocks.currentScheduleTeam,
}));
vi.mock("@db/availability", () => ({
  getWeek: mocks.getWeek,
  getWeekAvailability: mocks.getWeekAvailability,
}));
vi.mock("@db/schedule", () => ({
  getWeekSchedule: mocks.getWeekSchedule,
  basisOf: (shifts: readonly { id: string; seen: string | null }[]) =>
    shifts.every((shift) => shift.seen !== null)
      ? Object.fromEntries(shifts.map((shift) => [shift.id, shift.seen]))
      : null,
}));
vi.mock("@db/absences", () => ({ getTeamAway: mocks.getTeamAway }));
vi.mock("@db/swaps", () => ({
  getLiveSwaps: async () => [],
  getEndedSwaps: async () => [],
}));

const {
  currentPublishedSchedule,
  currentRunningBuild,
  currentScheduleBuild,
  weekAsNow,
} = await import("./week");
const { manifest } = await import("@modules/scheduling/manifest");
const { awayWindow, awayWithin } = await import("@domain/absences");

const BUSINESS = "11111111-1111-4111-a111-111111111111";
const OWNER = "00000000-0000-4000-a000-000000000001";
// Tuesday 8 December 2026 in Israel: the week runs from Sunday the 6th.
const NOW = new Date("2026-12-08T08:00:00.000Z");
const THIS_WEEK = "2026-12-06";
const NEXT_WEEK = "2026-12-13";
const SAVED = "2026-12-01T10:00:00.000Z";

const weekOf = (start: string, saved = true, published = true) => ({
  id: `week-${start}`,
  startsOn: start,
  dueAt: "2026-12-02T20:00:00.000Z",
  scheduleSavedAt: saved ? SAVED : null,
  schedulePublishedAt: published ? SAVED : null,
});

const shiftOf = (weekStart: string) => ({
  id: `shift-${weekStart}`,
  day: weekStart,
  start: "09:00",
  end: "17:00",
  position: null,
  needed: 1,
  assignees: [],
  seen: "seen-1",
});

// Over this week, next week and Sunday the 20th, ordered as the database
// orders them.
const AWAY = [
  { userId: "noa", from: "2026-12-01", to: "2026-12-07" },
  { userId: "ori", from: "2026-12-13", to: "2026-12-13" },
  { userId: "eli", from: "2026-12-15", to: "2026-12-30" },
];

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
  mocks.currentMember.mockResolvedValue({
    userId: OWNER,
    name: "Dana",
    viewing: null,
    membership: {
      role: "owner",
      perms: [],
      business: {
        id: BUSINESS,
        name: "Demo",
        slug: "demo",
        modules: ["scheduling", "time_clock"],
        place: { timeZone: "Asia/Jerusalem", shabbatCity: null },
      },
    },
  });
  mocks.currentModules.mockResolvedValue(["scheduling", "time_clock"]);
  mocks.currentModuleSettings.mockResolvedValue(manifest.settings.parse({}));
  mocks.currentScheduleTeam.mockResolvedValue({ members: [] });
  mocks.getWeek.mockImplementation(async (_business: string, start: string) =>
    weekOf(start),
  );
  mocks.getWeekAvailability.mockResolvedValue([]);
  mocks.getWeekSchedule.mockImplementation(async (weekId: string) => [
    shiftOf(weekId.replace("week-", "")),
  ]);
  mocks.getTeamAway.mockResolvedValue(AWAY);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the schedule on Today, for whoever builds it", () => {
  it("reads each week's shifts once and who is away once", async () => {
    const [published, next, running] = await Promise.all([
      currentPublishedSchedule(),
      currentScheduleBuild(),
      currentRunningBuild(),
    ]);

    expect(mocks.getWeekSchedule).toHaveBeenCalledTimes(2);
    expect(mocks.getWeekSchedule.mock.calls.map(([id]) => id).sort()).toEqual([
      `week-${THIS_WEEK}`,
      `week-${NEXT_WEEK}`,
    ]);
    expect(mocks.getTeamAway).toHaveBeenCalledTimes(1);
    expect(mocks.getTeamAway).toHaveBeenCalledWith(
      BUSINESS,
      THIS_WEEK,
      "2026-12-20",
    );

    // Each part still has its own week's shifts, without what was seen.
    expect(published?.thisWeek.shifts.map((s) => s.id)).toEqual([
      `shift-${THIS_WEEK}`,
    ]);
    expect(published?.nextWeek.shifts.map((s) => s.id)).toEqual([
      `shift-${NEXT_WEEK}`,
    ]);
    expect(next?.shifts.map((s) => s.id)).toEqual([`shift-${NEXT_WEEK}`]);
    expect(running?.shifts.map((s) => s.id)).toEqual([`shift-${THIS_WEEK}`]);
    expect(next?.basis).toEqual({ [`shift-${NEXT_WEEK}`]: "seen-1" });
    expect(published?.thisWeek.shifts[0]).not.toHaveProperty("seen");
  });

  it("gives each part who is away on its own days, as its own read did", async () => {
    const [published, next, running] = await Promise.all([
      currentPublishedSchedule(),
      currentScheduleBuild(),
      currentRunningBuild(),
    ]);
    // The tab: both weeks and the day after them.
    expect(published?.away).toEqual(AWAY);
    // Each week's builder: its week and the day after it.
    expect(next?.away).toEqual(awayWithin(AWAY, awayWindow(NEXT_WEEK)));
    expect(next?.away.map((span) => span.userId)).toEqual(["ori", "eli"]);
    expect(running?.away).toEqual(awayWithin(AWAY, awayWindow(THIS_WEEK)));
    expect(running?.away.map((span) => span.userId)).toEqual(["noa", "ori"]);
  });

  it("asks for a saved week's shifts before its answers are in", async () => {
    const answers = deferred<never[]>();
    mocks.getWeekAvailability.mockReturnValue(answers.promise);
    const build = currentScheduleBuild();
    await flush();
    expect(mocks.getWeekSchedule).toHaveBeenCalledWith(`week-${NEXT_WEEK}`);
    answers.resolve([]);
    expect((await build)?.shifts).toHaveLength(1);
  });

  it("draws a week nobody saved from the pattern, reading no shifts", async () => {
    mocks.getWeek.mockImplementation(async (_business: string, start: string) =>
      weekOf(start, false, false),
    );
    const build = await currentScheduleBuild();
    expect(build?.savedAt).toBeNull();
    expect(build?.basis).toBeNull();
    expect(mocks.getWeekSchedule).not.toHaveBeenCalled();
  });

  it("reads nothing of who is away for someone who doesn't build it", async () => {
    mocks.currentMember.mockResolvedValue({
      userId: OWNER,
      name: "Dana",
      viewing: null,
      membership: {
        role: "worker",
        // A worker's default keys (roles R13): they see the schedule, and
        // build none of it.
        perms: ["scheduling.view"],
        business: {
          id: BUSINESS,
          name: "Demo",
          slug: "demo",
          modules: ["scheduling", "time_clock"],
          place: { timeZone: "Asia/Jerusalem", shabbatCity: null },
        },
      },
    });
    const [published, next] = await Promise.all([
      currentPublishedSchedule(),
      currentScheduleBuild(),
    ]);
    expect(published?.away).toBeNull();
    expect(next).toBeNull();
    expect(mocks.getTeamAway).not.toHaveBeenCalled();
  });

  it("still reads a week afresh after a refused save", async () => {
    await currentScheduleBuild();
    expect(mocks.getWeekSchedule).toHaveBeenCalledTimes(1);
    await weekAsNow(BUSINESS, `week-${NEXT_WEEK}`, []);
    expect(mocks.getWeekSchedule).toHaveBeenCalledTimes(2);
  });
});
