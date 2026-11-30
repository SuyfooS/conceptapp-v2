import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  accessTokenOf,
  cookieHeader,
  cookiesOf,
  type SessionState,
  SIGN_INS,
  type StateCookie,
  sessionCookieName,
  sessionRefusal,
  signIn,
  signInsWaitMs,
  signInWaitMs,
  withSessionDue,
} from "./session";

describe("a session due for refresh (a shift change, part 2b)", () => {
  const NAME = "sb-127-auth-token";
  const cookie = (name: string, value: string): StateCookie => ({
    name,
    value,
    domain: "127.0.0.1",
    path: "/",
    expires: -1,
    httpOnly: true,
    secure: false,
    sameSite: "Lax",
  });
  const session = (extra = "") =>
    JSON.stringify({
      access_token: "a.b.c",
      token_type: "bearer",
      expires_in: 3600,
      expires_at: 1_764_400_000,
      refresh_token: "r",
      user: { id: "u", note: extra },
    });
  const encoded = (text: string) =>
    `base64-${Buffer.from(text, "utf8").toString("base64url")}`;
  const decoded = (state: SessionState) => {
    const parts = state.cookies
      .filter((one) => one.name.startsWith(NAME))
      .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
    const value = parts.map((one) => one.value).join("");
    return JSON.parse(
      Buffer.from(value.slice("base64-".length), "base64url").toString("utf8"),
    ) as Record<string, unknown>;
  };

  it("sets the session's expires_at in the past, the token untouched, the other cookies kept", () => {
    const state: SessionState = {
      cookies: [cookie(NAME, encoded(session())), cookie("business", "b")],
      origins: [],
    };
    const due = withSessionDue(state, NAME, 1_764_500_000);
    expect(decoded(due)).toMatchObject({
      access_token: "a.b.c",
      refresh_token: "r",
      expires_at: 1_764_500_000 - 60,
    });
    expect(due.cookies.map((one) => one.name).sort()).toEqual(
      ["business", NAME].sort(),
    );
    // The state it was made from is unchanged.
    expect(decoded(state).expires_at).toBe(1_764_400_000);
  });

  it("reads a session in chunks, in their order, and writes it back in chunks of 3,180", () => {
    const value = encoded(session("x".repeat(5_000)));
    const state: SessionState = {
      cookies: [
        cookie(`${NAME}.1`, value.slice(3_180)),
        cookie(`${NAME}.0`, value.slice(0, 3_180)),
      ],
      origins: [],
    };
    const due = withSessionDue(state, NAME, 1_764_500_000);
    const names = due.cookies.map((one) => one.name);
    expect(names).toEqual(
      Array.from(
        { length: Math.ceil(value.length / 3_180) },
        (_, i) => `${NAME}.${i}`,
      ),
    );
    for (const one of due.cookies) {
      expect(one.value.length).toBeLessThanOrEqual(3_180);
    }
    expect(decoded(due).expires_at).toBe(1_764_500_000 - 60);
  });

  it("refuses a state with no session, or a session with no expires_at", () => {
    expect(() => withSessionDue({ cookies: [], origins: [] }, NAME, 1)).toThrow(
      /No sb-127-auth-token cookie/,
    );
    expect(() =>
      withSessionDue(
        {
          cookies: [cookie(NAME, encoded(JSON.stringify({ a: 1 })))],
          origins: [],
        },
        NAME,
        1,
      ),
    ).toThrow(/no expires_at/);
    // Another cookie whose name starts the same is not a chunk.
    expect(() =>
      withSessionDue(
        { cookies: [cookie(`${NAME}-code-verifier`, "x")], origins: [] },
        NAME,
        1,
      ),
    ).toThrow(/No sb-127-auth-token cookie/);
  });

  it("reads the session's access token for a read sent straight to the stack, whole or in chunks, and refuses one with none", () => {
    const whole: SessionState = {
      cookies: [cookie(NAME, encoded(session())), cookie("business", "b")],
      origins: [],
    };
    expect(accessTokenOf(whole, NAME)).toBe("a.b.c");
    const value = encoded(session("x".repeat(5_000)));
    expect(
      accessTokenOf(
        {
          cookies: [
            cookie(`${NAME}.1`, value.slice(3_180)),
            cookie(`${NAME}.0`, value.slice(0, 3_180)),
          ],
          origins: [],
        },
        NAME,
      ),
    ).toBe("a.b.c");
    expect(() =>
      accessTokenOf(
        {
          cookies: [cookie(NAME, encoded(JSON.stringify({ a: 1 })))],
          origins: [],
        },
        NAME,
      ),
    ).toThrow(/no access token/);
    expect(() => accessTokenOf({ cookies: [], origins: [] }, NAME)).toThrow(
      /No sb-127-auth-token cookie/,
    );
  });

  it("sends the session's cookies as a browser does, in one header", () => {
    expect(
      cookieHeader({
        cookies: [cookie(NAME, "v1"), cookie("ca_business", "b")],
        origins: [],
      }),
    ).toBe(`${NAME}=v1; ca_business=b`);
  });
});

