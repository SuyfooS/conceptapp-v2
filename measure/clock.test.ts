import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { WRITE_BANDS } from "./budgets";
import {
  CLOCK_MS,
  CLOCK_TESTS,
  clockEstimateMs,
  clockPasses,
  clockPeople,
  clockTestMs,
  GATE,
  lanesOf,
  linesExpected,
  type PunchMarks,
  punchOwn,
  punchTimes,
  queueOf,
  REVIEW_MS,
  ROW_AFTER_MS,
  ROW_AT_300,
  RUSH_CALLS,
  RUSH_LANES,
  rowHasRoom,
  rushArgs,
  STATION_CALLS,
} from "./clock";
import { type Shape, shape } from "./scale/shape";
import { WORDS } from "./words";

const read = (path: string) =>
  readFileSync(join(__dirname, "..", path), "utf8").replace(/\r\n/g, "\n");

const ANCHOR = new Date("2026-11-17T09:20:00Z");

const shapes = new Map<number, Shape>();
function shapeAt(people: 30 | 300): Shape {
  const found = shapes.get(people);
  if (found) return found;
  const made = shape({
    people,
    depth: "history",
    months: 2,
    chat: "ci",
    anchor: ANCHOR,
  });
  shapes.set(people, made);
  return made;
}

describe("who punches (part 3b's clock)", () => {
  it("at 300: the row is the shape's 100 punchers, the one punch and the rush other workers, none on the clock or editing it", () => {
    const s = shapeAt(300);
    const people = clockPeople(s, 3);
    expect(people.row.map((p) => p.id)).toEqual(s.scale.punchers);
    expect(people.row).toHaveLength(ROW_AT_300);
    expect(people.one).toHaveLength(3);
    expect(people.rush).toHaveLength(RUSH_CALLS);
    const onClock = new Set(
      s.scale.entries.filter((e) => e.clockOut === null).map((e) => e.user),
    );
    const row = new Set(people.row.map((p) => p.id));
    const ids = [...people.one, ...people.rush].map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const person of [...people.one, ...people.rush]) {
      expect(person.kind).toBe("staff");
      expect(person.role).toBe("worker");
      expect(person.lead).toBe(false);
      expect(row.has(person.id)).toBe(false);
      expect(onClock.has(person.id)).toBe(false);
    }
    // The clock's editors: the owner, 4 managers and 10 shift leads.
    expect(people.holders).toBe(15);
  });

  it("at 30: fewer for the rush, never more than are free", () => {
    const s = shapeAt(30);
    const people = clockPeople(s, 3);
    expect(people.row).toHaveLength(s.scale.punchers.length);
    expect(people.rush.length).toBeGreaterThan(0);
    expect(people.rush.length).toBeLessThan(RUSH_CALLS);
    // Taken in turn: asking for more samples leaves fewer for the rush.
    const more = clockPeople(s, 5);
    expect(more.rush.length + more.one.length).toBe(
      people.rush.length + people.one.length,
    );
    expect(more.one.slice(0, 3)).toEqual(people.one);
  });

  it("deals the rush to 10 connections in turn, each lane's calls one after another", () => {
    const people = Array.from({ length: 100 }, (_, i) => i);
    const lanes = lanesOf(people);
    expect(RUSH_LANES).toBe(10);
    expect(lanes).toHaveLength(10);
    expect(lanes.every((lane) => lane.length === 10)).toBe(true);
    expect(lanes[0]?.slice(0, 2)).toEqual([0, 10]);
    expect(lanes.flat().sort((a, b) => a - b)).toEqual(people);
    // Fewer people than lanes: a lane each.
    expect(lanesOf([1, 2, 3])).toEqual([[1], [2], [3]]);
    expect(lanesOf([])).toEqual([]);
  });
});

