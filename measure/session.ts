import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { BUSINESS_COOKIE } from "@domain/businesses";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { isLoopbackHost } from "./outbound";
import { FILES, outPath } from "./run-env";
import { refuseUnlessTestLogin } from "./scale/guard";

/**
 * Signing in without SMS (the plan's 1.6; docs/measure.md): the local
 * stack's secret key makes a one-time recovery token for a login of the
 * test business (`auth.admin.generateLink`, which sends nothing), and a
 * server client of @supabase/ssr, the app's own library, verifies it and
 * hands over the session's cookies, which a browser context then carries.
 * The demo door does the same (app/(auth)/enter/actions.ts) for the demo
 * people only; this is the harness's, for the `.invalid` logins only, on
 * loopback only. It calls the stack directly, never through the counter,
 * so no sign-in counts towards a screen.
 *
 * Each call is a session of its own: a refresh token rotates, so two
 * contexts must never share one past its first refresh. The run signs its
 * viewers in again at the start of every project (./test.ts).
 */

/** A cookie as a Playwright storage state holds it. */
export type StateCookie = {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires: number;
  httpOnly: boolean;
  secure: boolean;
  sameSite: "Lax" | "Strict" | "None";
};

export type SessionState = {
  cookies: StateCookie[];
  origins: {
    origin: string;
    localStorage: { name: string; value: string }[];
  }[];
};

/**
 * The name @supabase/ssr gives a project's session cookie: its storage key,
 * `sb-<the URL's first label>-auth-token` (packages/db/supabase/cookies.ts
 * reads it the same way; measure/ may not import it).
 */
export function sessionCookieName(supabaseUrl: string): string {
  return `sb-${new URL(supabaseUrl).hostname.split(".")[0]}-auth-token`;
}

/**
 * Why this sign-in must not happen, or null: an email of anyone but the
 * test business's people, a Supabase or an app that isn't this machine, or
 * a session cookie the app would not read (another name).
 */
export function sessionRefusal(options: {
  email: string;
  supabaseUrl: string;
  appUrl: string;
  buildSupabaseUrl: string;
}): string | null {
  try {
    refuseUnlessTestLogin(options.email);
  } catch (error) {
    return (error as Error).message
      .replace(/^Refused: /, "")
      .replace(/\.$/, "");
  }
  for (const [label, url] of [
    ["The Supabase the harness signs in on", options.supabaseUrl],
    ["The app", options.appUrl],
    ["The build's Supabase", options.buildSupabaseUrl],
  ] as const) {
    let host: string;
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "http:")
        return `${label} isn't plain http on this machine`;
      host = parsed.hostname;
    } catch {
      return `${label} has no address that can be read`;
    }
    if (!isLoopbackHost(host)) return `${label} isn't this machine`;
  }
  if (
    sessionCookieName(options.supabaseUrl) !==
    sessionCookieName(options.buildSupabaseUrl)
  ) {
    return "The session cookie would take another name than the app reads: sign in on the same host the build reaches";
  }
  return null;
}

type SetCookie = {
  name: string;
  value: string;
  options: { maxAge?: number; path?: string };
};

/**
 * The cookies a sign-in set, as the browser keeps them for the app's host:
 * a removed one (empty, or gone at once) left out, the latest of each name.
 */
export function cookiesOf(
  set: readonly SetCookie[],
  appHost: string,
  now = Date.now(),
): StateCookie[] {
  const jar = new Map<string, StateCookie>();
  for (const cookie of set) {
    const gone = cookie.value === "" || cookie.options.maxAge === 0;
    if (gone) {
      jar.delete(cookie.name);
      continue;
    }
    jar.set(cookie.name, {
      name: cookie.name,
      value: cookie.value,
      domain: appHost,
      path: cookie.options.path ?? "/",
      expires:
        cookie.options.maxAge === undefined
          ? -1
          : Math.floor(now / 1000) + cookie.options.maxAge,
      httpOnly: true,
      secure: false,
      sameSite: "Lax",
    });
  }
  return [...jar.values()];
}

/** @supabase/ssr's prefix for a cookie it wrote in base64url, and its chunks' size. */
const BASE64 = "base64-";
const CHUNK = 3180;

