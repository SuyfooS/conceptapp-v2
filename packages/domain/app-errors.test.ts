import { describe, expect, it } from "vitest";
import {
  APP_ERROR_MESSAGE_MAX,
  APP_ERROR_READ_MAX,
  APP_ERROR_ROUTE_MAX,
  AppErrorReport,
  cleanErrorMessage,
  cleanRoutePath,
  errorDigest,
  errorText,
  firstCharacters,
  OTHER_SERVER_ERROR,
  releaseOf,
  SCRUBBED,
  SERVER_ERROR_KINDS,
  scrubErrorText,
  serverErrorKind,
  serverErrorReport,
} from "./app-errors";

// The error log keeps a server error's message only scrubbed: nothing in it
// may say who (closing the pilot, PR 12). Phone numbers in the forms people
// and systems write them, emails, long digit runs, UUIDs, keys and tokens,
// IPv4 addresses and query strings go; Hebrew and short numbers stay. The
// database runs the same rules again (private.scrub_error_text), so what
// this gives must come through them unchanged.

const scrub = scrubErrorText;

/** No digit run of six or more, with or without separators, is left. */
const noLongNumber = (text: string) =>
  expect(text, text).not.toMatch(/[0-9](?:[^A-Za-z]{0,3}[0-9]){5,}/);

describe("scrubErrorText: phone numbers", () => {
  const phones = [
    // Israeli mobiles, as people and systems write them.
    "0501234567",
    "050-1234567",
    "050-123-4567",
    "050 123 4567",
    "050 1234567",
    "050.123.4567",
    "(050) 123-4567",
    "050 - 123 - 4567",
    "050    123    4567",
    "050/123/4567",
    "050 / 123 / 4567",
    "050,123,4567",
    "050, 123, 4567",
    "050_123_4567",
    // Landlines.
    "03-1234567",
    "031234567",
    "08 6123456",
    // E.164 and the international forms.
    "+972501234567",
    "+972-50-123-4567",
    "+972 50 123 4567",
    "+972 (0)50 123 4567",
    "972501234567",
    "972-50-1234567",
    "00972501234567",
    "+1 (415) 555-2671",
    "+44 20 7946 0958",
    "+33 1 23 45 67 89",
  ];

  it.each(phones)("takes out %s", (phone) => {
    const out = scrub(phone);
    noLongNumber(out);
    expect(out).toContain(SCRUBBED.number);
    expect(out).not.toMatch(/[0-9]{3}/);
  });

  it("takes them out inside Hebrew and English sentences, and keeps the words", () => {
    expect(scrub("לא נמצא משתמש עם המספר 050-1234567 בעסק")).toBe(
      "לא נמצא משתמש עם המספר # בעסק",
    );
    expect(scrub("Key (phone)=(+972501234567) already exists.")).toBe(
      "Key (phone)=(#) already exists.",
    );
    expect(scrub("phone=+972-50-123-4567&x=1 failed")).toBe(
      "phone=#&x=1 failed",
    );
  });

  it("joins a number split by a dash of another kind, a hard space or a mark Hebrew text puts around numbers", () => {
    for (const phone of [
      "050\u20131234567", // en dash
      "050\u20141234567", // em dash
      "050\u22121234567", // minus sign
      "050\u05be123\u05be4567", // maqaf
      "050\u2027123\u20274567", // hyphenation point
      "050\u00a01234567", // no-break space
      "050\u202f123\u202f4567", // narrow no-break space
      "\u200f050-1234567\u200f", // right-to-left marks
      "\u200e+972\u200e-50-123-4567", // left-to-right marks
      "050\u200b1234567", // zero-width space
      "050\u2066123\u20694567", // isolates
      "050\u00ad1234567", // soft hyphen
      "050\ufeff1234567", // byte-order mark
    ]) {
      expect(scrub(phone), JSON.stringify(phone)).toBe(SCRUBBED.number);
    }
    // A maqaf between words is a dash too: only how it looks changes.
    expect(scrub("בית־ספר")).toBe("בית-ספר");
  });

  it("takes out a number written over two lines", () => {
    expect(scrub("050-\n1234567")).toBe(SCRUBBED.number);
    expect(scrub("050\r\n123\t4567")).toBe(SCRUBBED.number);
  });

  it("takes out a number split by many spaces or blank lines: spaces are made one before the rules look", () => {
    expect(scrub("050          1234567")).toBe(SCRUBBED.number);
    expect(scrub("050\n\n\n\n123\n\n\n\n4567")).toBe(SCRUBBED.number);
    expect(scrub("050\r\n\r\n\t  123  4567")).toBe(SCRUBBED.number);
    expect(scrub("המספר\n\n\n\n050  -  1234567\n\n\nלא נמצא")).toBe(
      "המספר # לא נמצא",
    );
  });
});

