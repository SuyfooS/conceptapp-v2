import { describe, expect, it } from "vitest";
import {
  cookiesOf,
  sessionCookieName,
  sessionRefusal,
  signIn,
} from "./session";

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

  it("refuses a Supabase, an app or a build off this machine, or not plain http", () => {
    for (const over of [
      { supabaseUrl: "https://abcdefghijklmnop.supabase.co" },
      { supabaseUrl: "https://127.0.0.1:54321" },
      { supabaseUrl: "not a url" },
      { appUrl: "https://conceptapp.example.com" },
      { buildSupabaseUrl: "http://10.0.0.5:3101" },
    ]) {
      expect(
        sessionRefusal({ ...OK, ...over }),
        JSON.stringify(over),
      ).not.toBeNull();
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
