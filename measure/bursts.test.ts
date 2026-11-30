import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SYNC_BUSY_MS, SYNC_IDLE_MS } from "@domain/chat-sync";
import { describe, expect, it } from "vitest";
import { WRITE_BANDS } from "./budgets";
import {
  AFTER_CUT_MS,
  AFTER_MS,
  ALONE_MS,
  ALONE_WORST_MS,
  type Answer,
  activityOf,
  answerKind,
  answerOf,
  BURST_ANSWER_MS,
  BURST_PEOPLE,
  BURSTS,
  BURSTS_PROJECT_MS,
  burstApartMs,
  burstCheck,
  burstEstimateMs,
  burstFindings,
  burstPasses,
  burstPeople,
  burstSpanMs,
  burstStart,
  burstsEstimateMs,
  burstWorstMs,
  conversationPollUrl,
  DRAIN_MS,
  failureOf,
  fewAnswered,
  findingsOfBurst,
  firstPollAt,
  nextPollAt,
  OPENINGS_AT_ONCE,
  OPENINGS_MS,
  openingsOf,
  overAlone,
  pageHeld,
  plainWorker,
  SETTLE_MS,
  sentTimes,
  signInsFor,
  signInsMs,
  spread,
  summaryOf,
} from "./bursts";
import { p90 } from "./collect";
import { loadsSignInWaitLine } from "./reporter";
import { type Person, shape } from "./scale/shape";
import { SIGN_INS, signInsWaitMs } from "./session";
import { WORDS } from "./words";
import { WRITE_OVERRUN_MS } from "./writes";

/**
 * The chat's polls as burst.measure.ts sends them (`firstPollAt`, then
 * `nextPollAt` from when each answer came), against a server whose answer
 * to a person's `n`th ask takes `ms` and is one or isn't (`ok`), each
 * stopped at `BURST_ANSWER_MS` as `ask` stops it.
 */
function pollsAgainst(
  people: number,
  server: (person: number, n: number) => { ms: number; ok: boolean },
) {
  const chat = BURSTS[1];
  const asks: { person: number; at: number; end: number; ok: boolean }[] = [];
  for (let person = 0; person < people; person += 1) {
    let failures = 0;
    let n = 0;
    let at: number | null = firstPollAt(person, people, chat.send.every);
    while (at !== null) {
      const got = server(person, n);
      const ok = got.ok && got.ms <= BURST_ANSWER_MS;
      const end = at + Math.min(got.ms, BURST_ANSWER_MS);
      asks.push({ person, at, end, ok });
      failures = ok ? 0 : failures + 1;
      n += 1;
      at = nextPollAt(end, failures, chat.send.for);
    }
  }
  return asks;
}

/** The most of `asks` waiting for their answer at any one moment. */
const mostInFlight = (asks: readonly { at: number; end: number }[]) =>
  Math.max(
    0,
    ...asks.map(
      (one) => asks.filter((a) => a.at <= one.at && one.at < a.end).length,
    ),
  );

const read = (path: string) =>
  readFileSync(join(__dirname, "..", path), "utf8").replace(/\r\n/g, "\n");

const answer = (over: Partial<Answer> = {}): Answer => ({
  person: 0,
  at: 0,
  lateMs: 0,
  ms: 100,
  headMs: 20,
  status: 200,
  bytes: 10,
  location: null,
  error: null,
  timedOut: false,
  held: null,
  ...over,
});

/**
 * A screen's HTML as Next streams it with Cache Components: the frame's
 * shell with its skeleton (an h1 in no header) and the layout's own noindex,
 * then what came after the 200 (`after`), each boundary as React writes it.
 */
const html = (after: string) =>
  [
    '<!DOCTYPE html><html lang="he" dir="rtl"><head><meta name="robots" content="noindex, nofollow"/></head><body>',
    '<div class="min-h-dvh bg-bg"><div role="status"><h1 class="sr-only">Loading</h1></div></div>',
    '<!--$?--><template id="B:0"></template><!--/$-->',
    after,
    "</body></html>",
  ].join("");

/** The page's own PageHeader, completed into its boundary. */
const TITLE =
  '<div hidden id="S:0"><main class="mx-auto"><div class="min-w-0 flex-1"><header class="flex flex-col gap-4"><div class="flex min-w-0 flex-col"><p class="text-base">Monday</p><h1 class="text-balance font-bold text-2xl">Good morning</h1></div></header></div></main></div><script>$RC("B:0","S:0")</script>';

/** React's client-render function, written once before its first call. */
const RX =
  '$RX=function(b,c,d,e,f){var a=document.getElementById(b);a&&(b=a.previousSibling,b.data="$!",a=a.dataset,null!=c&&(a.dgst=c),d&&(a.msg=d),e&&(a.stck=e),f&&(a.cstck=f),b._reactRetry&&b._reactRetry())};';

