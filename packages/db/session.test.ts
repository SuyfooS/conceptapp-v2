import { defineManifest } from "@domain/modules";
import { declaredPermissions } from "@domain/permissions";
import {
  AuthApiError,
  AuthInvalidJwtError,
  AuthRefreshDiscardedError,
  AuthRetryableFetchError,
  AuthSessionMissingError,
  AuthUnknownError,
} from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("server-only", () => ({}));

/**
 * The signed-in person's own place (`getOwnPlace`, which `/chat-sync` asks
 * every few seconds) with the database stood in for: each read recorded, and
 * `public.my_permissions`'s answer, or its error, as the test sets it. What
 * they hold comes from the database (the roles plan's R1: the screens keep no
 * defaults of their own), read only when asked; while the function is
 * missing on a project, today's rules from the declarations instead. And
 * the signed-in member (`getCurrentMember`), for the names it keeps: the
 * business's for them, and their own beside it for the console; and for
 * their unread lines, counted in the database (`public.unread_counts`, the
 * measuring plan's fix F2) in one request, each business's apart. And the
 * sign-in itself (`currentAuthSession`), which a holder's step-up for the
 * hiring file is kept for: its person and the auth server's session id,
 * or nothing at all.
 */
type Answer = { data: unknown; error: { code?: string } | null };

const db = vi.hoisted(() => ({
  user: "92000000-0000-4000-a000-000000000001",
  reads: [] as string[],
  /** Each `.eq` a query was narrowed by, as [column, value]. */
  eqs: [] as unknown[][],
  tables: {} as Record<string, Answer>,
  /** A table whose answer waits until this settles, to see what was asked meanwhile. */
  held: {} as Record<string, Promise<void>>,
  /**
   * Whether `.eq` keeps only the rows with that value (of a column they
   * have) and `.limit` cuts them, as the database would; off, every read
   * answers the table's rows whole.
   */
  narrow: false,
  rpc: { data: null, error: null } as Answer,
  /** A function's own answer, over `rpc`'s. */
  functions: {} as Record<string, Answer>,
  /**
   * The most rows a function answers a request, as PostgREST's `max_rows`
   * cuts them without an error; none when null.
   */
  maxRows: null as number | null,
  /** The session's read (`getClaims`), when not the signed-in `user`'s. */
  claims: null as { data: unknown; error: unknown } | null,
}));

/** `answer` with its rows as `keep` leaves them, when `db.narrow` is on. */
function narrowedTo(
  answer: Answer,
  keep: (rows: Record<string, unknown>[]) => unknown[],
): Answer {
  if (!db.narrow || !Array.isArray(answer.data)) return answer;
  return { ...answer, data: keep(answer.data) };
}

/** A query that answers the table's rows however it is narrowed (unless `db.narrow`), once `held` settles. */
function query(answer: Answer, held?: Promise<void>): Promise<Answer> {
  const narrowed = () => query(answer, held);
  return Object.assign(
    held ? held.then(() => answer) : Promise.resolve(answer),
    {
      select: narrowed,
      eq: (...args: unknown[]) => {
        db.eqs.push(args);
        const [column, value] = [String(args[0]), args[1]];
        return query(
          narrowedTo(answer, (rows) =>
            rows.filter((row) => !(column in row) || row[column] === value),
          ),
          held,
        );
      },
      in: narrowed,
      is: narrowed,
      gt: narrowed,
      limit: (most: number) =>
        query(
          narrowedTo(answer, (rows) => rows.slice(0, most)),
          held,
        ),
      order: narrowed,
      range: narrowed,
      maybeSingle: narrowed,
    },
  );
}

/**
 * A function's answer as PostgREST serves it: rows `first` to `last` (a
 * `.range`'s, else all), at most `db.maxRows` of them; its order is the
 * rows' own.
 */