describe("scrubErrorText: emails", () => {
  it.each([
    "dana@example.com",
    "dana.levi+work@example.co.il",
    "DANA@EXAMPLE.COM",
    "d_l-1@mail.sub.example.org",
    "שלום@דוגמה.קום",
  ])("takes out %s", (email) => {
    const out = scrub(email);
    expect(out).toBe(SCRUBBED.email);
    expect(out).not.toContain("@");
  });

  it("takes them out inside a sentence, keeping the brackets and quotes around them", () => {
    expect(scrub("Key (email)=(a.b@c.com) already exists.")).toBe(
      "Key (email)=([email]) already exists.",
    );
    expect(scrub('invalid "dana@example.com", try again')).toBe(
      'invalid "[email]", try again',
    );
    expect(scrub("נשלח אל dana@example.com היום")).toBe("נשלח אל [email] היום");
    expect(scrub("<dana@example.com>")).toBe("<[email]>");
  });

  it("leaves an @ that is no address", () => {
    expect(scrub("import @domain/app-errors failed")).toBe(
      "import @domain/app-errors failed",
    );
    expect(scrub("user@localhost refused")).toBe("user@localhost refused");
  });
});

describe("scrubErrorText: long digit runs", () => {
  it.each([
    ["123456", "#"],
    ["123456782", "#"], // an Israeli ID
    ["12345678-2", "#"],
    ["4580 1234 5678 9012", "#"], // a card
    ["4580-1234-5678-9012", "#"],
    ["12-345-678901", "#"], // an account
    ["2026-11-28", "#"], // a date
    ["28.11.2026", "#"],
    ["28/11/2026", "#"],
    ["1,234,567", "#"], // as 1234567 is
    ["a total of 1,234,567 rows", "a total of # rows"],
    ["account 123456 closed", "account # closed"],
    ["abc1234567def", "abc#def"],
    ["your code is 482913", "your code is #"], // an SMS code
  ])("takes out %s", (text, expected) => {
    expect(scrub(text)).toBe(expected);
  });

  it("keeps short numbers: a status, a line, an error code, a time, a version", () => {
    for (const text of [
      "duplicate key (SQLSTATE 23505)",
      "PGRST202",
      "status 503",
      "page.tsx:1234:56",
      "at 08:00:00",
      "next 16.4.6",
      "12345",
      "1 2 3 4 5",
      "12,345",
      "at 08:00:00, 09:30:00 and 10:00:00",
    ]) {
      expect(scrub(text)).toBe(text);
    }
  });
});

describe("scrubErrorText: ids, keys, addresses and queries", () => {
  it("takes out a UUID, lower or upper case, alone or in a path", () => {
    expect(scrub("6f1e2d3c-4b5a-4987-a654-3210fedcba98")).toBe(SCRUBBED.id);
    expect(scrub("6F1E2D3C-4B5A-4987-A654-3210FEDCBA98")).toBe(SCRUBBED.id);
    expect(
      scrub("No membership for e1000000-0000-4000-a000-000000000001 in it"),
    ).toBe("No membership for [id] in it");
    expect(scrub("/team/6f1e2d3c-4b5a-4987-a654-3210fedcba98/file")).toBe(
      "/team/[id]/file",
    );
  });

  it("takes out a key or token: a long run with a digit", () => {
    expect(
      scrub(
        "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dBjftJeZ4CVPmB92K27uhbUJU1p1r_wW1gFWFOEjXk",
      ),
    ).toBe("Bearer [token].[token].[token]");
    // Not a key's real shape, so no scanner takes it for one.
    expect(scrub("key xx_test_N7UND0UgjKTVK-Uodkm0Hg_xSvEMPvz")).toBe(
      "key [token]",
    );
    expect(scrub("hash a94a8fe5ccb19ba61c4c0873d391e987982fbbd3")).toBe(
      "hash [token]",
    );
  });

  it("keeps a long word with no digit", () => {
    const text = "PostgrestFilterBuilderSomethingRatherLong failed";
    expect(scrub(text)).toBe(text);
  });

  it("takes out an IPv4 address and keeps its port", () => {
    expect(scrub("connect ECONNREFUSED 10.0.0.12:5432")).toBe(
      "connect ECONNREFUSED [ip]:5432",
    );
    expect(scrub("from 84.1.2.3")).toBe("from [ip]");
  });

  it("takes out a query string after an address or a path", () => {
    expect(
      scrub(
        "fetch failed: https://abc.supabase.co/rest/v1/profiles?select=*&phone=eq.972501234567 (500)",
      ),
    ).toBe("fetch failed: https://abc.supabase.co/rest/v1/profiles?… (500)");
    expect(scrub("GET /join?invite=abc&name=דנה")).toBe("GET /join?…");
    expect(scrub("https://example.com?x=1")).toBe("https://example.com?…");
  });

  it("keeps a question in words", () => {
    expect(scrub("מה קרה? Who knows?")).toBe("מה קרה? Who knows?");
  });
});