describe("the loads at once (the plan's 2.3)", () => {
  it("are the plan's three: 50 on the week in 10 s, 50 in the chat asking 4 s after each answer for 2 minutes, 100 on Today in 30 s", () => {
    expect(
      BURSTS.map((burst) => [
        burst.key,
        burst.path,
        burst.screen,
        burst.people,
        burst.send,
      ]),
    ).toEqual([
      ["burstSchedule", "/schedule", true, 50, { within: 10_000 }],
      ["burstChat", "/chat-sync", false, 50, { every: 4_000, for: 120_000 }],
      ["burstToday", "/home", true, 100, { within: 30_000 }],
    ]);
    // The chat's 4 s is a moving conversation's, as its screen asks, and
    // its test (each finding's `where`) says so: after each answer.
    expect(BURSTS[1].send.every).toBe(SYNC_BUSY_MS);
    const spec = read("measure/burst.measure.ts");
    expect(spec).toContain(
      'test("50 people in the chat ask 4 s after each answer for 2 minutes",',
    );
    expect(spec).not.toMatch(/every 4 s/);
    expect(BURST_PEOPLE).toBe(100);
    expect(burstsEstimateMs()).toBe(
      BURSTS_PROJECT_MS + BURSTS.reduce((sum, burst) => sum + burst.ms, 0),
    );
    expect(burstEstimateMs("burstChat")).toBeGreaterThan(120_000);
  });

  it("spread the week's and Today's sends over their window, the first at once", () => {
    const week = spread(50, 10_000);
    expect(week).toHaveLength(50);
    expect(week[0]).toEqual({ person: 0, at: 0 });
    expect(week.at(-1)?.at).toBeLessThan(10_000);
    expect(new Set(week.map((send) => send.person)).size).toBe(50);
    expect(burstSpanMs(BURSTS[0])).toBe(week.at(-1)?.at);
    expect(burstSpanMs(BURSTS[2])).toBe(spread(100, 30_000).at(-1)?.at);
  });

  it("poll the chat as its screen does: about 12.5 a second while the answers are quick, never two of a person's at once, longer after an answer that wasn't one", () => {
    const chat = BURSTS[1];
    // The first asks spread over the first 4 s.
    expect(
      Array.from({ length: 50 }, (_, p) => firstPollAt(p, 50, 4_000)),
    ).toEqual(Array.from({ length: 50 }, (_, p) => p * 80));
    // Quick answers: each asks 4 s after the last answer, about 30 times
    // in the 2 minutes, so any 4 s holds about 50 asks.
    const quick = pollsAgainst(50, () => ({ ms: 24, ok: true }));
    expect(quick.length).toBeGreaterThan(0.95 * 50 * 30);
    expect(quick.length).toBeLessThanOrEqual(50 * 30);
    expect(
      quick.filter((a) => a.at >= 40_000 && a.at < 44_000).length,
    ).toBeGreaterThanOrEqual(49);
    // Slow answers: never a person's next ask before their answer and 4 s.
    const slow = pollsAgainst(50, () => ({ ms: 10_000, ok: true }));
    for (let person = 0; person < 50; person += 1) {
      const mine = slow.filter((a) => a.person === person);
      expect(mine, `${person}`).toHaveLength(9);
      for (let i = 1; i < mine.length; i += 1) {
        expect(mine[i]?.at).toBe((mine[i - 1]?.end ?? 0) + SYNC_BUSY_MS);
      }
    }
    expect(mostInFlight(slow)).toBeLessThanOrEqual(50);
    // Answers that weren't one: the screen's wait doubles, up to a minute.
    const failing = pollsAgainst(1, () => ({ ms: 50, ok: false }));
    expect(failing.map((a) => a.at)).toEqual([
      0, 8_050, 24_100, 56_150, 116_200,
    ]);
    expect(nextPollAt(0, 9, 10 * 60_000)).toBe(SYNC_IDLE_MS);
    // An ask begins only before the end; after it, none.
    expect(nextPollAt(chat.send.for - SYNC_BUSY_MS - 1, 0, chat.send.for)).toBe(
      chat.send.for - 1,
    );
    expect(
      nextPollAt(chat.send.for - SYNC_BUSY_MS, 0, chat.send.for),
    ).toBeNull();
  });

  it("end inside their test's timeout whatever the server does: run 46335766666's chat at 300, whose answers backed up for minutes, could not happen again", () => {
    // A server that never answers in time, as the chat's did at 300: each
    // ask stopped at 30 s, each person waiting longer after it, never more
    // asks in flight than people.
    const stuck = pollsAgainst(50, () => ({ ms: 300_000, ok: true }));
    expect(mostInFlight(stuck)).toBeLessThanOrEqual(50);
    expect(Math.max(...stuck.map((a) => a.at))).toBeLessThan(
      BURSTS[1].send.for,
    );
    const lastEnd = Math.max(...stuck.map((a) => a.end));
    expect(lastEnd).toBeLessThanOrEqual(
      burstSpanMs(BURSTS[1]) + BURST_ANSWER_MS,
    );
    // Every burst's worst: what comes before its sends, its sends, the
    // last answer stopped, the wait for what stopped requests left running,
    // what comes after. Inside its estimate and the job's 3 minutes of
    // overrun, so one started inside its share ends no further past it
    // than any other test of the job.
    // The person alone: the ask not counted and the first sample each to
    // their deadline, or a later sample begun just before ALONE_MS.
    expect(ALONE_MS).toBeLessThan(BURST_ANSWER_MS);
    expect(ALONE_WORST_MS).toBe(2 * BURST_ANSWER_MS);
    for (const burst of BURSTS) {
      const worst = burstWorstMs(burst.key);
      expect(worst, burst.key).toBe(
        DRAIN_MS +
          (burst.screen ? 0 : OPENINGS_MS) +
          ALONE_WORST_MS +
          SETTLE_MS +
          burstSpanMs(burst) +
          BURST_ANSWER_MS +
          AFTER_CUT_MS +
          AFTER_MS,
      );
      expect(worst, burst.key).toBeLessThanOrEqual(
        burstEstimateMs(burst.key) + WRITE_OVERRUN_MS,
      );
    }
    expect(
      lastEnd +
        DRAIN_MS +
        OPENINGS_MS +
        ALONE_WORST_MS +
        SETTLE_MS +
        AFTER_CUT_MS +
        AFTER_MS,
    ).toBeLessThanOrEqual(burstEstimateMs("burstChat") + WRITE_OVERRUN_MS);
    // And the spec does what these say: each request stopped, its body
    // too; the chat's next ask from when the answer came, never at fixed
    // times; the drain, the openings and the person alone each bounded;
    // the test's timeout from burstStart, never the estimate's alone.
    const spec = read("measure/burst.measure.ts");
    const flat = spec.replace(/\s+/g, " ");
    expect(flat).toContain("signal: AbortSignal.timeout(BURST_ANSWER_MS),");
    expect(flat).toContain("signal: AbortSignal.timeout(left),");
    expect(flat).toContain(
      'if (!(await quiet(500, DRAIN_MS))) notes.push(noteOf("notQuiet"));',
    );
    // The drain before the chat's openings, which the burst before it
    // would slow.
    expect(spec.indexOf("await quiet(500, DRAIN_MS)")).toBeGreaterThan(0);
    expect(spec.indexOf("await quiet(500, DRAIN_MS)")).toBeLessThan(
      spec.indexOf("await pathsOf("),
    );
    expect(flat).toContain("const aloneUntil = performance.now() + ALONE_MS;");
    expect(flat).toContain(
      "i < ALONE_SAMPLES && (i === 0 || performance.now() < aloneUntil);",
    );
    // Quiet again just before the sends, after the person alone.
    expect(flat).toContain(
      "try { await quiet(); const before = await counterState();",
    );
    // Only someone with a path asks, never the bare /chat-sync in its
    // place: askAt takes the path, so a null one doesn't typecheck.
    expect(flat).toContain(
      'const mine: Answer[] = []; if (path === null) return mine; let failures = 0; let at: number | null = firstPollAt(person, people.length, every); while (at !== null) { const answer = await askAt(person, at, path); mine.push(answer); failures = answerKind(answer) === "ok" ? 0 : failures + 1; at = nextPollAt(performance.now() - began, failures, forMs); }',
    );
    expect(spec).not.toMatch(/\?\? spec\.path/);
    // After requests stopped or failed with no answer, a wait for what they
    // left running, bounded, and what still runs at the read said.
    expect(flat).toContain(
      'if ((summary.kinds.timedOut ?? 0) + (summary.kinds.failed ?? 0) > 0) { await quiet(500, AFTER_CUT_MS); } const calls = await callsSince(before.lastId, beganWall); const running = (await counterState()).inFlight; if (running > 0) notes.push(noteOf("stillRunning", { n: running }));',
    );
    expect(spec).not.toMatch(/\bpolls\(|\bsendsOf\(|WRITE_OVERRUN_MS/);
    expect(spec).toContain("test.setTimeout(start.timeoutMs);");
  });

  it("sign their people in at the first burst that needs them, the wait under the auth server's limit counted, or the burst left out for it", () => {
    // A run as planned signs all 100 at the week, and none after.
    expect(signInsFor("burstSchedule", 0, 100)).toBe(100);
    expect(signInsFor("burstChat", 100, 100)).toBe(0);
    expect(signInsFor("burstToday", 100, 100)).toBe(0);
    // A worker started again signs in who is left to take part; at 30, as
    // many as there are.
    expect(signInsFor("burstChat", 0, 100)).toBe(100);
    expect(signInsFor("burstToday", 0, 100)).toBe(100);
    expect(signInsFor("burstSchedule", 0, 29)).toBe(29);
    expect(signInsMs(100)).toBe(BURSTS_PROJECT_MS);
    expect(signInsMs(0)).toBe(0);
    // Such a worker 1 minute after the first 100 (and setup's and the
    // database's 9 a minute before): Today's 100 wait 4 minutes.
    const minute = 60_000;
    const now = 100 * minute;
    const times = [
      ...Array.from({ length: 9 }, () => now - 2 * minute),
      ...Array.from({ length: 100 }, () => now - minute),
    ];
    const waitMs = signInsWaitMs(times, now, 100);
    expect(waitMs).toBe(4 * minute + 1);
    const today = (deadline: number | null) =>
      burstStart("burstToday", { now, deadline, signIns: 100, waitMs });
    // Room for it all: the wait and the sign-ins are in its timeout.
    expect(today(null)).toEqual({
      skip: null,
      timeoutMs: waitMs + signInsMs(100) + burstWorstMs("burstToday"),
    });
    expect(today(now + 20 * minute)).toEqual(today(null));
    // Room only without the wait: left out for it, never timed out.
    expect(today(now + 5 * minute)).toEqual({ skip: "signIns" });
    expect(loadsSignInWaitLine("burstToday", waitMs)).toContain(
      "„היום” בבת אחת: לא נעשה, כי הכניסות של האנשים שלו היו מחכות 240.0 שניות",
    );
    expect(loadsSignInWaitLine("burstToday", waitMs, "en")).toContain(
      "would have waited 240.0 seconds",
    );
    // No room either way: left out for time.
    expect(today(now + minute)).toEqual({ skip: "time" });
    expect(
      burstStart("burstChat", {
        now,
        deadline: now + minute,
        signIns: 0,
        waitMs: 0,
      }),
    ).toEqual({ skip: "time" });
    // And the spec reads the wait before it signs anyone in.
    const spec = read("measure/burst.measure.ts");
    const flat = spec.replace(/\s+/g, " ");
    expect(flat).toContain(
      "const signIns = signInsFor(key, sessions.length, everyone.length); const waitMs = signInsWaitNowMs(signIns);",
    );
    expect(spec.indexOf("burstStart(key, {")).toBeLessThan(
      spec.indexOf("await signInAll(run, more)"),
    );
    expect(spec.indexOf("test.setTimeout(start.timeoutMs);")).toBeLessThan(
      spec.indexOf("await signInAll(run, more)"),
    );
    expect(flat).toContain(
      'start.skip === "signIns" ? loadsSignInWaitLine(key, waitMs) : loadsOutOfTimeLine(key),',
    );
    // Nothing signs in before the bursts' own start.
    const beforeAll = spec.slice(
      spec.indexOf("test.beforeAll("),
      spec.indexOf("async function begin("),
    );
    expect(beforeAll).not.toMatch(/signIn/);
  });

  it("never wait for sign-ins in a run as planned: the bursts' 100, with setup's and the database's before them, stay under the limit", () => {
    const s = shape({
      people: 300,
      depth: "history",
      months: 2,
      anchor: new Date("2026-11-17T09:20:00Z"),
    });
    // Setup signs the owner in twice; the database its viewers (the
    // fixture) and the neighbour's owner; the bursts no viewer.
    const count = (path: string, call: RegExp) =>
      (read(path).match(call) ?? []).length;
    // Every helper that signs in (./session.ts's signIn, ./test.ts's
    // signInAs, signInPerson and signInAll) by one pattern.
    const signIns = /\bsignIn(All|As|Person)?\(/g;
    expect(count("measure/setup.measure.ts", signIns)).toBe(2);
    expect(count("measure/setup.measure.ts", /\bsignInAs\(/g)).toBe(2);
    expect(count("measure/db.measure.ts", signIns)).toBe(1);
    expect(read("measure/db.measure.ts")).toContain("  run,\n  viewers,\n}");
    expect(read("measure/burst.measure.ts")).not.toMatch(/\bviewers\b/);
    const viewers = Object.values(s.viewers).filter(Boolean).length;
    expect(viewers).toBe(6);
    const before = 2 + viewers + 1;
    const bursts = burstPeople(s).length;
    expect(bursts).toBe(BURST_PEOPLE);
    expect(before + bursts).toBeLessThanOrEqual(SIGN_INS.count);
    const now = 1_000 * 60_000;
    expect(
      signInsWaitMs(
        Array.from({ length: before }, () => now - 60_000),
        now,
        bursts,
      ),
    ).toBe(0);
  });

  it("read each answer: the page or a sync with nothing new, sent to sign in, sent elsewhere, refused, failed", () => {
    expect(answerKind(answer())).toBe("ok");
    expect(answerKind(answer({ status: 204 }))).toBe("ok");
    expect(answerKind(answer({ status: 307, location: "/enter" }))).toBe(
      "signedOut",
    );
    expect(
      answerKind(answer({ status: 307, location: "/sign-in?next=/home" })),
    ).toBe("signedOut");
    expect(answerKind(answer({ status: 307, location: "/me" }))).toBe(
      "redirect",
    );
    expect(answerKind(answer({ status: 403 }))).toBe("client");
    expect(answerKind(answer({ status: 503 }))).toBe("server");
    expect(answerKind(answer({ status: null, error: "socket hang up" }))).toBe(
      "failed",
    );
    // A screen's 200 is the screen only when its HTML held it.
    expect(answerKind(answer({ held: "screen" }))).toBe("ok");
    expect(answerKind(answer({ held: "redirect", location: "/sign-in" }))).toBe(
      "signedOut",
    );
    expect(answerKind(answer({ held: "redirect", location: "/admin" }))).toBe(
      "redirect",
    );
    expect(answerKind(answer({ held: "notFound" }))).toBe("notFound");
    expect(answerKind(answer({ held: "error" }))).toBe("pageError");
    expect(answerKind(answer({ held: "empty" }))).toBe("noScreen");
  });

  it("read a screen's 200 by what its HTML held: with Cache Components the status is sent before anything renders", () => {
    // The screen: its PageHeader's title; React's function alone is no call.
    expect(pageHeld(html(`<script>${RX}</script>${TITLE}`))).toEqual({
      held: "screen",
      location: null,
    });
    // The skeleton's h1 (in no header) and the layout's noindex are not it.
    expect(pageHeld(html(""))).toEqual({ held: "empty", location: null });
    // redirect(signInPath) after the 200: Next's refresh and the boundary's digest.
    expect(
      pageHeld(
        html(
          `<meta id="__next-page-redirect" http-equiv="refresh" content="1;url=/sign-in?next=%2Fhome&amp;x=1"/><script>${RX};$RX("B:0","NEXT_REDIRECT;replace;/sign-in;307;")</script>`,
        ),
      ),
    ).toEqual({ held: "redirect", location: "/sign-in" });
    expect(
      pageHeld(
        html('<script>$RX("B:0","NEXT_REDIRECT;replace;/admin;307;")</script>'),
      ),
    ).toEqual({ held: "redirect", location: "/admin" });
    // notFound(): its digest, as a template or an instruction.
    expect(
      pageHeld(
        html(
          '<meta name="robots" content="noindex"/><!--$!--><template data-dgst="NEXT_HTTP_ERROR_FALLBACK;404"></template><!--/$-->',
        ),
      ).held,
    ).toBe("notFound");
    expect(
      pageHeld(
        html('<script>$RX("B:0","NEXT_HTTP_ERROR_FALLBACK;404")</script>'),
      ).held,
    ).toBe("notFound");
    // A thrown error: a hashed digest, or none, even beside the title.
    expect(
      pageHeld(html(`${TITLE}<script>${RX};$RX("B:1","3012345678")</script>`))
        .held,
    ).toBe("error");
    expect(pageHeld(html('<script>$RX("B:1")</script>')).held).toBe("error");
    expect(
      pageHeld(
        html(
          '<template data-dgst="1234" data-msg="Switched to client rendering"></template>',
        ),
      ).held,
    ).toBe("error");
    // A boundary left to the browser by design is none of them.
    expect(
      pageHeld(
        html(
          `<template data-dgst="BAILOUT_TO_CLIENT_SIDE_RENDERING"></template>${TITLE}`,
        ),
      ).held,
    ).toBe("screen");
    // And what a 200 that wasn't the screen sums to: not answered, no sample.
    const summary = summaryOf([
      answer({ held: "screen", ms: 400 }),
      answer({ held: "redirect", location: "/sign-in", ms: 12 }),
      answer({ held: "error", ms: 9 }),
      answer({ held: "notFound", ms: 11 }),
      answer({ held: "empty", ms: 10 }),
    ]);
    expect(summary.samples).toEqual([400]);
    expect(summary.errors).toBe(4);
    expect(
      burstFindings("/home", [
        answer({ held: "error" }),
        answer({ held: "redirect", location: "/sign-in" }),
        answer({ held: "notFound" }),
      ]),
    ).toEqual([
      "1 answers from /home whose screen failed after its 200",
      "1 sent to sign in again from /home",
    ]);
  });

  it("make each answer from what came back, as the spec's ask does: a screen's 200 by its HTML, a 3xx by its header, the chat's sync by its status", () => {
    const of = (
      got: Partial<Parameters<typeof answerOf>[0]>,
    ): ReturnType<typeof answerOf> =>
      answerOf({
        status: 200,
        location: null,
        body: "",
        screen: true,
        ...got,
      });
    // A sign-in redirect streamed after the 200: sent to sign in, a finding.
    const streamed = of({
      body: html(
        '<meta id="__next-page-redirect" http-equiv="refresh" content="1;url=/sign-in?next=%2Fhome"/>',
      ),
    });
    expect(streamed).toEqual({
      status: 200,
      location: "/sign-in",
      held: "redirect",
    });
    expect(answerKind(answer(streamed))).toBe("signedOut");
    expect(burstFindings("/home", [answer(streamed)])).toEqual([
      "1 sent to sign in again from /home",
    ]);
    // The skeleton alone: no screen. The screen with its title: answered.
    expect(answerKind(answer(of({ body: html("") })))).toBe("noScreen");
    expect(answerKind(answer(of({ body: html(TITLE) })))).toBe("ok");
    // A 3xx by its header, as a path, its body never read.
    const header = of({
      status: 307,
      location: "http://127.0.0.1:3100/enter?next=%2Fhome",
      body: html(TITLE),
    });
    expect(header).toEqual({ status: 307, location: "/enter", held: null });
    expect(answerKind(answer(header))).toBe("signedOut");
    // The chat's sync is no screen: 204 with nothing new, or 200, answered.
    for (const status of [204, 200]) {
      const sync = of({ status, body: '{"inbox":{}}', screen: false });
      expect(sync).toEqual({ status, location: null, held: null });
      expect(answerKind(answer(sync))).toBe("ok");
    }
  });

  it("keep every finding of a burst: the person alone's, the counter's, the burst's, and its check when it failed", () => {
    const failed = { check: "burstTodayAnswered", ok: false, detail: "x" };
    expect(
      findingsOfBurst("/home", [answer({ status: 500 })], {
        answers: [
          answer({ held: "redirect", location: "/enter" }),
          answer({
            status: null,
            error: "The operation was aborted due to timeout",
            timedOut: true,
          }),
          answer({ status: null, error: "fetch failed: other side closed" }),
        ],
        counter: ["1 Supabase answers of 500 or more"],
        check: failed,
      }),
    ).toEqual([
      "1 answers of 500 or more from /home",
      "1 Supabase answers of 500 or more",
      "1 sent to sign in again from /home",
      "1 requests to /home got no answer within 30 s",
      "1 requests to /home failed with no answer: fetch failed: other side closed",
      "burstTodayAnswered: x",
    ]);
    // A burst stopped before its answers: the person alone's all the same.
    expect(findingsOfBurst("/home", [answer({ held: "error" })], null)).toEqual(
      ["1 answers from /home whose screen failed after its 200"],
    );
    expect(
      findingsOfBurst("/home", [answer()], {
        answers: [answer()],
        counter: [],
        check: { ...failed, ok: true },
      }),
    ).toEqual([]);
  });

  it("poll the team group's sync as its screen asks once it holds the newest page", () => {
    const team = "0b1f4c2e-7a51-4d8e-9a3b-2f6c1d9e8a70";
    const older = "11111111-1111-4111-8111-111111111111";
    const newest = "22222222-2222-4222-8222-222222222222";
    const cursor = `2026-11-30T08:00:05.123456+00:00~${newest}`;
    const body = JSON.stringify({
      inbox: { version: "v7", rows: [] },
      open: {
        conversation: team,
        messages: [
          {
            id: "33333333-3333-4333-8333-333333333333",
            createdAt: "2026-11-30T07:50:00+00:00",
          },
          { id: older, createdAt: "2026-11-30T08:00:00.000001+00:00" },
          { id: newest, createdAt: "2026-11-30T08:00:05.123456+00:00" },
        ],
        gap: false,
        people: [],
        seenUpTo: null,
        cursor,
      },
    });
    const url = conversationPollUrl(body, team);
    expect(url?.startsWith("/chat-sync?")).toBe(true);
    const asked = new URLSearchParams(url?.split("?")[1]);
    // The version, the group, its newest message, and the two in the look before it.
    expect(Object.fromEntries(asked)).toEqual({
      v: "v7",
      c: team,
      after: cursor,
      n: "2",
    });
    expect(
      conversationPollUrl(
        JSON.stringify({ open: JSON.parse(body).open }),
        team,
      ),
    ).toBeNull();
    expect(
      conversationPollUrl(
        JSON.stringify({ inbox: { version: "v7", rows: [] } }),
        team,
      ),
    ).toBeNull();
    expect(conversationPollUrl("not json", team)).toBeNull();
  });

  it("sum a burst: the server times of those answered alone, the rest counted by kind, the latest send", () => {
    const summary = summaryOf([
      answer({ ms: 100.4 }),
      answer({ ms: 300, lateMs: 1_200.2 }),
      answer({ status: 500, ms: 9_000 }),
      answer({ status: 307, location: "/enter" }),
    ]);
    expect(summary).toEqual({
      samples: [100, 300],
      errors: 2,
      kinds: { ok: 2, server: 1, signedOut: 1 },
      lateMs: 1_200,
    });
    // What fails the run: a 5xx, a sign-out, a request with no answer.
    expect(
      burstFindings("/home", [
        answer({ status: 500 }),
        answer({ status: 307, location: "/enter" }),
        answer({ status: null, error: "x", timedOut: true }),
        answer({ status: 404 }),
      ]),
    ).toEqual([
      "1 answers of 500 or more from /home",
      "1 sent to sign in again from /home",
      "1 requests to /home got no answer within 30 s",
    ]);
    expect(burstFindings("/home", [answer()])).toEqual([]);
    expect(burstPasses.answered({ sent: 3, errors: 0 })).toBe(true);
    expect(burstPasses.answered({ sent: 3, errors: 1 })).toBe(false);
    expect(burstPasses.answered({ sent: 0, errors: 0 })).toBe(false);
  });

  it("tell a request stopped at 30 s from one that failed: a server that died under the load reads as failed, never as slow", () => {
    // AbortSignal.timeout's stop, before the head or in the body, as Node's
    // fetch throws it.
    const stopped = failureOf(
      new DOMException(
        "The operation was aborted due to timeout",
        "TimeoutError",
      ),
    );
    expect(stopped).toEqual({
      error: "The operation was aborted due to timeout",
      timedOut: true,
    });
    // undici's "fetch failed" says why only in its cause.
    const refused = failureOf(
      new TypeError("fetch failed", {
        cause: new Error("connect ECONNREFUSED 127.0.0.1:3100\n    at x"),
      }),
    );
    expect(refused).toEqual({
      error: "fetch failed: connect ECONNREFUSED 127.0.0.1:3100",
      timedOut: false,
    });
    const hangUp = failureOf(new Error("socket hang up"));
    expect(hangUp).toEqual({ error: "socket hang up", timedOut: false });
    const gave = (got: ReturnType<typeof failureOf>) =>
      answer({ status: null, headMs: null, ...got });
    expect(answerKind(gave(stopped))).toBe("timedOut");
    expect(answerKind(gave(refused))).toBe("failed");
    expect(
      burstFindings("/home", [
        gave(stopped),
        gave(stopped),
        gave(refused),
        gave(refused),
        gave(hangUp),
      ]),
    ).toEqual([
      "2 requests to /home got no answer within 30 s",
      "3 requests to /home failed with no answer: fetch failed: connect ECONNREFUSED 127.0.0.1:3100; socket hang up",
    ]);
    // Both are no answer, by kind: the check fails on each, and the chat's
    // people wait longer after each (`answerKind(answer) === "ok"`).
    expect(summaryOf([gave(stopped), gave(refused), answer()])).toEqual({
      samples: [100],
      errors: 2,
      kinds: { timedOut: 1, failed: 1, ok: 1 },
      lateMs: 0,
    });
  });

  it("read a burst's p90 over every request it sent: the slowest, stopped at 30 s, never make it faster", () => {
    // 100 sent, 15 stopped: the 85 answered alone would say 1.76 s.
    const answered = Array.from({ length: 85 }, (_, i) => 1_000 + i * 10);
    expect(fewAnswered(answered, 100)).toBe(true);
    expect(sentTimes(answered, 100)).toHaveLength(100);
    expect(p90(sentTimes(answered, 100))).toBe(BURST_ANSWER_MS);
    expect(overAlone(sentTimes(answered, 100), 1_000)).toBe(30);
    // 5 of 100 stopped: 9 in 10 still answered, the p90 over all sent above
    // the 95's own.
    const most = Array.from({ length: 95 }, (_, i) => 1_000 + i * 100);
    expect(fewAnswered(most, 100)).toBe(false);
    expect(p90(most)).toBe(9_500);
    expect(p90(sentTimes(most, 100))).toBe(9_900);
    // All answered: as they were.
    expect(sentTimes(most, 95)).toEqual(most);
    expect(fewAnswered(most, 95)).toBe(false);
    expect(fewAnswered([], 0)).toBe(false);
    expect(fewAnswered([], 3)).toBe(true);
    // The times apart: none of the person alone's answered, no time alone;
    // no answer with a head, no head; never a 0 read as a time.
    expect(burstApartMs([400, 500, 600], [20, 30])).toEqual({
      alone: 500,
      head: 30,
    });
    expect(burstApartMs([], [])).toEqual({});
  });

  it("open the team group for the chat within 30 s: a server late to open it fails the burst's check, never makes a smaller burst that passes", async () => {
    const team = "0b1f4c2e-7a51-4d8e-9a3b-2f6c1d9e8a70";
    const newest = "22222222-2222-4222-8222-222222222222";
    const body = JSON.stringify({
      inbox: { version: "v7", rows: [] },
      open: {
        messages: [
          { id: newest, createdAt: "2026-11-30T08:00:05.123456+00:00" },
        ],
        cursor: `2026-11-30T08:00:05.123456+00:00~${newest}`,
      },
    });
    // A server each batch of whose openings takes `took` on the clock the
    // openings read, or is stopped at what was left of their time.
    const against = async (
      took: number,
      answers: (person: number) => { status: number; body: string } = () => ({
        status: 200,
        body,
      }),
    ) => {
      let clock = 0;
      const sent: { person: number; leftMs: number }[] = [];
      const openings = await openingsOf(
        50,
        team,
        async (person, leftMs) => {
          sent.push({ person, leftMs });
          if (person % OPENINGS_AT_ONCE === 0) clock += Math.min(took, leftMs);
          return took > leftMs ? null : answers(person);
        },
        () => clock,
      );
      return { openings, sent };
    };
    // 4 s a batch: seven in time, the eighth stopped at 2 s, none sent
    // after it, none with a wait of 0 or below (AbortSignal.timeout throws
    // on one below 0).
    const late = await against(4_000);
    expect(late.openings).toHaveLength(50);
    expect(late.openings.filter((one) => one.path !== null)).toHaveLength(35);
    expect(late.openings.filter((one) => one.why === "unopened")).toHaveLength(
      15,
    );
    expect(late.sent).toHaveLength(40);
    expect(late.sent.every((one) => one.leftMs > 0)).toBe(true);
    expect(late.sent.at(-1)).toEqual({ person: 39, leftMs: 2_000 });
    // That burst's 35 all answered as they should be: its check fails all
    // the same, a finding.
    const answers = Array.from({ length: 35 }, (_, person) =>
      answer({ person }),
    );
    const check = burstCheck("burstChat", {
      answers,
      alone: [answer()],
      people: 50,
      unopened: 15,
    });
    expect(check).toMatchObject({ check: "burstChatAnswered", ok: false });
    expect(check.detail).toContain(
      "15 of 50 could not open the team group within 30 s",
    );
    expect(
      findingsOfBurst("/chat-sync", [answer()], {
        answers,
        counter: [],
        check,
      }),
    ).toEqual([`burstChatAnswered: ${check.detail}`]);
    // Quick openings: all 50, ten batches, and the same answers pass.
    const quick = await against(100);
    expect(quick.sent).toHaveLength(50);
    expect(
      quick.openings.every((one) => one.path?.startsWith("/chat-sync?")),
    ).toBe(true);
    expect(
      burstCheck("burstChat", {
        answers,
        alone: [answer()],
        people: 50,
        unopened: 0,
      }),
    ).toMatchObject({ ok: true });
    // A 200 with no version or cursor is the note's; any other answer, or
    // one whose body was cut short, could not open it.
    const mixed = await against(100, (person) => {
      if (person === 3) throw new Error("terminated");
      if (person === 0) {
        return {
          status: 200,
          body: JSON.stringify({ inbox: { version: "v7" } }),
        };
      }
      return { status: person === 1 ? 500 : person === 2 ? 307 : 200, body };
    });
    expect(mixed.openings.slice(0, 5).map((one) => one.why)).toEqual([
      "noVersion",
      "unopened",
      "unopened",
      "unopened",
      null,
    ]);
    // The person alone's answers count in the check too.
    expect(
      burstCheck("burstToday", {
        answers: [answer()],
        alone: [answer({ held: "empty" })],
        people: 1,
        unopened: 0,
      }),
    ).toMatchObject({ ok: false });
  });

  it("read the database's seconds: the peaks, the median running, what its role could not see", () => {
    expect(
      activityOf([
        { connections: 5, active: 1, waiting: 0, locks: 0, hidden: 0 },
        { connections: 12, active: 9, waiting: 3, locks: 1, hidden: 2 },
        { connections: 10, active: 4, waiting: 1, locks: 0, hidden: 0 },
      ]),
    ).toEqual({
      peakConnections: 12,
      peakActive: 9,
      peakWaiting: 3,
      peakLocks: 1,
      medianActive: 4,
      peakHidden: 2,
    });
    expect(activityOf([]).peakConnections).toBe(0);
  });

  it("judge a burst's p90 against one person alone: fine to 2×, broken past 5×, the chat's polls also against their own band", () => {
    expect(
      overAlone([100, 200, 300, 400, 500, 600, 700, 800, 900, 1_000], 250),
    ).toBe(3.6);
    expect(overAlone([], 250)).toBeNull();
    expect(overAlone([100], 0)).toBeNull();
    for (const key of ["burstSchedule", "burstChat", "burstToday"]) {
      expect(WRITE_BANDS[key]?.[0], key).toMatchObject({
        metric: "p90OverAlone",
        band: { fine: 2, broken: 5 },
      });
    }
    expect(WRITE_BANDS.burstChat?.[1]).toMatchObject({
      metric: "p90",
      band: { fine: 100, broken: 400 },
    });
  });

  it("sign in the punchers first, then the rest of the staff but the owner", () => {
    const s = shape({
      people: 30,
      depth: "history",
      months: 2,
      chat: "ci",
      anchor: new Date("2026-11-17T09:20:00Z"),
    });
    const people = burstPeople(s);
    const staff = s.scale.people.filter((p) => p.kind === "staff");
    expect(people).toHaveLength(staff.length - 1);
    expect(
      new Set(people.map((p) => p.id).slice(0, s.scale.punchers.length)),
    ).toEqual(
      new Set(
        s.scale.people
          .filter((p) => s.scale.punchers.includes(p.id) && p.kind === "staff")
          .map((p) => p.id),
      ),
    );
    expect(people.some((p) => p.role === "owner")).toBe(false);
    expect(burstPeople(s, 5)).toHaveLength(5);
    // The rest: the workers first, then the manager and the shift leads.
    const rest = people.slice(s.scale.punchers.length);
    const firstOther = rest.findIndex((p) => !plainWorker(p));
    expect(firstOther).toBeGreaterThan(0);
    expect(rest.slice(firstOther).every((p) => !plainWorker(p))).toBe(true);
    expect(plainWorker(people[0] as Person)).toBe(true);
    // Today's burst at 30 is more than the punchers, some with a shift
    // today: its title, on the page at every size, says those with none
    // come first, never that none of them has one.
    const today = BURSTS.find((b) => b.key === "burstToday")?.people ?? 0;
    expect(
      people.slice(0, today).some((p) => !s.scale.punchers.includes(p.id)),
    ).toBe(true);
    expect(WORDS.he.writes.burstToday).toContain(
      "אנשים, קודם מי שאין להם משמרת היום, פותחים",
    );
    expect(WORDS.en.writes.burstToday).toContain(
      "people, first those with no shift today, open",
    );
  });

  it("at 300: the person alone is a worker, and the week's and the chat's 50 are all workers, the managers and leads among the punchers last", () => {
    // Anchors at which a manager or a shift lead was the lowest-numbered puncher.
    for (const anchor of [
      "2026-11-17T09:20:00Z",
      "2026-12-03T07:10:00Z",
      "2026-12-09T14:40:00Z",
    ]) {
      const s = shape({
        people: 300,
        depth: "history",
        months: 2,
        anchor: new Date(anchor),
      });
      const people = burstPeople(s);
      expect(people, anchor).toHaveLength(100);
      expect(new Set(people.map((p) => p.id)), anchor).toEqual(
        new Set(s.scale.punchers),
      );
      expect(
        s.scale.people.some(
          (p) => s.scale.punchers.includes(p.id) && !plainWorker(p),
        ),
        anchor,
      ).toBe(true);
      // burst.measure.ts reads each burst against its first person alone.
      expect(plainWorker(people[0] as Person), anchor).toBe(true);
      for (const burst of BURSTS.filter((b) => b.people === 50)) {
        expect(
          people.slice(0, burst.people).every(plainWorker),
          `${anchor} ${burst.key}`,
        ).toBe(true);
      }
      const firstOther = people.findIndex((p) => !plainWorker(p));
      expect(people.slice(firstOther).every((p) => !plainWorker(p))).toBe(true);
    }
    expect(read("measure/burst.measure.ts")).toContain(
      "const first = paths.findIndex((one) => one !== null);",
    );
    // So the page says who they are: no shift of their own today.
    expect(WORDS.he.summary.burstsIntro).toContain("מי שאין להם משמרת היום");
    expect(WORDS.en.summary.burstsIntro).toContain("those with no shift today");
  });

  it("send plain HTTP to this machine only, with the person's cookies, and never print them", () => {
    const spec = read("measure/burst.measure.ts");
    expect(spec).toContain(
      [
        "if (!pageMayReach(url)) throw new Error(`$",
        "{path} is off this machine`);",
      ].join(""),
    );
    expect(spec).toContain('redirect: "manual",');
    expect(spec).not.toMatch(/console\.(log|error|warn)\([^)]*cookie/i);
    expect(spec).not.toMatch(/\bnewPage\(|\bnewContext\(/);
    // Every finding kept, as a load's are: the person alone's, the
    // counter's, the burst's and its check's, whatever stopped it; no burst
    // fails its own test (a new worker would sign the 100 in again).
    const flat = spec.replace(/\s+/g, " ");
    expect(flat).toContain(
      "} finally { keepFindings( findingsTo(testInfo, run.run), findingsOfBurst(spec.path, alone, done), ); }",
    );
    expect(spec).toContain(
      "alone.push({ ...answer, person: first, at: 0, lateMs: 0 });",
    );
    // The answers kept as soon as they are in: a watcher or a counter that
    // throws after them loses none of their findings.
    const kept = spec.indexOf("done = { answers, counter: [], check: null };");
    expect(kept).toBeGreaterThan(spec.indexOf("answers = await Promise.all("));
    expect(kept).toBeLessThan(spec.indexOf("await watcher;"));
    expect(
      spec.indexOf("done.counter = counterFindings(calls);"),
    ).toBeGreaterThan(spec.indexOf("await callsSince("));
    expect(spec).toContain("done.check = check;");
    expect(flat).toContain(
      "const check = burstCheck(key, { answers, alone, people: people.length, unopened, });",
    );
    expect(flat).toContain(
      "apartMs: burstApartMs(aloneSummary.samples, heads),",
    );
    expect(flat).toContain("...failureOf(error),");
    expect(spec).not.toMatch(/\bexpect\(/);
    expect(spec).not.toContain("nobody to ask with`);");
    expect(spec).toContain("done = { answers: [], counter: [], check };");
    // A screen's answers read by their HTML, the chat's by their status, and
    // the chat polling the team group as its screen does: the person alone
    // twice (one not counted, then the samples), every send once.
    expect(flat.match(/ask\([^)]*, spec\.screen,? ?\)/g)).toHaveLength(3);
    expect(flat.match(/\bawait ask\(/g)).toHaveLength(3);
    // Each answer made by answerOf, tested above, from what came back.
    expect(flat).toContain(
      '...answerOf({ status: response.status, location: response.headers.get("location"), body: new TextDecoder().decode(body), screen, }),',
    );
    expect(spec).not.toMatch(/\bpageHeld\(/);
    // A body cut short is no path, never a thrown burst (openingsOf).
    expect(flat).toContain(
      "return { status: response.status, body: await response.text() };",
    );
    expect(flat).toContain(
      "chatSyncHref({ version: null, conversation: team, after: null, held: null, })",
    );
    expect(spec).toContain("run.targets.teamConversation,");
    // Each burst's check by its key, with its words.
    expect(spec).toContain(["check: `$", "{key}Answered`,"].join(""));
    for (const lang of ["he", "en"] as const) {
      for (const burst of BURSTS) {
        expect(WORDS[lang].writes, burst.key).toHaveProperty(burst.key);
        expect(WORDS[lang].writeTests, burst.key).toHaveProperty(burst.key);
        expect(WORDS[lang].checks, burst.key).toHaveProperty(
          `${burst.key}Answered`,
        );
      }
      for (const key of [
        "sent",
        "errors",
        "peopleAtOnce",
        "peakConnections",
        "peakActive",
        "peakWaiting",
        "peakLocks",
        "medianActive",
      ]) {
        expect(WORDS[lang].counts, key).toHaveProperty(key);
      }
      for (const key of ["alone", "head"]) {
        expect(WORDS[lang].apart, key).toHaveProperty(key);
      }
      for (const key of [
        "fewer",
        "noChatVersion",
        "late",
        "hidden",
        "notQuiet",
        "backedOff",
        "stillRunning",
      ]) {
        expect(WORDS[lang].notes, key).toHaveProperty(key);
      }
      // The page says how long a request may wait, as the spec stops it.
      expect(WORDS[lang].summary.burstsIntro).toContain(
        lang === "he"
          ? `תוך ${BURST_ANSWER_MS / 1_000} שניות`
          : `within ${BURST_ANSWER_MS / 1_000} s`,
      );
    }
    expect(flat).toContain(
      'notes.push(noteOf("backedOff", { sent: answers.length }));',
    );
  });
});
