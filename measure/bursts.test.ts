import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { WRITE_BANDS } from "./budgets";
import {
  type Answer,
  activityOf,
  answerKind,
  BURST_PEOPLE,
  BURSTS,
  BURSTS_PROJECT_MS,
  burstEstimateMs,
  burstFindings,
  burstPasses,
  burstPeople,
  burstsEstimateMs,
  overAlone,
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
  ...over,
});

describe("the loads at once (the plan's 2.3)", () => {
  it("are the plan's three: 50 on the week in 10 s, 50 in the chat every 4 s for 2 minutes, 100 on Today in 30 s", () => {
    expect(
      BURSTS.map((burst) => [burst.key, burst.path, burst.people, burst.send]),
    ).toEqual([
      ["burstSchedule", "/schedule", 50, { within: 10_000 }],
      ["burstChat", "/chat-sync", 50, { every: 4_000, for: 120_000 }],
      ["burstToday", "/home", 100, { within: 30_000 }],
    ]);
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
    // Every finding kept, as a load's are.
    expect(spec).toContain(
      "keepFindings(findingsTo(testInfo, run.run), findings);",
    );
    expect(spec).toContain("...counterFindings(calls)");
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