describe("scrubErrorText: what stays", () => {
  it("keeps Hebrew text whole, with its points", () => {
    for (const text of [
      "לא הצלחנו לשמור את המשמרת",
      "שָׁלוֹם עוֹלָם",
      "הרשימה „פתיחה” לא נשלחה (3 פריטים)",
      "Cannot read properties of undefined (reading 'שם')",
    ]) {
      expect(scrub(text)).toBe(text);
    }
  });

  it("makes every space one and trims", () => {
    expect(scrub("  a\n\tb   c \u0000 ")).toBe("a b c");
    expect(scrub("\u2028line\u2029")).toBe("line");
  });

  it("puts the replacement mark for half a character", () => {
    expect(scrub("abc\ud800def")).toBe("abc\ufffddef");
    expect(scrub("x\udc00")).toBe("x\ufffd");
    expect(scrub("ok 😀")).toBe("ok 😀");
  });

  it("gives nothing for nothing", () => {
    expect(scrub("")).toBe("");
    expect(scrub("   ")).toBe("");
  });
});

describe("scrubErrorText: a long text", () => {
  it("reads only the first thousand characters, and drops a word cut there", () => {
    const head = "x ".repeat(APP_ERROR_READ_MAX / 2 - 3); // 994 characters
    expect(scrub(`${head}050123 4567 and more`)).toBe(head.trim());
    expect(scrub(`${head}dana@exa mple.com`)).toBe(head.trim());
  });

  it("reads only the first thousand even when cleaning leaves far fewer: what comes after is lost", () => {
    // 1492 characters, 212 if all were cleaned, under the 300 kept; but only
    // the first thousand are read (APP_ERROR_READ_MAX), so the end is lost.
    const ids = Array(40).fill("6f1e2d3c-4b5a-4987-a654-3210fedcba98");
    const message = `${ids.join(" ")} TAIL-MESSAGE`;
    const kept = cleanErrorMessage(message);
    expect(kept).toBe(Array(27).fill(SCRUBBED.id).join(" "));
    expect(kept).not.toContain("TAIL");
  });

  it("is quick on a huge text, and on one made to be slow", () => {
    const started = performance.now();
    for (const text of [
      // Huge: only the first thousand are read.
      `a@${"b".repeat(200_000)}`,
      `/${"a".repeat(200_000)} `,
      `${"a ".repeat(100_000)}`,
      "1 ".repeat(100_000),
      // Just under the thousand, each a worst case of one rule.
      `a@${"b".repeat(990)} `,
      `${"/".repeat(990)} `,
      `${"a".repeat(990)} `,
      `${"1-".repeat(495)}x `,
      `${"@.".repeat(495)} `,
      `${"a@b".repeat(330)} `,
      `${"1.".repeat(495)} `,
      `${"-".repeat(990)} `,
    ]) {
      expect(scrub(text).length).toBeLessThanOrEqual(APP_ERROR_READ_MAX + 8);
    }
    expect(performance.now() - started).toBeLessThan(2_000);
  });
});

describe("scrubErrorText: running again changes nothing", () => {
  const samples = [
    "fetch failed: https://abc.supabase.co/rest/v1/x?phone=0501234567",
    "Key (email)=(a.b@c.com) already exists.",
    "6f1e2d3c-4b5a-4987-a654-3210fedcba98 and 050-1234567 and 10.0.0.12",
    "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9 /a?b",
    "לא נמצא משתמש עם המספר 050-1234567 בעסק",
    `${"שגיאה ".repeat(80)}050-1234567`,
    "050    123    4567 and 050\n\n\n\n123\n\n\n\n4567",
    "050/123/4567 on 28/11/2026",
    "050,123,4567 or 050_123_4567 or 050־123־4567, at 08:00:00",
  ];

  it.each(samples)("on %s", (text) => {
    expect(scrub(scrub(text))).toBe(scrub(text));
    expect(cleanErrorMessage(cleanErrorMessage(text))).toBe(
      cleanErrorMessage(text),
    );
  });

  it("even when the cut falls inside what was put in", () => {
    // Scrubbed, it is 301 characters, the last two "?…": the cut keeps "?".
    const path = `${"a".repeat(APP_ERROR_MESSAGE_MAX - 4)} /p?x=1`;
    const once = cleanErrorMessage(path);
    expect(once.endsWith("/p?")).toBe(true);
    expect(cleanErrorMessage(once)).toBe(once);
  });
});

