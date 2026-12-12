import { beforeEach, describe, expect, it, vi } from "vitest";

// The hours waiting for approval counted in the database (fix F6):
// `countEntriesToConfirm` asks `public.entries_to_confirm_counts` once, under
// the person's own session, and reads its at most four groups; before
// Migrate brings the function to a project it answers null, and the caller
// counts the entries as before. The database's side is
// supabase/tests/database/entries_to_confirm.test.sql and
// entries-to-confirm.db.test.ts.

vi.mock("server-only", () => ({}));

const rpc = vi.hoisted(() => vi.fn());
vi.mock("./supabase/server", () => ({ createClient: async () => ({ rpc }) }));
vi.mock("./supabase/admin", () => ({ createAdminClient: () => ({ rpc }) }));

const { countEntriesToConfirm } = await import("./time-clock");

const BUSINESS = "11111111-1111-4111-a111-111111111111";
const SINCE = new Date("2026-10-31T22:00:00.000Z");

beforeEach(() => {
  rpc.mockReset();
});

describe("countEntriesToConfirm", () => {
  it("asks the function for the business since the start of the window", async () => {
    rpc.mockResolvedValue({
      data: [
        { own: false, owner_only: false, entries: 600 },
        { own: false, owner_only: true, entries: 20 },
        { own: true, owner_only: false, entries: 2 },
      ],
      error: null,
    });
    expect(await countEntriesToConfirm(BUSINESS, SINCE)).toEqual([
      { own: false, ownerOnly: false, entries: 600 },
      { own: false, ownerOnly: true, entries: 20 },
      { own: true, ownerOnly: false, entries: 2 },
    ]);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("entries_to_confirm_counts", {
      business: BUSINESS,
      since: "2026-10-31T22:00:00.000Z",
    });
  });

  it("answers no groups when nothing waits", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    expect(await countEntriesToConfirm(BUSINESS, SINCE)).toEqual([]);
  });

  it("answers null before Migrate brings the function, either way it says so", async () => {
    for (const code of ["PGRST202", "42883"]) {
      rpc.mockResolvedValue({
        data: null,
        error: { code, message: "missing" },
      });
      expect(await countEntriesToConfirm(BUSINESS, SINCE), code).toBeNull();
    }
  });

  it("throws any other error, and a row it doesn't know", async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { code: "42501", message: "permission denied" },
    });
    await expect(countEntriesToConfirm(BUSINESS, SINCE)).rejects.toMatchObject({
      code: "42501",
    });
    rpc.mockResolvedValue({
      data: [{ own: "yes", owner_only: false, entries: 1 }],
      error: null,
    });
    await expect(countEntriesToConfirm(BUSINESS, SINCE)).rejects.toThrow();
  });
});