function served(
  answer: Answer,
  first = 0,
  last = Number.POSITIVE_INFINITY,
): Promise<Answer> {
  const most = db.maxRows ?? Number.POSITIVE_INFINITY;
  const page = Array.isArray(answer.data)
    ? {
        ...answer,
        data: answer.data.slice(first, Math.min(last + 1, first + most)),
      }
    : answer;
  return Object.assign(Promise.resolve(page), {
    order: () => served(answer, first, last),
    range: (from: number, to: number) => served(answer, from, to),
  });
}

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("./supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("./supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getClaims: async () =>
        db.claims ?? { data: { claims: { sub: db.user } }, error: null },
    },
    from: (table: string) => {
      db.reads.push(table);
      return query(
        db.tables[table] ?? { data: [], error: null },
        db.held[table],
      );
    },
    rpc: (fn: string) => {
      db.reads.push(`rpc:${fn}`);
      return served(db.functions[fn] ?? db.rpc);
    },
  }),
}));

const { currentAuthSession, getCurrentMember, getOwnPlace } = await import(
  "./session"
);

const BUSINESS = "92000000-0000-4000-b000-000000000001";
// The core permissions alone: managers hold the team's and the management
// page's by default.
const catalogue = declaredPermissions([]);

beforeEach(() => {
  db.claims = null;
  db.reads = [];
  db.eqs = [];
  db.held = {};
  db.narrow = false;
  db.rpc = { data: null, error: null };
  db.functions = {};
  db.maxRows = null;
  db.tables = {
    memberships: {
      data: [
        {
          business_id: BUSINESS,
          role: "manager",
          perms: ["clock.payroll"],
          created_at: "2026-11-01T08:00:00Z",
          businesses: {
            business_modules: [{ module_key: "chat", enabled: true }],
          },
        },
      ],
      error: null,
    },
    view_sessions: { data: [], error: null },
  };
});

