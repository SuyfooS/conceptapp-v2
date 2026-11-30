import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SYNC_BUSY_MS } from "@domain/chat-sync";
import { describe, expect, it } from "vitest";
import { WRITE_BANDS } from "./budgets";
import {
  type Answer,
  activityOf,
  answerKind,
  answerOf,
  BURST_PEOPLE,
  BURSTS,
  BURSTS_PROJECT_MS,
  burstEstimateMs,
  burstFindings,
  burstPasses,
  burstPeople,
  burstsEstimateMs,
  conversationPollUrl,
  findingsOfBurst,
  overAlone,
  pageHeld,
  plainWorker,
  polls,
  sendsOf,
  spread,
  summaryOf,
} from "./bursts";
import { type Person, shape } from "./scale/shape";
import { WORDS } from "./words";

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
  it("are the plan's three: 50 on the week in 10 s, 50 in the chat every 4 s for 2 minutes, 100 on Today in 30 s", () => {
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
    // The chat's 4 s is a moving conversation's, as its screen asks.
    expect(BURSTS[1].send.every).toBe(SYNC_BUSY_MS);
    expect(BURST_PEOPLE).toBe(100);
    expect(burstsEstimateMs()).toBe(
      BURSTS_PROJECT_MS + BURSTS.reduce((sum, burst) => sum + burst.ms, 0),
    );
    expect(burstEstimateMs("burstChat")).toBeGreaterThan(120_000);
  });

  it("spread their sends: one after another over the window, or each person every 4 s, 12.5 a second", () => {
    const week = spread(50, 10_000);
    expect(week).toHaveLength(50);
    expect(week[0]).toEqual({ person: 0, at: 0 });
    expect(week.at(-1)?.at).toBeLessThan(10_000);
    expect(new Set(week.map((send) => send.person)).size).toBe(50);
    const chat = polls(50, 4_000, 120_000);
    expect(chat).toHaveLength(50 * 30);
    for (let person = 0; person < 50; person += 1) {
      expect(chat.filter((send) => send.person === person)).toHaveLength(30);
    }
    // Any 4 s holds 50 of them: 12.5 a second.
    expect(
      chat.filter((send) => send.at >= 40_000 && send.at < 44_000),
    ).toHaveLength(50);
    expect(
      chat.every((send, i) => i === 0 || (chat[i - 1]?.at ?? 0) <= send.at),
    ).toBe(true);
    const [scheduleBurst, chatBurst] = BURSTS;
    expect(sendsOf(scheduleBurst, 50)).toEqual(week);
    expect(sendsOf(chatBurst, 50)).toEqual(chat);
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
          answer({ status: null, error: "socket hang up" }),
        ],
        counter: ["1 Supabase answers of 500 or more"],
        check: failed,
      }),
    ).toEqual([
      "1 answers of 500 or more from /home",
      "1 Supabase answers of 500 or more",
      "1 sent to sign in again from /home",
      "1 requests to /home got no answer",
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
        answer({ status: null, error: "x" }),
        answer({ status: 404 }),
      ]),
    ).toEqual([
      "1 answers of 500 or more from /home",
      "1 sent to sign in again from /home",
      "1 requests to /home got no answer",
    ]);
    expect(burstFindings("/home", [answer()])).toEqual([]);
    expect(burstPasses.answered({ sent: 3, errors: 0 })).toBe(true);
    expect(burstPasses.answered({ sent: 3, errors: 1 })).toBe(false);
    expect(burstPasses.answered({ sent: 0, errors: 0 })).toBe(false);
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
    expect(spec).toContain("errors: summary.errors + aloneSummary.errors,");
    expect(spec).toContain("median(aloneSummary.samples)");
    expect(spec).not.toMatch(/\bexpect\(/);
    expect(spec).not.toContain("nobody to ask with`);");
    expect(spec).toContain("done = { answers: [], counter: [], check };");
    // A screen's answers read by their HTML, the chat's by their status, and
    // the chat polling the team group as its screen does.
    expect(flat.match(/ask\([^)]*, spec\.screen,? ?\)/g)).toHaveLength(3);
    // Each answer made by answerOf, tested above, from what came back.
    expect(flat).toContain(
      '...answerOf({ status: response.status, location: response.headers.get("location"), body: new TextDecoder().decode(body), screen, }),',
    );
    expect(spec).not.toMatch(/\bpageHeld\(/);
    // A body cut short is no path, never a thrown burst.
    expect(spec).toContain(
      'conversationPollUrl(await response.text().catch(() => ""), team)',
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
      for (const key of ["fewer", "noChatVersion", "late", "hidden"]) {
        expect(WORDS[lang].notes, key).toHaveProperty(key);
      }
    }
  });
});
