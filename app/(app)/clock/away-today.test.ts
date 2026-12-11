import { beforeEach, describe, expect, it, vi } from "vitest";

// Who is away today on Today (known issue 19), named from the business's
// active people that the rest of the page reads too (fix F6), not from a
// read of everyone who ever joined: `team_away` answers active staff only,
// and both readers name people by the same rule. With the database stood in
// for.

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  currentMember: vi.fn(),
  currentModules: vi.fn(),
  currentColleagues: vi.fn(),
  getTeamAway: vi.fn(),
}));
vi.mock("../member", () => ({ currentMember: mocks.currentMember }));
vi.mock("../modules", () => ({ currentModules: mocks.currentModules }));
vi.mock("../team", () => ({ currentColleagues: mocks.currentColleagues }));
vi.mock("@db/absences", () => ({
  getAbsences: vi.fn(),
  getTeamAway: mocks.getTeamAway,
}));
vi.mock("@db/schedule", () => ({ getOwnPublishedShifts: vi.fn() }));

const { currentAwayToday } = await import("./absences");

const BUSINESS = "11111111-1111-4111-a111-111111111111";
const OWNER = "00000000-0000-4000-a000-000000000001";
const NOA = "00000000-0000-4000-a000-000000000003";
const ORI = "00000000-0000-4000-a000-000000000004";

const memberAs = (role: string, perms: string[] = []) => ({
  userId: OWNER,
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

beforeEach(() => {
  vi.clearAllMocks();
  mocks.currentMember.mockResolvedValue(memberAs("owner"));
  mocks.currentModules.mockResolvedValue(["time_clock", "scheduling"]);
  mocks.currentColleagues.mockResolvedValue([
    { userId: NOA, name: "נועה", role: "worker" },
  ]);
  mocks.getTeamAway.mockResolvedValue([
    { userId: NOA, from: "2026-12-01", to: "2026-12-10" },
    // Someone the colleagues don't name (they left meanwhile): no name.
    { userId: ORI, from: "2026-12-08", to: "2026-12-08" },
  ]);
});

describe("who is away today", () => {
  it("names them from the colleagues the page reads", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-08T08:00:00.000Z"));
    try {
      expect(await currentAwayToday()).toEqual({
        rows: [
          { userId: NOA, name: "נועה", until: "2026-12-10" },
          { userId: ORI, name: null, until: "2026-12-08" },
        ],
        links: true,
      });
    } finally {
      vi.useRealTimers();
    }
    expect(mocks.currentColleagues).toHaveBeenCalledWith(BUSINESS);
    expect(mocks.getTeamAway).toHaveBeenCalledWith(
      BUSINESS,
      "2026-12-08",
      "2027-02-08",
    );
  });

  it("reads nothing for someone who neither builds the schedule nor edits the clock", async () => {
    mocks.currentMember.mockResolvedValue(memberAs("worker"));
    expect(await currentAwayToday()).toBeNull();
    expect(mocks.currentColleagues).not.toHaveBeenCalled();
    expect(mocks.getTeamAway).not.toHaveBeenCalled();
  });
});