describe("getOwnPlace", () => {
  it("reads the place in one round, and what they hold only when asked", async () => {
    const own = await getOwnPlace();
    expect(own?.place).toMatchObject({
      businessId: BUSINESS,
      role: "manager",
      enabled: ["chat"],
    });
    expect(db.reads).toEqual(["memberships", "view_sessions"]);
    expect(own?.memberOf).toEqual([BUSINESS]);

    db.rpc = { data: ["chat.moderate", "team.view"], error: null };
    expect(await own?.place?.permissions(catalogue)).toEqual([
      "chat.moderate",
      "team.view",
    ]);
    expect(db.reads).toEqual([
      "memberships",
      "view_sessions",
      "rpc:my_permissions",
    ]);
  });

  it("names every business they are an active member of, in lower case (P7)", async () => {
    // The read asks for active memberships alone: what the database
    // answers is what they are in.
    const other = "92000000-0000-4000-B000-000000000002";
    db.tables.memberships = {
      data: [
        {
          business_id: BUSINESS,
          role: "worker",
          perms: [],
          created_at: "2026-11-01T08:00:00Z",
          businesses: { business_modules: [] },
        },
        {
          business_id: other,
          role: "worker",
          perms: [],
          created_at: "2026-11-02T08:00:00Z",
          businesses: null,
        },
      ],
      error: null,
    };
    const own = await getOwnPlace();
    expect(own?.memberOf).toEqual([BUSINESS, other.toLowerCase()]);
    expect(db.eqs).toContainEqual(["active", true]);
  });

  it("takes the database's answer over the role's defaults", async () => {
    // A business that took a default from its managers: the database leaves
    // it out, and nothing here puts it back.
    db.rpc = { data: [], error: null };
    const own = await getOwnPlace();
    expect(await own?.place?.permissions(catalogue)).toEqual([]);
  });

  it("keeps today's rules while public.my_permissions is missing", async () => {
    for (const code of ["PGRST202", "42883"]) {
      db.rpc = { data: null, error: { code } };
      const own = await getOwnPlace();
      // The role's defaults, and what was given to them, as it was given.
      expect(await own?.place?.permissions(catalogue)).toEqual(
        [
          "clock.payroll",
          "manage.edit",
          "manage.view",
          "team.edit",
          "team.view",
        ].sort(),
      );
    }
  });

  it("holds a key that opens a module as before while the database doesn't list it yet (R13)", async () => {
    // A module opened by its view, declared in the app before its migration
    // reaches the project.
    const lists = defineManifest({
      key: "lists",
      requires: [],
      nav: { href: "/lists", icon: "list", minRole: "worker", order: 25 },
      homeWidget: { minRole: "worker" },
      view: "lists.view",
      permissions: [
        {
          key: "lists.view",
          area: "lists",
          defaultRole: "worker",
          settable: true,
        },
      ],
      settings: z.object({}),
    });
    const withLists = declaredPermissions([lists]);
    db.rpc = { data: ["team.view"], error: null };
    // The database lists no such key: held, as everyone did before it.
    db.tables.permission_keys = { data: [], error: null };
    let own = await getOwnPlace();
    expect(await own?.place?.permissions(withLists)).toEqual([
      "lists.view",
      "team.view",
    ]);
    expect(db.reads).toContain("permission_keys");
    // It lists it: the role's lists are hidden, and stay so.
    db.tables.permission_keys = { data: [{ key: "lists.view" }], error: null };
    own = await getOwnPlace();
    expect(await own?.place?.permissions(withLists)).toEqual(["team.view"]);
    // Holding it, nothing more is read.
    db.reads = [];
    db.rpc = { data: ["lists.view"], error: null };
    own = await getOwnPlace();
    expect(await own?.place?.permissions(withLists)).toEqual(["lists.view"]);
    expect(db.reads).not.toContain("permission_keys");
  });

  it("throws any other error", async () => {
    db.rpc = { data: null, error: { code: "42501" } };
    const own = await getOwnPlace();
    await expect(own?.place?.permissions(catalogue)).rejects.toMatchObject({
      code: "42501",
    });
  });

  it("is nobody without a session, or with one the auth server says is gone", async () => {
    for (const error of [
      null,
      new AuthSessionMissingError(),
      new AuthApiError(
        "Invalid Refresh Token: Refresh Token Not Found",
        400,
        "refresh_token_not_found",
      ),
      new AuthApiError("invalid JWT", 403, "bad_jwt"),
      new AuthInvalidJwtError("Invalid JWT signature"),
    ]) {
      db.claims = { data: null, error };
      expect(await getOwnPlace()).toBeNull();
    }
    expect(db.reads).toEqual([]);
  });

  it("throws when the session couldn't be read now, never says nobody (P7)", async () => {
    // A phone back after an hour offline renews its token here: the auth
    // server out of reach or failing is a failure tried again, never a
    // sign-out that takes the person's kept orders off the phone.
    for (const error of [
      new AuthRetryableFetchError("fetch failed", 0),
      new AuthRetryableFetchError("Service Unavailable", 503),
      new AuthApiError(
        "Request rate limit reached",
        429,
        "over_request_rate_limit",
      ),
      new AuthUnknownError("Unexpected token <", new SyntaxError()),
      new AuthRefreshDiscardedError(),
    ]) {
      db.claims = { data: null, error };
      await expect(getOwnPlace()).rejects.toBe(error);
    }
    expect(db.reads).toEqual([]);
  });
});

describe("currentAuthSession", () => {
  const SESSION = "92000000-0000-4000-8000-000000000001";

  it("gives the person and the sign-in's id, reading nothing else", async () => {
    db.claims = {
      data: {
        claims: { sub: db.user, session_id: SESSION, role: "authenticated" },
      },
      error: null,
    };
    expect(await currentAuthSession()).toEqual({
      userId: db.user,
      sessionId: SESSION,
    });
    expect(db.reads).toEqual([]);
  });

  it("is nothing without a sign-in id, with one that isn't a uuid, or signed out", async () => {
    for (const claims of [
      { data: { claims: { sub: db.user } }, error: null },
      {
        data: { claims: { sub: db.user, session_id: "not-a-uuid" } },
        error: null,
      },
      {
        data: { claims: { sub: "someone", session_id: SESSION } },
        error: null,
      },
      { data: null, error: null },
      { data: null, error: new AuthSessionMissingError() },
      { data: null, error: new AuthRetryableFetchError("fetch failed", 0) },
    ]) {
      db.claims = claims;
      expect(await currentAuthSession()).toBeNull();
    }
  });
});

