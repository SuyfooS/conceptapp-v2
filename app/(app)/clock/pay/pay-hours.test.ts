import { beforeEach, describe, expect, it, vi } from "vitest";

// The request's one read of the hours (fix F4) for one person: the person's
// pay page asks `payEntries` with their id (pay.ts's monthOfHours, and
// pay-month.ts's currentPayrollPerson), with the database stood in for. A
// person's window reads that person's hours alone, and is a window of its
// own, apart from the business's and from another person's: the business's
// window of the same request answers its own asks from its own reads.

const mocks = vi.hoisted(() => ({
  getOpenEntries: vi.fn(),
  getEntriesStartingIn: vi.fn(),
}));
vi.mock("@db/time-clock", () => ({
  getOpenEntries: mocks.getOpenEntries,
  getEntriesStartingIn: mocks.getEntriesStartingIn,
}));

const { oneHoursRead, payEntries } = await import("./pay-hours");
const { timeEntry } = await import("@domain/time-clock");
const { slicesOf } = await import("@domain/hours-window");
const { PAY_WINDOW_SLICES } = await import("./pay-hours");

const BUSINESS = "11111111-1111-4111-a111-111111111111";
const NOA = "00000000-0000-4000-a000-000000000003";
const MAYA = "00000000-0000-4000-a000-000000000004";
const LIOR = "00000000-0000-4000-a000-000000000005";

const entry = (
  n: number,
  userId: string,
  clockIn: string,
  clockOut: string | null,
) =>
  timeEntry.parse({
    id: `e0000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    userId,
    clockIn,
    clockOut,
    source: "punch",
  });

// Noa's and Lior's shifts in October, and Maya still at work since the
// night of 30 September (she never punched out).
const SHIFTS = [
  entry(1, NOA, "2026-10-05T06:00:00.000Z", "2026-10-05T14:00:00.000Z"),
  entry(2, LIOR, "2026-10-06T06:00:00.000Z", "2026-10-06T14:00:00.000Z"),
  entry(3, NOA, "2026-10-20T06:00:00.000Z", "2026-10-20T14:00:00.000Z"),
  entry(4, LIOR, "2026-10-21T06:00:00.000Z", "2026-10-21T14:00:00.000Z"),
];
const OPEN = [entry(5, MAYA, "2026-09-30T20:00:00.000Z", null)];

const OCTOBER = {
  from: new Date("2026-09-30T21:00:00.000Z"),
  to: new Date("2026-10-31T22:00:00.000Z"),
};
const MID_OCTOBER = new Date("2026-10-15T21:00:00.000Z");

/** The database's answer, as RLS and `userId` leave it: one person's rows with an id, else everyone's. */
const whose = (userId: string | undefined) => (one: { userId: string }) =>
  userId === undefined || one.userId === userId;

const ids = (entries: readonly { id: string }[]) =>
  entries.map((one) => Number(one.id.slice(-12)));

/** The spans read, in the order asked, with whose hours. */
const spansRead = () =>
  mocks.getEntriesStartingIn.mock.calls.map(([business, from, to, userId]) => ({
    business,
    from: (from as Date).toISOString(),
    to: (to as Date).toISOString(),
    userId,
  }));
const span = (from: Date, to: Date, userId?: string) => ({
  business: BUSINESS,
  from: from.toISOString(),
  to: to.toISOString(),
  userId,
});

beforeEach(() => {
  mocks.getOpenEntries.mockReset();
  mocks.getEntriesStartingIn.mockReset();
  mocks.getOpenEntries.mockImplementation(
    async (_business: string, userId?: string) => OPEN.filter(whose(userId)),
  );
  mocks.getEntriesStartingIn.mockImplementation(
    async (_business: string, from: Date, to: Date, userId?: string) =>
      SHIFTS.filter(whose(userId)).filter((one) => {
        const at = Date.parse(one.clockIn);
        return at >= from.getTime() && at < to.getTime();
      }),
  );
});

describe("payEntries for one person", () => {
  it("reads the person's hours alone, in a window apart from the business's", async () => {
    const [all, noa, noaAgain, firstHalf] = await oneHoursRead(async () => [
      await payEntries(BUSINESS, OCTOBER.from, OCTOBER.to),
      await payEntries(BUSINESS, OCTOBER.from, OCTOBER.to, NOA),
      await payEntries(BUSINESS, OCTOBER.from, OCTOBER.to, NOA),
      await payEntries(BUSINESS, OCTOBER.from, MID_OCTOBER, NOA),
    ]);
    // The business's: Maya's open shift, then everyone's of October.
    expect(ids(all ?? [])).toEqual([5, 1, 2, 3, 4]);
    // Noa's from Noa's own reads: no one else's shift, open or closed.
    expect(ids(noa ?? [])).toEqual([1, 3]);
    expect(noaAgain).toEqual(noa);
    expect(ids(firstHalf ?? [])).toEqual([1]);
    // Two windows, each read once: the business's, in slices side by side
    // (fix F6), then Noa's, a few hundred rows at most, whole.
    expect(mocks.getOpenEntries.mock.calls).toEqual([
      [BUSINESS, undefined],
      [BUSINESS, NOA],
    ]);
    const slices = slicesOf(
      { from: OCTOBER.from.getTime(), to: OCTOBER.to.getTime() },
      PAY_WINDOW_SLICES,
    );
    expect(slices.length).toBeGreaterThan(1);
    expect(spansRead()).toEqual([
      ...slices.map((one) => span(new Date(one.from), new Date(one.to))),
      span(OCTOBER.from, OCTOBER.to, NOA),
    ]);
  });

  it("keeps two people's windows apart, asked at once", async () => {
    const [maya, noa] = await oneHoursRead(() =>
      Promise.all([
        payEntries(BUSINESS, OCTOBER.from, OCTOBER.to, MAYA),
        payEntries(BUSINESS, OCTOBER.from, OCTOBER.to, NOA),
      ]),
    );
    expect(ids(maya)).toEqual([5]);
    expect(ids(noa)).toEqual([1, 3]);
    expect(mocks.getOpenEntries.mock.calls).toEqual([
      [BUSINESS, MAYA],
      [BUSINESS, NOA],
    ]);
    expect(spansRead()).toEqual([
      span(OCTOBER.from, OCTOBER.to, MAYA),
      span(OCTOBER.from, OCTOBER.to, NOA),
    ]);
  });

  it("reads only the span the person's window lacks, still the person's", async () => {
    await oneHoursRead(async () => {
      await payEntries(BUSINESS, MID_OCTOBER, OCTOBER.to, NOA);
      await payEntries(BUSINESS, OCTOBER.from, OCTOBER.to, NOA);
    });
    expect(spansRead()).toEqual([
      span(MID_OCTOBER, OCTOBER.to, NOA),
      span(OCTOBER.from, MID_OCTOBER, NOA),
    ]);
    expect(mocks.getOpenEntries).toHaveBeenCalledTimes(1);
  });

  it("asks for the person's hours outside oneHoursRead too, as a render does", async () => {
    // React's cache keeps nothing outside a render (here too), so each ask
    // is a window of its own: what matters is whose hours it reads.
    const noa = await payEntries(BUSINESS, OCTOBER.from, OCTOBER.to, NOA);
    expect(ids(noa)).toEqual([1, 3]);
    expect(mocks.getOpenEntries.mock.calls).toEqual([[BUSINESS, NOA]]);
    expect(spansRead()).toEqual([span(OCTOBER.from, OCTOBER.to, NOA)]);
  });
});