describe("signing in under the auth server's limit (part 3b's 100 punchers)", () => {
  const minute = 60_000;

  it("waits only once the window holds the run's count, until the one that would pass it leaves", () => {
    expect(SIGN_INS).toEqual({ count: 110, windowMs: 5 * minute });
    const now = 10 * minute;
    const limit = { count: 3, windowMs: 5 * minute };
    expect(signInWaitMs([], now, limit)).toBe(0);
    expect(signInWaitMs([now - 1_000, now - 500], now, limit)).toBe(0);
    // Three in the window: wait until the oldest of them leaves it.
    expect(
      signInWaitMs([now - 4 * minute, now - 1_000, now - 500], now, limit),
    ).toBe(minute + 1);
    // Older ones count for nothing, nor do times not yet come.
    expect(
      signInWaitMs(
        [now - 6 * minute, now - 7 * minute, now - 1_000, now + 1_000],
        now,
        limit,
      ),
    ).toBe(0);
    // Past the count, until enough have left that one more is the count.
    expect(
      signInWaitMs(
        [now - 4 * minute, now - 3 * minute, now - 2 * minute, now - minute],
        now,
        limit,
      ),
    ).toBe(2 * minute + 1);
  });

  it("says how long until many more have gone, each as soon as the limit lets it: what a burst waits before it begins", () => {
    const now = 10 * minute;
    const limit = { count: 3, windowMs: 5 * minute };
    expect(signInsWaitMs([], now, 0, limit)).toBe(0);
    expect(signInsWaitMs([], now, 3, limit)).toBe(0);
    // A fourth waits for the first of the three to leave, as one more would.
    expect(signInsWaitMs([], now, 4, limit)).toBe(5 * minute + 1);
    // Two more after three: each waits for the next oldest to leave.
    const three = [now - 4 * minute, now - 3 * minute, now - minute];
    expect(signInsWaitMs(three, now, 1, limit)).toBe(
      signInWaitMs(three, now, limit),
    );
    expect(signInsWaitMs(three, now, 2, limit)).toBe(2 * minute + 1);
    // The run's own limit: 100 more with 10 already in the window go at once.
    expect(
      signInsWaitMs(
        Array.from({ length: 10 }, () => now - minute),
        now,
        100,
      ),
    ).toBe(0);
    expect(
      signInsWaitMs(
        Array.from({ length: 11 }, () => now - minute),
        now,
        100,
      ),
    ).toBe(4 * minute + 1);
  });

  it("is kept across the run's projects by the times alone, before each verification", () => {
    const source = readFileSync(join(__dirname, "session.ts"), "utf8");
    const before = source.indexOf(
      "const waitMs = signInWaitMs(signInTimes(), Date.now());",
    );
    expect(before).toBeGreaterThan(0);
    expect(source.indexOf("await supabase.auth.verifyOtp(")).toBeGreaterThan(
      before,
    );
    // Only a time goes to the file: never a token, a cookie or an email.
    expect(source).toContain(
      ["appendFileSync(outPath(FILES.signIns), `$", "{Date.now()}\\n`);"].join(
        "",
      ),
    );
    // Cleared with the run's other files at its start, and never uploaded.
    expect(
      readFileSync(join(__dirname, "playwright.config.ts"), "utf8"),
    ).toContain("    FILES.signIns,\n");
    expect(
      readFileSync(
        join(__dirname, "..", ".github/workflows/measure.yml"),
        "utf8",
      ),
    ).not.toContain("sign-ins");
  });
});

const OK = {
  email: "p900001@scale.conceptapp.invalid",
  supabaseUrl: "http://127.0.0.1:54321",
  appUrl: "http://127.0.0.1:3100",
  buildSupabaseUrl: "http://127.0.0.1:3101",
};