describe("cleanErrorMessage", () => {
  it("cuts to 300 characters after scrubbing", () => {
    const message = `${"א".repeat(500)}`;
    expect(Array.from(cleanErrorMessage(message))).toHaveLength(
      APP_ERROR_MESSAGE_MAX,
    );
    // A number near the start is taken out before the cut counts.
    const withNumber = `${"0501234567 ".repeat(40)}`;
    expect(cleanErrorMessage(withNumber)).not.toMatch(/[0-9]/);
  });

  it("never splits a character in two", () => {
    const out = cleanErrorMessage("😀".repeat(400));
    expect(Array.from(out)).toHaveLength(APP_ERROR_MESSAGE_MAX);
    expect(out).not.toMatch(/[\ud800-\udfff]/u);
  });

  it("leaves no space at the end of a cut", () => {
    const out = cleanErrorMessage(`${"a".repeat(299)} b`);
    expect(out).toBe("a".repeat(299));
  });
});

describe("cleanRoutePath", () => {
  it("keeps a route's pattern as Next.js gives it", () => {
    for (const path of [
      "/(app)/team/[person]/page",
      "/(app)/clock/page",
      "/cron/notifications/route",
      "/proxy",
      "/(admin)/admin/businesses/[slug]/settings/page",
    ]) {
      expect(cleanRoutePath(path)).toBe(path);
    }
  });

  it("keeps nothing of who from a real address given by mistake", () => {
    expect(
      cleanRoutePath(
        "/team/6f1e2d3c-4b5a-4987-a654-3210fedcba98?phone=0501234567",
      ),
    ).toBe("/team/[id]?…");
  });

  it("cuts to 200 characters, and says ? for none", () => {
    expect(Array.from(cleanRoutePath(`/${"a/".repeat(200)}`))).toHaveLength(
      APP_ERROR_ROUTE_MAX,
    );
    expect(cleanRoutePath("")).toBe("?");
    expect(cleanRoutePath("   ")).toBe("?");
    expect(cleanRoutePath(undefined)).toBe("?");
    expect(cleanRoutePath(42)).toBe("?");
  });
});

describe("firstCharacters", () => {
  it("counts characters as the database does, not halves", () => {
    expect(firstCharacters("abc", 5)).toBe("abc");
    expect(firstCharacters("abcdef", 3)).toBe("abc");
    expect(firstCharacters("😀😀😀", 2)).toBe("😀😀");
    expect(firstCharacters("😀😀", 2)).toBe("😀😀");
    expect(firstCharacters(`a${"😀".repeat(10)}`, 4)).toBe("a😀😀😀");
  });
});

describe("errorText", () => {
  it("reads an Error's name and message", () => {
    expect(errorText(new Error("boom"))).toBe("boom");
    expect(errorText(new TypeError("x is undefined"))).toBe(
      "TypeError: x is undefined",
    );
    class OwnError extends Error {
      override name = "OwnError";
    }
    expect(errorText(new OwnError("no"))).toBe("OwnError: no");
  });

  it("reads a thrown string or an object's message, else nothing", () => {
    expect(errorText("plain")).toBe("plain");
    expect(errorText({ message: "from PostgREST", code: "23505" })).toBe(
      "from PostgREST",
    );
    expect(errorText({ message: 42 })).toBe("");
    expect(errorText(42)).toBe("");
    expect(errorText(null)).toBe("");
    expect(errorText(undefined)).toBe("");
  });

  it("gives nothing when reading the message throws", () => {
    const hostile = new Error("x");
    Object.defineProperty(hostile, "message", {
      get() {
        throw new Error("no");
      },
    });
    expect(errorText(hostile)).toBe("");
    const proxy = new Proxy(
      {},
      {
        has() {
          throw new Error("no");
        },
      },
    );
    expect(errorText(proxy)).toBe("");
  });
});