describe("the rush's calls (packages/db/time-clock.ts's arguments)", () => {
  it("passes the actor and the business, and the code's hash for a scan or without_code for none", () => {
    expect(rushArgs("scan", "p", "b", "h")).toEqual({
      actor: "p",
      business: "b",
      code_hash: "h",
    });
    expect(rushArgs("none", "p", "b", null)).toEqual({
      actor: "p",
      business: "b",
      without_code: true,
    });
    expect(() => rushArgs("scan", "p", "b", null)).toThrow("station's code");
    // As the app passes them.
    const clock = read("packages/db/time-clock.ts");
    expect(clock).toContain(
      "const args = { actor: actorId, business: businessId };",
    );
    expect(clock).toContain(
      "return call(() => punchRpc(direction, { ...args, without_code: true }));",
    );
    expect(clock).toMatch(
      /punchRpc\(direction, \{ \.\.\.args, code_hash: hashPunchCode\(proof\.code\) \}\)/,
    );
    // And the database takes them by those names.
    const sealed = read("supabase/migrations/20261108000300_sealed.sql");
    expect(sealed).toMatch(
      /create or replace function public\.clock_in\(\n {2}actor uuid,\n {2}business uuid,\n {2}code_hash text default null,\n {2}at_time timestamptz default now\(\),\n {2}short_hash text default null,\n {2}without_code boolean default false\n\)/,
    );
  });

  it("expects no line for a scan and one for each clock editor of each entry without a code", () => {
    expect(linesExpected("scan", 100, 15)).toBe(0);
    expect(linesExpected("none", 100, 15)).toBe(1_500);
    expect(
      clockPasses.rushLines({
        proof: "none",
        lines: 1_500,
        entries: 100,
        holders: 15,
      }),
    ).toBe(true);
    expect(
      clockPasses.rushLines({
        proof: "scan",
        lines: 1,
        entries: 100,
        holders: 15,
      }),
    ).toBe(false);
  });

  it("sends the rush by its arguments' names, each call on its lane, and keeps what it wrote for a phone as a finding", () => {
    const spec = read("measure/clock.measure.ts");
    expect(spec).toContain(
      "const args = rushArgs(proof, person.id, run.business, code);",
    );
    expect(spec).toMatch(
      /lane\.unsafe\(\n\s*`select public\.\$\{fn\}\(\$\{names\.map\(\(name, i\) => `\$\{name\} => \$\$\{i \+ 1\}`\)\.join\(", "\)\}\)`,\n\s*Object\.values\(args\),/,
    );
    expect(spec).toContain("findings.push(...writeFindings(write, measure));");
    expect(spec).toContain(
      "keepFindings(findingsTo(testInfo, run.run), findings);",
    );
    // Each connection open before the rush.
    expect(spec).toContain(
      "await Promise.all(lanes.map((lane) => lane`select 1`));",
    );
  });
});

describe("a punch's moments", () => {
  const marks: PunchMarks = {
    opened: 0,
    ready: 2_000,
    tapped: 2_050,
    aiming: 2_450,
    filmed: 2_500,
    decoded: 3_300,
    confirmed: 3_700,
  };

  it("times the tap to the confirmation without the stand-in's decode or the harness's read of the station, and the person's share with opening the clock", () => {
    expect(punchTimes(marks)).toEqual({
      open: 2_000,
      camera: 400,
      decode: 800,
      send: 400,
      tapToConfirmation: 800,
      share: 2_000 + 50 + 400 + 400,
    });
  });

  it("refuses moments out of order", () => {
    expect(() => punchTimes({ ...marks, decoded: 2_400 })).toThrow(
      "out of order",
    );
  });

  it("waits for the code read or the entry in, then the entry in, each to its frame, the decode left out", () => {
    const spec = read("measure/clock.measure.ts");
    const words = /\[words\.scan\.sending, words\.scan\.readIn\]/;
    expect(spec).toMatch(words);
    expect(spec).toMatch(/\[words\.scan\.readIn\]/);
    // The station's QR is read after the camera aims and before `filmed`.
    expect(spec).toMatch(
      /const aiming = await untilFrame\(page, anyShown, \[words\.scan\.aim\], [\d_]+\);\n(\s*\/\/.*\n)*\s*await film\(page, await qrDrawing\(stationPage, words\.code\.qrLabel\)\);\n\s*const filmed = performance\.now\(\);/,
    );
    expect(spec).toContain('{ polling: "raf", timeout }');
  });
});

describe("the queue at one gate (the plan's 2.5)", () => {
  it("is the app's minutes for 100 at the row's median share, the review's 7 to 10 s beside them", () => {
    expect(REVIEW_MS).toEqual({ low: 7_000, high: 10_000 });
    expect(GATE).toBe(100);
    expect(queueOf([3_000, 4_000, 5_000], 300)).toEqual({
      whole: 100,
      shareMs: 4_000,
      minutes: 6.7,
      slowed: null,
      reviewMinutes: { low: 11.7, high: 16.7 },
    });
    // The whole staff, when it is fewer than a gate of 100.
    expect(queueOf([4_000], 30).whole).toBe(30);
    // The slowed phone's share beside it, from the one punch's samples.
    expect(queueOf([4_000], 300, [20_000, 24_000, 30_000]).slowed).toEqual({
      shareMs: 24_000,
      minutes: 40,
    });
  });

  it("passes the one punch's slowed share to the queue: opening the clock, then the tap to the confirmation, a sample each", () => {
    const spec = read("measure/clock.measure.ts");
    expect(spec).toContain(
      "slowedShares = opens.map((open, i) => open + (samples[i] ?? 0));",
    );
    expect(spec).toContain(
      "const queue = queueOf(shares, staff, slowedShares);",
    );
    expect(spec).toContain("slowedShareMs: queue.slowed.shareMs,");
  });

  it("leaves the station's own asks out of a punch's requests and waves, never its findings", () => {
    const record = (path: string) => ({ path });
    const records = [
      record("/rest/v1/rpc/clock_in"),
      record("/rest/v1/rpc/station_by_token"),
      record("/rest/v1/rpc/issue_station_code"),
      record("/rest/v1/time_entries"),
    ];
    expect(punchOwn(records).map((one) => one.path)).toEqual([
      "/rest/v1/rpc/clock_in",
      "/rest/v1/time_entries",
    ]);
    // What the station's route asks, by packages/db's own names.
    const stations = read("packages/db/clock-stations.ts");
    expect(stations).toContain('.rpc("station_by_token", {');
    expect(stations).toMatch(/\.rpc\(\n\s*"issue_station_code",/);
    expect(STATION_CALLS).toEqual([
      "rpc:station_by_token",
      "rpc:issue_station_code",
    ]);
    const route = read("app/(station)/station/code/route.ts");
    expect(route).toContain("held = await deviceStation();");
    expect(route).toContain("await issueStationCode(held.token");
    // Both punches count their own; the findings read every record.
    const spec = read("measure/clock.measure.ts");
    expect(spec.match(/supabaseOf\(punchOwn\(records\)\)/g)).toHaveLength(2);
    expect(
      spec.match(/counterFindings\(supabaseOf\(records\)\)/g),
    ).toHaveLength(2);
    expect(spec).not.toContain("callsSince(");
  });

  it("checks every punch of the row recorded, and every call of a rush answered", () => {
    expect(clockPasses.punched({ made: 100, recorded: 100 })).toBe(true);
    expect(clockPasses.punched({ made: 100, recorded: 99 })).toBe(false);
    expect(clockPasses.punched({ made: 0, recorded: 0 })).toBe(false);
    expect(clockPasses.rushAll({ sent: 100, succeeded: 100 })).toBe(true);
    expect(clockPasses.rushAll({ sent: 100, succeeded: 98 })).toBe(false);
    expect(clockPasses.rushNoDeadlock({ deadlocks: 0 })).toBe(true);
    expect(clockPasses.rushNoDeadlock({ deadlocks: 1 })).toBe(false);
  });

  it("stops the row when its next punch might not fit before the test's own timeout, and records what it did", () => {
    const deadline = 840_000;
    // Before any punch, at the estimate's 6 s, with 30 s left after it.
    expect(rowHasRoom(0, deadline, 0)).toBe(true);
    expect(
      rowHasRoom(deadline - CLOCK_MS.punchEach - ROW_AFTER_MS, deadline, 0),
    ).toBe(true);
    expect(
      rowHasRoom(deadline - CLOCK_MS.punchEach - ROW_AFTER_MS + 1, deadline, 0),
    ).toBe(false);
    // At the slowest punch so far, when it is slower than the estimate.
    expect(rowHasRoom(deadline - 60_000, deadline, 20_000)).toBe(true);
    expect(rowHasRoom(deadline - 60_000, deadline, 40_000)).toBe(false);
    // At about 7.8 s a person the row's 100 would pass its timeout: it stops
    // in time, every punch before kept.
    const timeout = clockTestMs("punchRow", 3) + 3 * 60_000;
    let now = CLOCK_MS.signIns;
    let punched = 0;
    while (punched < ROW_AT_300 && rowHasRoom(now, timeout, 8_000)) {
      now += 8_000;
      punched += 1;
    }
    expect(punched).toBeGreaterThan(80);
    expect(punched).toBeLessThan(ROW_AT_300);
    expect(now + ROW_AFTER_MS).toBeLessThanOrEqual(timeout);
    const spec = read("measure/clock.measure.ts");
    expect(spec).toContain('const deadline = begin("punchRow");');
    expect(spec).toContain(
      "if (!rowHasRoom(Date.now(), deadline, slowestMs)) break;",
    );
    // The check is of those the row reached, and the note says how many.
    expect(spec).toContain("made: reached.length,");
    expect(spec).toContain(
      ["$", "{sql.array(reached.map((one) => one.id))}::uuid[]"].join(""),
    );
    expect(spec).toContain(
      'noteOf("rowStopped", { n: tried, wanted: row.length })',
    );
  });
});

describe("the clock's time, words and bands", () => {
  it("estimates each test at 300: the one punch by its samples, the row by its 100", () => {
    expect(clockTestMs("punchOne", 3)).toBe(3 * CLOCK_MS.punchOne);
    expect(clockTestMs("punchRow", 3)).toBe(
      CLOCK_MS.signIns + 100 * CLOCK_MS.punchEach,
    );
    expect(clockEstimateMs(3)).toBe(
      CLOCK_MS.station +
        CLOCK_TESTS.reduce((sum, test) => sum + clockTestMs(test, 3), 0),
    );
  });

  it("names every write, check, count, time apart and note the spec records, in both languages", () => {
    const spec = read("measure/clock.measure.ts");
    const writes = [...spec.matchAll(/write: "(\w+)"/g)].map((m) => m[1] ?? "");
    writes.push(
      ...[...spec.matchAll(/one\("(\w+)", "(scan|none)"/g)].map(
        (m) => m[1] ?? "",
      ),
    );
    expect(new Set(writes)).toEqual(
      new Set(["punchOne", "punchRow", "rushScan", "rushOut", "rushNone"]),
    );
    const checks = [...spec.matchAll(/check: "(\w+)"/g)].map((m) => m[1] ?? "");
    expect(checks.length).toBeGreaterThan(5);
    const counts = [...spec.matchAll(/counts: \{([^}]*)\}/g)].flatMap((m) =>
      (m[1] ?? "")
        .split(",")
        .map((part) => part.split(":")[0]?.trim() ?? "")
        .filter((key) => /^\w+$/.test(key)),
    );
    const notes = [...spec.matchAll(/noteOf\("(\w+)"/g)].map((m) => m[1] ?? "");
    const apart = [...spec.matchAll(/apartMs: \{([^}]*)\}/g)].flatMap((m) =>
      [...(m[1] ?? "").matchAll(/(\w+):/g)].map((n) => n[1] ?? ""),
    );
    expect(apart).toContain("decode");
    for (const lang of ["he", "en"] as const) {
      for (const write of writes) {
        expect(WORDS[lang].writes, write).toHaveProperty(write);
      }
      for (const check of checks) {
        expect(WORDS[lang].checks, check).toHaveProperty(check);
      }
      for (const key of counts) {
        expect(WORDS[lang].counts, key).toHaveProperty(key);
      }
      for (const key of notes) {
        expect(WORDS[lang].notes, key).toHaveProperty(key);
      }
      for (const key of apart) {
        expect(WORDS[lang].apart, key).toHaveProperty(key);
      }
      for (const test of CLOCK_TESTS) {
        expect(WORDS[lang].writeTests, test).toHaveProperty(test);
      }
      expect(WORDS[lang].work).toHaveProperty("station");
    }
    expect(spec).toContain('task: "station"');
  });

  it("judges the plan's bands: a punch tap to confirmation 1.5 / 3 s, a rush's p90 300 ms / 1 s, the row's share a first guess", () => {
    const band = (write: string) => WRITE_BANDS[write]?.[0];
    expect(band("punchOne")).toMatchObject({
      metric: "ms",
      band: { fine: 1_500, broken: 3_000 },
    });
    expect(band("rushScan")).toMatchObject({
      metric: "p90",
      band: { fine: 300, broken: 1_000 },
    });
    expect(band("rushNone")?.band).toBe(band("rushScan")?.band);
    expect(band("punchRow")).toMatchObject({
      metric: "median",
      band: { firstGuess: true },
    });
    // Under the review's 7 s a person, which the app should be the small part of.
    expect(band("punchRow")?.band.broken).toBeLessThanOrEqual(REVIEW_MS.low);
  });

  it("opens every page guarded as a load is, the station's for every test, and never a page of its own", () => {
    const spec = read("measure/clock.measure.ts");
    expect(spec).not.toMatch(/\bnewPage\(|\bnewContext\(/);
    expect(spec).toContain("const opened = await openGuardedPage(browser, {");
    expect(spec).toContain("await onGuardedPage(");
    expect(spec).toContain("await station?.close();");
    // Every punch stays; setup refuses a business punched since its seed.
    expect(spec).not.toMatch(/delete from public\.time_entries/i);
    expect(read("measure/setup.measure.ts")).toContain(") as punched");
  });
});