/**
 * The same session, as a browser would hold it once its access token's
 * time has passed (the plan's 2.1, "A shift change"): the session cookie's
 * `expires_at` (or its chunks', `<name>.0`, `<name>.1`…, joined in order)
 * set to `nowSeconds` less a minute, so the app's first read of it asks
 * the auth server for a refresh. The token itself is untouched: only the
 * time the app reads. Written back as @supabase/ssr writes it, in base64url
 * when it was, in chunks of 3,180 characters when it is longer.
 */
export function withSessionDue(
  state: SessionState,
  cookieName: string,
  nowSeconds: number,
): SessionState {
  const chunk = chunkOf(cookieName);
  const { first, encoded, session } = sessionIn(state, cookieName, "make due");
  if (typeof session.expires_at !== "number") {
    throw new Error(`The ${cookieName} cookie holds no expires_at`);
  }
  session.expires_at = nowSeconds - 60;
  const text = JSON.stringify(session);
  const out = encoded
    ? `${BASE64}${Buffer.from(text, "utf8").toString("base64url")}`
    : text;
  const pieces: string[] = [];
  for (let at = 0; at < out.length; at += CHUNK) {
    pieces.push(out.slice(at, at + CHUNK));
  }
  const cookies = pieces.map((piece, index) => ({
    ...first,
    name: pieces.length === 1 ? cookieName : `${cookieName}.${index}`,
    value: piece,
  }));
  return {
    ...state,
    cookies: [
      ...state.cookies.filter((cookie) => chunk(cookie.name) === null),
      ...cookies,
    ],
  };
}

/**
 * Which chunk of the session cookie a cookie is: 0 for `<name>` itself,
 * n for `<name>.n`, null for any other cookie.
 */
const chunkOf = (cookieName: string) => (name: string) =>
  name === cookieName
    ? 0
    : name.startsWith(`${cookieName}.`) &&
        /^\d+$/.test(name.slice(cookieName.length + 1))
      ? Number(name.slice(cookieName.length + 1))
      : null;

/** The session @supabase/ssr keeps in the cookie (or its chunks, joined in order), as JSON. */
function sessionIn(state: SessionState, cookieName: string, why: string) {
  const chunk = chunkOf(cookieName);
  const parts = state.cookies
    .filter((cookie) => chunk(cookie.name) !== null)
    .sort((a, b) => (chunk(a.name) ?? 0) - (chunk(b.name) ?? 0));
  const first = parts[0];
  if (!first) throw new Error(`No ${cookieName} cookie to ${why}`);
  const value = parts.map((cookie) => cookie.value).join("");
  const encoded = value.startsWith(BASE64);
  const json = encoded
    ? Buffer.from(value.slice(BASE64.length), "base64url").toString("utf8")
    : value;
  return {
    first,
    encoded,
    session: JSON.parse(json) as Record<string, unknown>,
  };
}

/**
 * The session's access token, for a read sent straight to the stack's API
 * as the person (part 3b's database project asks PostgREST each read the
 * app makes, as its viewer, beside its plan): never printed, never kept.
 */
export function accessTokenOf(state: SessionState, cookieName: string): string {
  const { session } = sessionIn(state, cookieName, "read a token from");
  if (typeof session.access_token !== "string" || session.access_token === "") {
    throw new Error(`The ${cookieName} cookie holds no access token`);
  }
  return session.access_token;
}

/** The session's cookies as a request's `cookie` header, as a browser sends them to the app's host. */
export function cookieHeader(state: SessionState): string {
  return state.cookies
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .join("; ");
}

/**
 * The auth server's limit the run keeps under: verifications in 5 minutes
 * from one address (supabase/config.toml, `token_verifications = 120`, a
 * bucket that fills again over those 5 minutes), 110 of them, so the few
 * signed in at once never pass it. Part 3b signs in 100 people in each of
 * two projects, besides the viewers.
 */
export const SIGN_INS = { count: 110, windowMs: 5 * 60_000 } as const;

/**
 * How long to wait before one more sign-in, given when the run's earlier
 * ones were verified: nothing while fewer than `count` fall in the window,
 * else until the one that would be the `count`th back from now leaves it.
 */