describe("signing in without SMS", () => {
  it("takes the cookie name the app reads, the same for the stack and the counter", () => {
    expect(sessionCookieName("http://127.0.0.1:54321")).toBe(
      "sb-127-auth-token",
    );
    expect(sessionCookieName("http://127.0.0.1:3101")).toBe(
      "sb-127-auth-token",
    );
    expect(sessionCookieName("http://localhost:3101")).toBe(
      "sb-localhost-auth-token",
    );
  });

  it("signs in the test business's logins, on this machine", () => {
    expect(sessionRefusal(OK)).toBeNull();
  });

  it("refuses anyone else's email", () => {
    for (const email of [
      "owner@example.com",
      "p000001@scale.conceptapp.invalid.example.com",
      "demo-owner@conceptapp.invalid",
    ]) {
      expect(sessionRefusal({ ...OK, email }), email).toMatch(
        /is not one of the test business's logins$/,
      );
    }
  });

  it("refuses a Supabase, an app or a build off this machine, or not plain http, each for its own reason", () => {
    for (const [over, why] of [
      [
        { supabaseUrl: "https://abcdefghijklmnop.supabase.co" },
        /^The Supabase the harness signs in on isn't plain http on this machine$/,
      ],
      [
        { supabaseUrl: "https://127.0.0.1:54321" },
        /^The Supabase the harness signs in on isn't plain http on this machine$/,
      ],
      [
        { supabaseUrl: "not a url" },
        /^The Supabase the harness signs in on has no address that can be read$/,
      ],
      [
        { appUrl: "https://conceptapp.example.com" },
        /^The app isn't plain http on this machine$/,
      ],
      // Refused by the loopback rule before the cookie names differ.
      [
        { buildSupabaseUrl: "http://10.0.0.5:3101" },
        /^The build's Supabase isn't this machine$/,
      ],
      // Only the loopback rule refuses these: plain http, and the cookie
      // still sb-127-auth-token, or the app's host apart from it.
      [
        { supabaseUrl: "http://127.evil.example:54321" },
        /^The Supabase the harness signs in on isn't this machine$/,
      ],
      [
        { supabaseUrl: "http://abcdefghijklmnop.supabase.co" },
        /^The Supabase the harness signs in on isn't this machine$/,
      ],
      [
        { appUrl: "http://conceptapp.example.com" },
        /^The app isn't this machine$/,
      ],
      [
        { buildSupabaseUrl: "http://127.evil.example:3101" },
        /^The build's Supabase isn't this machine$/,
      ],
    ] as const) {
      expect(sessionRefusal({ ...OK, ...over }), JSON.stringify(over)).toMatch(
        why,
      );
    }
  });

  it("refuses a session the app would not read: another cookie name", () => {
    expect(
      sessionRefusal({ ...OK, buildSupabaseUrl: "http://localhost:3101" }),
    ).toMatch(/another name/);
  });

  it("throws before it asks anything of the auth server when refused", async () => {
    await expect(
      signIn({
        ...OK,
        email: "someone@example.com",
        business: "5ca1e300-0000-4000-b000-000000000300",
        publishableKey: "sb_publishable_x",
        secretKey: "sb_secret_x",
      }),
    ).rejects.toThrow(/^Refused/);
  });

  it("keeps the latest of each cookie for the app's host, the removed ones left out", () => {
    const cookies = cookiesOf(
      [
        { name: "sb-127-auth-token", value: "old", options: { maxAge: 100 } },
        { name: "sb-127-auth-token", value: "", options: { maxAge: 0 } },
        {
          name: "sb-127-auth-token.0",
          value: "base64-aaa",
          options: { maxAge: 400, path: "/" },
        },
        { name: "sb-127-auth-token.1", value: "bbb", options: {} },
        {
          name: "sb-127-auth-token-code-verifier",
          value: "v",
          options: { maxAge: 0 },
        },
      ],
      "127.0.0.1",
      1_000_000,
    );
    expect(cookies.map((c) => c.name)).toEqual([
      "sb-127-auth-token.0",
      "sb-127-auth-token.1",
    ]);
    expect(cookies[0]).toMatchObject({
      value: "base64-aaa",
      domain: "127.0.0.1",
      path: "/",
      expires: 1_000 + 400,
      httpOnly: true,
      secure: false,
      sameSite: "Lax",
    });
    expect(cookies[1]?.expires).toBe(-1);
  });
});