describe("errorDigest", () => {
  it("takes Next.js's digest, and nothing else", () => {
    expect(
      errorDigest(Object.assign(new Error("x"), { digest: "2854723" })),
    ).toBe("2854723");
    expect(errorDigest({ digest: "DYNAMIC_SERVER_USAGE" })).toBe(
      "DYNAMIC_SERVER_USAGE",
    );
    expect(
      errorDigest({ digest: "NEXT_REDIRECT;replace;/me;307;" }),
    ).toBeNull();
    expect(errorDigest({ digest: "x".repeat(65) })).toBeNull();
    expect(errorDigest({ digest: 12 })).toBeNull();
    expect(errorDigest(new Error("x"))).toBeNull();
    expect(errorDigest("x")).toBeNull();
    expect(errorDigest(null)).toBeNull();
  });
});

describe("serverErrorKind", () => {
  it("is where Next.js says it happened, else server", () => {
    for (const kind of SERVER_ERROR_KINDS) {
      expect(serverErrorKind(kind)).toBe(kind);
    }
    expect(serverErrorKind("middleware")).toBe(OTHER_SERVER_ERROR);
    expect(serverErrorKind(undefined)).toBe(OTHER_SERVER_ERROR);
  });
});

describe("releaseOf", () => {
  it("is the commit's first 7 characters, or null", () => {
    expect(releaseOf("ef7f7a30c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6")).toBe(
      "ef7f7a3",
    );
    expect(releaseOf("EF7F7A30")).toBe("ef7f7a3");
    expect(releaseOf(" ef7f7a3 ")).toBe("ef7f7a3");
    expect(releaseOf(undefined)).toBeNull();
    expect(releaseOf("")).toBeNull();
    expect(releaseOf("local")).toBeNull();
    expect(releaseOf("ef7f7a")).toBeNull();
  });
});

describe("serverErrorReport", () => {
  it("gives the five fields, scrubbed, and they pass the schema", () => {
    const error = Object.assign(
      new Error(
        "No profile for dana@example.com (050-1234567) at /me?x=1, id 6f1e2d3c-4b5a-4987-a654-3210fedcba98",
      ),
      { digest: "3391482" },
    );
    const report = serverErrorReport({
      error,
      routePath: "/(app)/me/page",
      routeType: "render",
      commit: "ef7f7a30c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6",
    });
    expect(report).toEqual({
      kind: "render",
      routePath: "/(app)/me/page",
      message: "No profile for [email] (#) at /me?… id [id]",
      digest: "3391482",
      release: "ef7f7a3",
    });
    expect(Object.keys(report).sort()).toEqual([
      "digest",
      "kind",
      "message",
      "release",
      "routePath",
    ]);
    expect(AppErrorReport.parse(report)).toEqual(report);
  });

  it("holds for any thrown value and any context", () => {
    for (const error of [undefined, null, 42, "x", {}, new Error("")]) {
      const report = serverErrorReport({
        error,
        routePath: undefined,
        routeType: undefined,
        commit: undefined,
      });
      expect(AppErrorReport.safeParse(report).success).toBe(true);
      expect(report.kind).toBe(OTHER_SERVER_ERROR);
      expect(report.routePath).toBe("?");
    }
  });
});

describe("AppErrorReport", () => {
  const good = {
    kind: "action",
    routePath: "/(app)/clock/page",
    message: "x",
    digest: null,
    release: null,
  };

  it("takes the five fields and nothing more", () => {
    expect(AppErrorReport.safeParse(good).success).toBe(true);
    expect(
      AppErrorReport.safeParse({ ...good, path: "/clock?x=1" }).success,
    ).toBe(false);
    expect(
      AppErrorReport.safeParse({ ...good, headers: { cookie: "x" } }).success,
    ).toBe(false);
  });

  it("refuses the database's own kinds, a bad kind, and what is too long", () => {
    for (const change of [
      { kind: "overflow" },
      { kind: "browser-overflow" },
      { kind: "Render" },
      { kind: "x" },
      { kind: "a".repeat(25) },
      { routePath: "" },
      { routePath: "a".repeat(APP_ERROR_ROUTE_MAX + 1) },
      { message: "a".repeat(APP_ERROR_MESSAGE_MAX + 1) },
      { digest: "a;b" },
      { release: "local" },
    ]) {
      expect(
        AppErrorReport.safeParse({ ...good, ...change }).success,
        JSON.stringify(change),
      ).toBe(false);
    }
    expect(
      AppErrorReport.safeParse({ ...good, message: "😀".repeat(300) }).success,
    ).toBe(true);
  });
});
