import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

/**
 * The console's change of a sign-in number (closing the pilot, PR 23;
 * 20261128001200_phone_change.sql) against a stand-in for the database as
 * the secret key reaches it: what the call sends, how its answer and its
 * refusals are read, and the reads of the person and of the staff by
 * number. The rules themselves are pgTAP's (phone_change.test.sql).
 */

type Row = Record<string, unknown>;
type Failure = { code?: string; hint?: string | null; message: string };

const db = vi.hoisted(() => ({
  answer: { data: null as unknown, error: null as Failure | null },
  calls: [] as { fn: string; args: Record<string, unknown> }[],
  rows: {} as Record<string, Row[]>,
  reads: [] as { table: string; filters: Record<string, unknown> }[],
}));

/** A read of `table`: every row seeded, whatever it was narrowed by. */
function read(table: string) {
  const asked = { table, filters: {} as Record<string, unknown> };
  db.reads.push(asked);
  const narrow = (op: string) => (column: string, value: unknown) => {
    asked.filters[`${column} ${op}`] = value;
    return builder;
  };
  const rows = () => db.rows[table] ?? [];
  const builder = {
    select: () => builder,
    eq: narrow("="),
    in: narrow("in"),
    order: () => builder,
    range: () => builder,
    maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
    // biome-ignore lint/suspicious/noThenProperty: a stand-in for the query builder, which is awaited.
    then: (
      resolve: (value: { data: Row[]; error: null }) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => Promise.resolve({ data: rows(), error: null }).then(resolve, reject),
  };
  return builder;
}

vi.mock("./supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: async (fn: string, args: Record<string, unknown>) => {
      db.calls.push({ fn, args });
      return db.answer;
    },
    from: read,
  }),
}));

const { changeSignInNumber, getConsolePerson, getStaffByNumber } = await import(
  "./phone-change"
);

const ADMIN = "00000000-0000-4000-a000-000000000005";
const SHOP = "00000000-0000-4000-b000-0000000000f5";
const PERSON = "00000000-0000-4000-a000-000000006402";
const OWNER = "00000000-0000-4000-a000-000000006401";

beforeEach(() => {
  db.answer = { data: null, error: null };
  db.calls = [];
  db.rows = {};
  db.reads = [];
});

describe("changeSignInNumber", () => {
  it("names the actor, the business, the person and the number, and answers the number it replaced", async () => {
    db.answer = { data: "+972500006402", error: null };
    await expect(
      changeSignInNumber(ADMIN, SHOP, PERSON, "+972500006403"),
    ).resolves.toEqual({ ok: true, previous: "+972500006402" });
    expect(db.calls).toEqual([
      {
        fn: "change_sign_in_number",
        args: {
          actor: ADMIN,
          business: SHOP,
          person: PERSON,
          new_phone: "+972500006403",
        },
      },
    ]);
  });

  it("reads no number replaced, or one it doesn't know, as none", async () => {
    db.answer = { data: null, error: null };
    await expect(
      changeSignInNumber(ADMIN, SHOP, PERSON, "+972500006403"),
    ).resolves.toEqual({ ok: true, previous: null });
    db.answer = { data: "972500006402", error: null };
    await expect(
      changeSignInNumber(ADMIN, SHOP, PERSON, "+972500006403"),
    ).resolves.toEqual({ ok: true, previous: null });
  });

  it("gives each refusal in the screen's words, with its code", async () => {
    const cases: [Failure, string][] = [
      [{ code: "42501", message: "Platform admins only" }, "noPermission"],
      [{ code: "42501", hint: "team", message: "team" }, "team"],
      [{ code: "42501", hint: "demo", message: "demo" }, "demo"],
      [{ code: "22023", hint: "same", message: "same" }, "same"],
      [{ code: "22023", message: "E.164" }, "invalid"],
      [{ code: "23505", message: "taken" }, "taken"],
      [{ code: "P0002", message: "not on the staff" }, "notOnStaff"],
      [{ code: "PGRST202", message: "no such function" }, "failed"],
    ];
    for (const [error, failure] of cases) {
      db.answer = { data: null, error };
      await expect(
        changeSignInNumber(ADMIN, SHOP, PERSON, "+972500006403"),
      ).resolves.toEqual({ ok: false, failure, code: error.code });
    }
  });
});

describe("getConsolePerson", () => {
  it("reads the active member of the business, by the business's name for them", async () => {
    db.rows = {
      memberships: [
        {
          user_id: PERSON,
          role: "worker",
          profiles: { full_name: "עידו", phone: "+972500006402" },
        },
      ],
      member_names: [{ user_id: PERSON, name: "עידו מספר" }],
    };
    await expect(getConsolePerson(SHOP, PERSON)).resolves.toEqual({
      userId: PERSON,
      name: "עידו מספר",
      phone: "+972500006402",
      role: "worker",
      team: false,
    });
    expect(db.reads.find((r) => r.table === "memberships")?.filters).toEqual({
      "business_id =": SHOP,
      "user_id =": PERSON,
      "active =": true,
    });
  });

  it("says when they are on the ConceptApp team, and a number it can't show as none", async () => {
    db.rows = {
      memberships: [
        {
          user_id: PERSON,
          role: "owner",
          profiles: { full_name: null, phone: "0500006402" },
        },
      ],
      platform_staff: [{ user_id: PERSON }],
    };
    await expect(getConsolePerson(SHOP, PERSON)).resolves.toEqual({
      userId: PERSON,
      name: null,
      phone: null,
      role: "owner",
      team: true,
    });
  });

  it("is nobody for someone not on the staff now", async () => {
    await expect(getConsolePerson(SHOP, PERSON)).resolves.toBeNull();
  });
});

describe("getStaffByNumber", () => {
  it("gives each active member by their number, and nobody for none", async () => {
    db.rows = {
      memberships: [
        { user_id: OWNER, profiles: { phone: "+972500006401" } },
        { user_id: PERSON, profiles: { phone: "+972500006402" } },
        {
          user_id: "00000000-0000-4000-a000-000000006409",
          profiles: { phone: null },
        },
      ],
    };
    const byNumber = await getStaffByNumber(SHOP);
    expect([...byNumber]).toEqual([
      ["+972500006401", OWNER],
      ["+972500006402", PERSON],
    ]);
    expect(db.reads[0]?.filters).toEqual({
      "business_id =": SHOP,
      "active =": true,
    });
  });
});