export function signInWaitMs(
  times: readonly number[],
  now: number,
  limit: { count: number; windowMs: number } = SIGN_INS,
): number {
  const inWindow = times
    .filter((at) => at > now - limit.windowMs && at <= now)
    .sort((a, b) => a - b);
  if (inWindow.length < limit.count) return 0;
  const leaving = inWindow[inWindow.length - limit.count] ?? now;
  return Math.max(0, leaving + limit.windowMs - now + 1);
}

/**
 * How long until `n` more sign-ins have all gone, each as soon as
 * `signInWaitMs` lets it, the time of their own verifications left out:
 * what a burst waits for its people before it begins (./bursts.ts,
 * `burstStart`). `signInAll` goes five at a time, each of the five asking
 * the same times, so it waits no longer than this.
 */
export function signInsWaitMs(
  times: readonly number[],
  now: number,
  n: number,
  limit: { count: number; windowMs: number } = SIGN_INS,
): number {
  const all = [...times];
  let at = now;
  for (let i = 0; i < n; i += 1) {
    at += signInWaitMs(all, at, limit);
    all.push(at);
  }
  return at - now;
}

/** `signInsWaitMs` from now, by the run's own sign-ins so far. */
export function signInsWaitNowMs(n: number): number {
  return signInsWaitMs(signInTimes(), Date.now(), n);
}

/** When the run's sign-ins were verified, from out/sign-ins.jsonl: times alone, never a token. */
function signInTimes(): number[] {
  const path = outPath(FILES.signIns);
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8")
    .split("\n")
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0);
}

const wait = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

export async function signIn(options: {
  email: string;
  /** The business the app opens for them, as the door's cookie says. */
  business: string;
  supabaseUrl: string;
  appUrl: string;
  buildSupabaseUrl: string;
  publishableKey: string;
  secretKey: string;
}): Promise<SessionState> {
  const refusal = sessionRefusal(options);
  if (refusal) throw new Error(`Refused: ${refusal}.`);

  const admin = createClient(options.supabaseUrl, options.secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  const link = await admin.auth.admin.generateLink({
    type: "recovery",
    email: options.email,
  });
  if (link.error) {
    throw new Error(
      `No sign-in token for ${options.email}: ${link.error.message}`,
    );
  }

  const set: SetCookie[] = [];
  const supabase = createServerClient(
    options.supabaseUrl,
    options.publishableKey,
    {
      // The name the app reads, from the URL the build reaches.
      cookieOptions: { name: sessionCookieName(options.buildSupabaseUrl) },
      cookies: {
        getAll: () =>
          cookiesOf(set, "").map(({ name, value }) => ({ name, value })),
        setAll: (cookies) => {
          for (const { name, value, options: o } of cookies) {
            set.push({
              name,
              value,
              options: { maxAge: o.maxAge, path: o.path },
            });
          }
        },
      },
    },
  );
  // Under the auth server's limit of verifications, across the run's
  // projects (each a process of its own), by when the earlier ones went.
  const waitMs = signInWaitMs(signInTimes(), Date.now());
  if (waitMs > 0) await wait(waitMs);
  appendFileSync(outPath(FILES.signIns), `${Date.now()}\n`);
  const verified = await supabase.auth.verifyOtp({
    token_hash: link.data.properties.hashed_token,
    type: "recovery",
  });
  if (verified.error || !verified.data.session) {
    throw new Error(
      `The sign-in of ${options.email} was not verified: ${verified.error?.message ?? "no session"}`,
    );
  }

  const host = new URL(options.appUrl).hostname;
  const cookies = cookiesOf(set, host);
  if (cookies.length === 0) {
    throw new Error(`The sign-in of ${options.email} set no cookie`);
  }
  cookies.push({
    name: BUSINESS_COOKIE,
    value: options.business,
    domain: host,
    path: "/",
    expires: Math.floor(Date.now() / 1000) + 24 * 60 * 60,
    httpOnly: true,
    secure: false,
    sameSite: "Lax",
  });
  return { cookies, origins: [] };
}