describe("getCurrentMember", () => {
  const business = {
    id: BUSINESS,
    name: "Names X",
    accent: "#0d9488",
    slug: "names-x",
    address: null,
    shabbat_city: null,
    timezone: "Asia/Jerusalem",
    template_key: null,
    business_modules: [],
  };

  beforeEach(() => {
    db.functions = {
      own_phone: { data: "+972500009206", error: null },
      my_permissions: { data: ["clock.payroll"], error: null },
    };
    db.tables = {
      profiles: {
        data: {
          full_name: "Galit Books",
          avatar_path: null,
          bio: null,
          cover: null,
          address_form: null,
          locale: "en",
        },
        error: null,
      },
      memberships: {
        data: [
          {
            role: "accountant",
            perms: [],
            created_at: "2026-11-01T08:00:00Z",
            named_role: null,
            businesses: business,
          },
        ],
        error: null,
      },
      view_sessions: { data: null, error: null },
      // The name the business gave them, as `public.member_names` keeps it.
      member_names: {
        data: [{ user_id: db.user.toUpperCase(), name: "Galit X" }],
        error: null,
      },
    };
  });

  it("names them as the business does, and keeps their own beside it", async () => {
    const member = await getCurrentMember(catalogue);
    expect(member?.membership?.business.id).toBe(BUSINESS);
    expect(member?.name).toBe("Galit X");
    expect(member?.memberName).toBe("Galit X");
    // The console's, the same in every business.
    expect(member?.ownName).toBe("Galit Books");
  });

  // A manager fixed her to "Galit Books", and she then named herself so: the
  // row stays the business's, and goes on showing after her next rename.
  it("says the business keeps a name for them even when it is their own", async () => {
    db.tables.member_names = {
      data: [{ user_id: db.user, name: "Galit Books" }],
      error: null,
    };
    const member = await getCurrentMember(catalogue);
    expect(member?.name).toBe("Galit Books");
    expect(member?.ownName).toBe("Galit Books");
    expect(member?.memberName).toBe("Galit Books");
  });

  it("reads the language they chose, and Hebrew for one the app lacks", async () => {
    expect((await getCurrentMember(catalogue))?.profile.locale).toBe("en");
    db.tables.profiles = {
      data: {
        full_name: "Galit Books",
        avatar_path: null,
        bio: null,
        cover: null,
        address_form: null,
        locale: "fr",
      },
      error: null,
    };
    expect((await getCurrentMember(catalogue))?.profile.locale).toBe("he");
  });

  it("has their own name twice where the business gave none", async () => {
    db.tables.member_names = { data: [], error: null };
    const member = await getCurrentMember(catalogue);
    expect(member?.name).toBe("Galit Books");
    expect(member?.ownName).toBe("Galit Books");
    expect(member?.memberName).toBeNull();
  });

  describe("their unread lines (fix F2)", () => {
    const OTHER = "92000000-0000-4000-b000-000000000002";
    const LEFT = "92000000-0000-4000-b000-000000000003";
    const other = { ...business, id: OTHER, name: "Names Y", slug: "names-y" };

    it("are counted in the database, every one past 200, in the first round", async () => {
      db.functions.unread_counts = {
        data: [
          { business_id: BUSINESS, kind: "chat.direct", unread: 40 },
          { business_id: BUSINESS, kind: "clock.confirm", unread: 600 },
          { business_id: BUSINESS, kind: "team.joined", unread: 300 },
        ],
        error: null,
      };
      // The memberships held back: whatever is asked before they answer is
      // in the first round, and the round that needs the business can't
      // start until they do.
      let answer = () => {};
      db.held.memberships = new Promise<void>((resolve) => {
        answer = resolve;
      });
      const asked = getCurrentMember(catalogue);
      await vi.waitFor(() => expect(db.reads).toContain("memberships"));
      await new Promise((resolve) => setTimeout(resolve, 0));
      // One request, beside the profile and the memberships, before the
      // round that needs the business; the lines themselves never read.
      expect(db.reads).toContain("rpc:unread_counts");
      expect(db.reads).not.toContain("rpc:my_permissions");
      expect(db.reads).not.toContain("member_names");
      answer();
      const member = await asked;
      // The bell's every line the inbox shows (past 99: "99+"), the Home
      // tab's those that need action: all 600.
      expect(member?.unread).toEqual({ all: 900, action: 600 });
      expect(member?.businesses.map((own) => own.unread)).toEqual([
        { all: 900, action: 600 },
      ]);
      expect(db.reads.filter((read) => read === "rpc:unread_counts")).toEqual([
        "rpc:unread_counts",
      ]);
      expect(db.reads).not.toContain("notifications");
      // The second round ran once they answered.
      expect(db.reads).toContain("rpc:my_permissions");
      expect(db.reads).toContain("member_names");
    });

    it("keep each business's own from the one request, and none of one they left", async () => {
      db.tables.memberships = {
        data: [
          {
            role: "manager",
            perms: [],
            created_at: "2026-11-01T08:00:00Z",
            named_role: null,
            businesses: business,
          },
          {
            role: "accountant",
            perms: [],
            created_at: "2026-11-02T08:00:00Z",
            named_role: null,
            businesses: other,
          },
        ],
        error: null,
      };
      db.functions.unread_counts = {
        data: [
          { business_id: BUSINESS, kind: "clock.confirm", unread: 600 },
          { business_id: BUSINESS, kind: "team.joined", unread: 300 },
          { business_id: OTHER, kind: "pay.month_due", unread: 205 },
          { business_id: OTHER, kind: "documents.sent", unread: 30 },
          // A business they are no longer in: nothing of it shows.
          { business_id: LEFT, kind: "schedule.published", unread: 7 },
        ],
        error: null,
      };
      const member = await getCurrentMember(catalogue);
      // Their place on a staff is where the app opens.
      expect(member?.membership?.business.id).toBe(BUSINESS);
      expect(member?.unread).toEqual({ all: 900, action: 600 });
      expect(
        Object.fromEntries(
          (member?.businesses ?? []).map((own) => [
            own.business.id,
            own.unread,
          ]),
        ),
      ).toEqual({
        [BUSINESS]: { all: 900, action: 600 },
        [OTHER]: { all: 235, action: 205 },
      });
      // No read of each business on its own any more.
      expect(db.reads.filter((read) => read === "rpc:unread_counts")).toEqual([
        "rpc:unread_counts",
      ]);
      expect(db.reads).not.toContain("notifications");
    });

    it("are read page by page past max_rows, so no business's counts are cut off", async () => {
      // An accountant of 50 businesses, 25 kinds unread in each: 1,250 rows
      // in the function's order, where PostgREST answers 1,000 a request.
      db.maxRows = 1000;
      const ids = Array.from(
        { length: 50 },
        (_, i) =>
          `92000000-0000-4000-b000-${String(100 + i).padStart(12, "0")}`,
      );
      db.tables.memberships = {
        data: ids.map((id, i) => ({
          role: "accountant",
          perms: [],
          created_at: `2026-11-01T08:${String(i).padStart(2, "0")}:00Z`,
          named_role: null,
          businesses: { ...business, id, name: `Books ${i}`, slug: `b-${i}` },
        })),
        error: null,
      };
      db.functions.unread_counts = {
        data: ids.flatMap((id) => [
          { business_id: id, kind: "pay.month_due", unread: 3 },
          ...Array.from({ length: 24 }, (_, k) => ({
            business_id: id,
            kind: `other.kind_${String(k).padStart(2, "0")}`,
            unread: 1,
          })),
        ]),
        error: null,
      };
      const member = await getCurrentMember(catalogue);
      const counts = Object.fromEntries(
        (member?.businesses ?? []).map((own) => [own.business.id, own.unread]),
      );
      // The last ten businesses' rows are past the first 1,000.
      expect(counts).toEqual(
        Object.fromEntries(ids.map((id) => [id, { all: 27, action: 3 }])),
      );
      expect(member?.unread).toEqual({ all: 27, action: 3 });
      expect(db.reads.filter((read) => read === "rpc:unread_counts")).toEqual([
        "rpc:unread_counts",
        "rpc:unread_counts",
      ]);
      expect(db.reads).not.toContain("notifications");
    });

    it("are none while viewing as someone, whatever the database counts", async () => {
      db.functions.unread_counts = {
        data: [{ business_id: BUSINESS, kind: "clock.confirm", unread: 3 }],
        error: null,
      };
      db.tables.view_sessions = {
        data: { role: "manager", named_role: null, businesses: business },
        error: null,
      };
      const member = await getCurrentMember(catalogue);
      expect(member?.unread).toEqual({ all: 0, action: 0 });
      expect(member?.businesses).toEqual([]);
    });

    it("are the lines read as before while the function is missing, each one of its kind", async () => {
      for (const code of ["PGRST202", "42883"]) {
        db.reads = [];
        db.functions.unread_counts = { data: null, error: { code } };
        db.tables.notifications = {
          data: [
            { business_id: BUSINESS, kind: "clock.confirm" },
            { business_id: BUSINESS, kind: "clock.confirm" },
            { business_id: BUSINESS, kind: "team.joined" },
            { business_id: BUSINESS, kind: "chat.group" },
          ],
          error: null,
        };
        const member = await getCurrentMember(catalogue);
        expect(member?.unread).toEqual({ all: 3, action: 2 });
        expect(db.reads.indexOf("notifications")).toBeGreaterThan(
          db.reads.indexOf("rpc:unread_counts"),
        );
        // In one business, that read is all: none again for the business.
        expect(db.reads.filter((read) => read === "notifications")).toEqual([
          "notifications",
        ]);
      }
    });

    it("are read for each business on its own while the function is missing, for someone in several, as before", async () => {
      db.narrow = true;
      db.tables.memberships = {
        data: [
          {
            role: "manager",
            perms: [],
            created_at: "2026-11-01T08:00:00Z",
            named_role: null,
            businesses: business,
          },
          {
            role: "accountant",
            perms: [],
            created_at: "2026-11-02T08:00:00Z",
            named_role: null,
            businesses: other,
          },
        ],
        error: null,
      };
      db.functions.unread_counts = { data: null, error: { code: "PGRST202" } };
      // The first business's 250 lines come first: in one read of at most
      // 200 for both, the other's 20 would be cut off.
      db.tables.notifications = {
        data: [
          ...Array.from({ length: 250 }, () => ({
            business_id: BUSINESS,
            kind: "clock.confirm",
          })),
          ...Array.from({ length: 20 }, () => ({
            business_id: OTHER,
            kind: "pay.month_due",
          })),
        ],
        error: null,
      };
      const member = await getCurrentMember(catalogue);
      expect(member?.unread).toEqual({ all: 200, action: 200 });
      expect(
        Object.fromEntries(
          (member?.businesses ?? []).map((own) => [
            own.business.id,
            own.unread,
          ]),
        ),
      ).toEqual({
        [BUSINESS]: { all: 200, action: 200 },
        [OTHER]: { all: 20, action: 20 },
      });
      // The read of every business in the first round, then one a business.
      expect(db.reads.filter((read) => read === "notifications")).toHaveLength(
        3,
      );
      expect(db.eqs).toEqual(
        expect.arrayContaining([
          ["business_id", BUSINESS],
          ["business_id", OTHER],
        ]),
      );
    });

    it("are none while the table is missing too", async () => {
      db.functions.unread_counts = { data: null, error: { code: "PGRST202" } };
      db.tables.notifications = { data: null, error: { code: "PGRST205" } };
      expect((await getCurrentMember(catalogue))?.unread).toEqual({
        all: 0,
        action: 0,
      });
    });

    it("throw any other error, and a row that isn't a count", async () => {
      db.functions.unread_counts = { data: null, error: { code: "42501" } };
      await expect(getCurrentMember(catalogue)).rejects.toMatchObject({
        code: "42501",
      });
      db.functions.unread_counts = {
        data: [{ business_id: BUSINESS, kind: "clock.confirm", unread: "600" }],
        error: null,
      };
      await expect(getCurrentMember(catalogue)).rejects.toThrow();
      db.functions.unread_counts = {
        data: [{ business_id: BUSINESS, kind: "clock.confirm", unread: -1 }],
        error: null,
      };
      await expect(getCurrentMember(catalogue)).rejects.toThrow();
    });
  });

  it("has their own name twice while viewing a business as a role", async () => {
    db.tables.view_sessions = {
      data: { role: "worker", named_role: null, businesses: business },
      error: null,
    };
    const member = await getCurrentMember(catalogue);
    expect(member?.viewing).toMatchObject({ role: "worker" });
    expect(member?.name).toBe("Galit Books");
    expect(member?.ownName).toBe("Galit Books");
    expect(member?.memberName).toBeNull();
  });
});
