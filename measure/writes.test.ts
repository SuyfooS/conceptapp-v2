import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { appWords } from "./app-words";
import { bandOf, WRITE_BANDS } from "./budgets";
import {
  costLines,
  workLines,
  writeLine,
  writeOutOfTimeLine,
} from "./reporter";
import type { Result, WorkResult, WriteResult } from "./result";
import { OutboundLine } from "./run";
import { IMPORT_NUMBER, PREFIX } from "./scale/ids";
import {
  REMOVE_AT_ONCE,
  removalsOf,
  stackStorage,
  storageRefusal,
} from "./storage";
import { WORDS } from "./words";
import {
  ACTION_BODY_LIMIT,
  draftId,
  importName,
  importPaste,
  LIST_NAME,
  linesOf,
  linesTotal,
  listTemplate,
  mineMismatches,
  PAYSLIP_BYTES,
  paddedPdf,
  pluralPattern,
  rssOfPs,
  rssOfStatus,
  selectBranch,
  serverPids,
  shiftChanges,
  toldOnly,
  typedNumber,
  WRITE_OVERRUN_MS,
  WRITES,
  wholeMinutes,
  writeEstimateMs,
  writeFindings,
  writesEstimateMs,
  writeTimeoutMs,
} from "./writes";

const read = (file: string) =>
  readFileSync(join(__dirname, "..", file), "utf8");
const MINUTE = 60_000;

describe("the writes, in order (measure/writes.ts)", () => {
  it("are the plan's 2.3 writes of part 3a, the 30 payslips first and the ZIP last, publishing before its changes", () => {
    const keys = WRITES.map((write) => write.key);
    expect(keys[0]).toBe("payslipsDb");
    expect(keys[keys.length - 1]).toBe("zip");
    expect(keys.indexOf("publish")).toBeLessThan(
      keys.indexOf("publishChanges"),
    );
    expect(keys.indexOf("publishChanges")).toBeLessThan(
      keys.indexOf("publishChanges40"),
    );
    // The office's other sends a long way after the 30 a minute.
    expect(keys.indexOf("documentEveryone")).toBeGreaterThan(
      keys.indexOf("payslipsDb") + 5,
    );
    expect(new Set(keys).size).toBe(keys.length);
    for (const write of WRITES) {
      expect(write.ms, write.key).toBeGreaterThan(0);
      expect(writeEstimateMs(write.key)).toBe(write.ms);
      expect(writeTimeoutMs(write.key)).toBe(write.ms + WRITE_OVERRUN_MS);
      // Each named for its skip, in both languages.
      expect(WORDS.he.writeTests, write.key).toHaveProperty(write.key);
      expect(WORDS.en.writeTests, write.key).toHaveProperty(write.key);
    }
    expect(WRITE_OVERRUN_MS).toBe(3 * MINUTE);
    expect(writesEstimateMs()).toBe(
      WRITES.reduce((sum, write) => sum + write.ms, 10_000),
    );
  });

  it("are made one test each in that order, each skipped for time and timed out by its own estimate", () => {
    const spec = read("measure/writes.measure.ts");
    const begun = [...spec.matchAll(/\bbegin\("(\w+)"\)/g)].map((m) => m[1]);
    // publishChanges's two passes begin through their helper's key.
    expect(begun.filter((key) => key !== "key")).toEqual(
      WRITES.map((write) => write.key).filter(
        (key) => key !== "publishChanges" && key !== "publishChanges40",
      ),
    );
    expect(spec).toMatch(/publishChanges\(\n\s*"publishChanges",\n\s*0,/);
    expect(spec).toMatch(/publishChanges\(\n\s*"publishChanges40",\n\s*40,/);
    expect(spec).toMatch(
      /function begin\(key: WriteKey\): void \{\n\s*if \(outOfTime\(Date\.now\(\), writesDeadline\(\), writeEstimateMs\(key\)\)\) \{\n\s*test\.skip\(true, writeOutOfTimeLine\(key\)\);\n\s*\}\n\s*test\.setTimeout\(writeTimeoutMs\(key\)\);/,
    );
    // The writes' deadline is the budget's end, from the run's start.
    expect(spec).toMatch(/deadlineFor\(\n\s*"writes",/);
    // Each test runs after one that failed.
    expect(spec).toContain('test.describe.configure({ mode: "default" });');
  });

  it("open every page as a load is opened, take every hosted pass's round trip off again, and never append findings themselves", () => {
    const spec = read("measure/writes.measure.ts");
    expect(spec).not.toMatch(/browser\.newContext\(|context\.route\(/);
    expect(spec).toContain("return await onGuardedPage(");
    expect(spec).not.toContain("appendFindings");
    // Every delay put on is taken off in a finally.
    const on = [...spec.matchAll(/await counterDelay\(delayMs\)/g)].length;
    const off = [
      ...spec.matchAll(/if \(delayMs > 0\) await counterDelay\(0\);/g),
    ].length;
    expect(on).toBeGreaterThan(0);
    expect(off).toBe(on);
    expect(spec).not.toMatch(/counterDelay\(40\)/);
    // No Israeli number is written in it: the import's come from its block.
    expect(spec).not.toMatch(/05\d-?\d{3}-?\d{4}|\+9725\d{8}/);
  });
});

describe("what the writes send", () => {
  it("pads the sample PDF to the review's 150 KB, the same bytes every time, still a PDF", () => {
    const sample = readFileSync(
      join(__dirname, "..", "public", "demo-documents", "payslip.pdf"),
    );
    const padded = paddedPdf(sample, PAYSLIP_BYTES);
    expect(padded.length).toBe(150 * 1024);
    expect(padded.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(padded.subarray(0, sample.length).equals(sample)).toBe(true);
    expect(paddedPdf(sample, PAYSLIP_BYTES).equals(padded)).toBe(true);
    // After the file, a newline and comment lines only.
    const tail = padded.subarray(sample.length).toString("latin1");
    expect(tail.startsWith("\n")).toBe(true);
    for (const line of tail.slice(1).split("\n").filter(Boolean)) {
      expect(line).toMatch(/^%0*$/);
    }
    expect(paddedPdf(sample, sample.length).equals(sample)).toBe(true);
    expect(() => paddedPdf(sample, sample.length - 1)).toThrow();
    expect(() => paddedPdf(sample, 1.5)).toThrow();
  });

  it("pastes 300 people of the import's own block, as a person types them", () => {
    const lines = importPaste(300).split("\n");
    expect(lines).toHaveLength(300);
    expect(lines[0]).toBe(`${importName(0)}, 050-000-6100`);
    expect(lines[299]).toBe(`${importName(299)}, 050-000-6399`);
    const numbers = lines.map((line) => line.split(", ")[1] ?? "");
    expect(new Set(numbers).size).toBe(300);
    for (const typed of numbers) {
      expect(`+972${typed.replace(/-/g, "").slice(1)}`).toMatch(IMPORT_NUMBER);
    }
    expect(typedNumber("+972521234567")).toBe("052-123-4567");
    expect(() => typedNumber("+12015550101")).toThrow();
  });

  it("gives each message its own draft id of the seed's prefix, the same every run", () => {
    expect(draftId(1)).toBe(`${PREFIX}-0012-4000-8000-000000000001`);
    expect(draftId(1)).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    expect(draftId(144)).not.toBe(draftId(145));
    expect(() => draftId(-1)).toThrow();
    expect(() => draftId(1.5)).toThrow();
  });

  it("sends a list of 20 checks, under the database's limits for a template", () => {
    const template = listTemplate();
    expect(template.name).toBe(LIST_NAME);
    expect(template.name.length).toBeLessThanOrEqual(60);
    expect(template.items).toHaveLength(20);
    expect(new Set(template.items.map((item) => item.label)).size).toBe(20);
    for (const item of template.items) {
      expect(item.kind).toBe("check");
      expect(item.label.length).toBeLessThanOrEqual(120);
      expect(Object.keys(item).sort()).toEqual(["kind", "label"]);
    }
  });
});

describe("the app's words a write presses", () => {
  const words = appWords();

  it("finds a button or a heading whose words carry a count, in any branch", () => {
    const submit = pluralPattern(words.app.team.import.submit);
    expect(submit.test("הזמנת 300 אנשים")).toBe(true);
    expect(submit.test(" הזמנת 300 אנשים ")).toBe(true);
    expect(submit.test("הזמנת אדם אחד")).toBe(true);
    expect(submit.test("הזמנת 300 אנשים עכשיו")).toBe(false);
    const done = pluralPattern(words.app.team.import.done.title);
    expect(done.test("הוזמנו 300 אנשים")).toBe(true);
    expect(
      pluralPattern(words.app.build.copy.submit).test("העתקת 140 משמרות"),
    ).toBe(true);
    expect(
      pluralPattern(words.app.build.fill.submit).test("מילוי 1,234 מקומות"),
    ).toBe(true);
    // A message without a plural, as it is.
    expect(pluralPattern("שליחה").test("שליחה")).toBe(true);
  });

  it("names the list's send button for the workers' role", () => {
    const message = words.app.lists.send.submit.role;
    expect(selectBranch(message, "worker")).toBe("שליחה לעובדים");
    expect(selectBranch(message, "owner")).toBe("שליחה לבעלים");
    expect(selectBranch(message, "manager")).toBe("שליחה למנהלים");
    expect(selectBranch("שליחה", "worker")).toBe("שליחה");
    expect(
      selectBranch(appWords("en").app.lists.send.submit.role, "worker"),
    ).not.toBe(appWords("en").app.lists.send.submit.role);
  });
});

describe("choosing what to change in the week", () => {
  const shifts = [
    {
      id: "s3",
      name: "ערב 01",
      day: "2026-11-30",
      start: "16:00",
      assignees: ["a", "b"],
    },
    {
      id: "s1",
      name: "בוקר 01",
      day: "2026-11-29",
      start: "07:00",
      assignees: ["a", "m"],
    },
    {
      id: "s2",
      name: "בוקר 02",
      day: "2026-11-29",
      start: "07:00",
      assignees: ["a"],
    },
    {
      id: "s4",
      name: "לילה 01",
      day: "2026-11-30",
      start: "23:00",
      assignees: [],
    },
    {
      id: "s5",
      name: "בוקר 01",
      day: "2026-12-01",
      start: "07:00",
      assignees: ["c"],
    },
  ];

  it("takes the earliest shifts, one person each and every person another, never whoever publishes", () => {
    const changes = shiftChanges(shifts, 3, [], ["m"]);
    expect(changes).toEqual([
      { shift: "s1", name: "בוקר 01", day: "2026-11-29", person: "a" },
      { shift: "s3", name: "ערב 01", day: "2026-11-30", person: "b" },
      { shift: "s5", name: "בוקר 01", day: "2026-12-01", person: "c" },
    ]);
    // s2's one person is taken already, s4 has nobody.
    expect(new Set(changes.map((one) => one.person)).size).toBe(changes.length);
  });

  it("skips the shifts and the people it is told to, and gives fewer when the week has fewer", () => {
    expect(
      shiftChanges(shifts, 10, ["s1"], []).map((one) => one.shift),
    ).toEqual(["s2", "s3", "s5"]);
    expect(shiftChanges(shifts, 10, [], ["a", "b", "c", "m"])).toEqual([]);
    expect(shiftChanges([], 10)).toEqual([]);
  });

  it("reads a publish's lines: each with its person's own count, and only the people changed told", () => {
    expect(
      mineMismatches([
        { user: "a", mine: 3, own: 3 },
        { user: "b", mine: 2, own: 3 },
        { user: "c", mine: null, own: 0 },
      ]),
    ).toEqual(["b: mine 2, own 3", "c: mine null, own 0"]);
    expect(toldOnly(["a", "b"], ["a", "b"])).toEqual({
      missing: [],
      extra: [],
    });
    expect(toldOnly(["a", "x"], ["a", "b"])).toEqual({
      missing: ["b"],
      extra: ["x"],
    });
  });
});

describe("what a write touched, and what fails the run", () => {
  it("sums the bell's lines by kind, and those for a phone", () => {
    const lines = linesOf([
      { kind: "schedule.published", n: 299, pushing: 0 },
      { kind: "schedule.unfilled", n: 4, pushing: 1 },
    ]);
    expect(lines).toEqual({
      lines: { "schedule.published": 299, "schedule.unfilled": 4 },
      pushing: 1,
    });
    expect(linesTotal(lines.lines)).toBe(303);
    expect(linesTotal({})).toBe(0);
  });

  it("finds a line for a phone, a delivery, an SMS code, a deadlock and an action's body past Next's 1 MB", () => {
    const clean = {
      pushing: 0,
      deliveries: 0,
      sms: 0,
      deadlocks: 0,
      bodyBytes: ACTION_BODY_LIMIT,
    };
    expect(writeFindings("publish", clean)).toEqual([]);
    expect(
      writeFindings("publish", { ...clean, deadlocks: null, bodyBytes: null }),
    ).toEqual([]);
    expect(ACTION_BODY_LIMIT).toBe(1_048_576);
    const found = writeFindings("publish", {
      pushing: 2,
      deliveries: 1,
      sms: 1,
      deadlocks: 1,
      bodyBytes: ACTION_BODY_LIMIT + 1,
    });
    expect(found).toHaveLength(5);
    expect(found.every((one) => one.startsWith("publish: "))).toBe(true);
    expect(found.join("\n")).toMatch(/phone/);
    expect(found.join("\n")).toMatch(/1 MB/);
  });
});

describe("the people's work, from a slice", () => {
  it("multiplies the slice's pace, or takes the cap's time when it is slower", () => {
    // 5 payslips in 50 s: 10 s each, 299 are about 50 minutes.
    expect(
      wholeMinutes({ ms: 50_000, done: 5, whole: 299, capPerMinute: 30 }),
    ).toBe(49.8);
    // 5 in 1 s: the cap's 299 / 30 a minute, about 10 minutes, however fast.
    expect(
      wholeMinutes({ ms: 1_000, done: 5, whole: 299, capPerMinute: 30 }),
    ).toBe(10);
    expect(
      wholeMinutes({ ms: 30_000, done: 20, whole: 600, capPerMinute: null }),
    ).toBe(15);
    expect(
      wholeMinutes({ ms: 0, done: 0, whole: 600, capPerMinute: null }),
    ).toBe(0);
  });
});

describe("the server's memory during the ZIP", () => {
  const line = (run: string, pid?: number) =>
    OutboundLine.parse({
      kind: "self-check",
      run,
      ok: true,
      seen: { fetch: true, http: true, net: true },
      ...(pid === undefined ? {} : { pid }),
    });

  it("reads the server's processes from the recorder's self-checks of this run, each once", () => {
    const lines = [
      line("r", 101),
      line("r", 101),
      line("r", 202),
      line("old", 303),
      line("r"),
      OutboundLine.parse({
        kind: "request",
        run: "r",
        via: "fetch",
        origin: "http://127.0.0.1:3101",
        loopback: true,
        pid: 404,
      }),
    ];
    expect(serverPids(lines, "r")).toEqual([101, 202]);
    expect(serverPids([], "r")).toEqual([]);
  });

  it("reads a process's resident memory from Linux's status and from ps", () => {
    expect(
      rssOfStatus("Name:\tnode\nVmPeak:\t 900000 kB\nVmRSS:\t  512000 kB\n"),
    ).toBe(512_000 * 1024);
    expect(rssOfStatus("Name:\tnode\n")).toBeNull();
    expect(rssOfPs(" 48200\n")).toBe(48_200 * 1024);
    expect(rssOfPs("")).toBeNull();
  });
});

describe("the stack's Storage (measure/storage.ts)", () => {
  it("takes only the local stack's API on this machine", () => {
    expect(storageRefusal("http://127.0.0.1:54321")).toBeNull();
    expect(storageRefusal("http://localhost:54321")).toBeNull();
    expect(storageRefusal("https://abc.supabase.co")).not.toBeNull();
    expect(storageRefusal("http://abc.supabase.co:54321")).not.toBeNull();
    expect(storageRefusal("http://127.0.0.1:3101")).not.toBeNull();
    expect(storageRefusal("not an address")).not.toBeNull();
  });

  it("is nothing without the stack's secret key, and refuses another address with it", () => {
    expect(stackStorage({})).toBeNull();
    expect(
      stackStorage({ SUPABASE_SECRET_KEY: "sb_publishable_x" }),
    ).toBeNull();
    expect(() =>
      stackStorage(
        { SUPABASE_SECRET_KEY: "sb_secret_local" },
        "https://abc.supabase.co",
      ),
    ).toThrow(/Storage refused/);
    expect(
      stackStorage({ SUPABASE_SECRET_KEY: "sb_secret_local" }),
    ).not.toBeNull();
  });

  it("removes each bucket's files in calls of at most 500", () => {
    const objects = [
      ...Array.from({ length: 1_001 }, (_, i) => ({
        bucket: "documents",
        name: `b/${i}.pdf`,
      })),
      { bucket: "chat-files", name: "b/c.webp" },
    ];
    const calls = removalsOf(objects);
    expect(calls.map((call) => [call.bucket, call.names.length])).toEqual([
      ["documents", REMOVE_AT_ONCE],
      ["documents", REMOVE_AT_ONCE],
      ["documents", 1],
      ["chat-files", 1],
    ]);
    expect(calls.flatMap((call) => call.names)).toHaveLength(objects.length);
  });

  it("is what the clean takes the files Storage wrote away through, the seed's first clean too", () => {
    const clean = read("measure/scale/clean.ts");
    // Only what Storage itself wrote: the seed's rows have a size and a type alone.
    expect(clean).toMatch(
      /-- step: uploaded\n[\s\S]*?and o\.metadata \? 'eTag'/,
    );
    for (const file of [
      "measure/scale/clean.run.ts",
      "measure/scale/seed.run.ts",
    ]) {
      expect(read(file), file).toContain(
        "const storage = stackStorage(process.env);",
      );
      expect(read(file), file).toContain(
        "storage: storage ? (objects) => storage.remove(objects) : undefined,",
      );
    }
    expect(read("measure/scale/seed.ts")).toContain(
      "await removeScaleBusiness(tx, { storage: options.storage });",
    );
  });
});

describe("the writes' bands (measure/budgets.ts)", () => {
  it("are the plan's 2.6 for the writes, each by a write the run makes", () => {
    const band = (write: string, metric: string) =>
      WRITE_BANDS[write]?.find((one) => one.metric === metric)?.band;
    expect(band("publish", "ms")).toMatchObject({ fine: 2_000, broken: 5_000 });
    expect(band("publishDb", "median")).toMatchObject({
      fine: 700,
      broken: 2_000,
    });
    expect(band("messageAlone", "median")).toMatchObject({
      fine: 150,
      broken: 500,
    });
    expect(band("messagesAtOnce", "p90")).toMatchObject({
      fine: 600,
      broken: 2_000,
    });
    expect(band("documentEveryone", "ms")).toMatchObject({
      fine: 1_000,
      broken: 3_000,
    });
    expect(band("import", "ms")).toMatchObject({ fine: 3_000, broken: 10_000 });
    expect(band("payExport", "ms")).toMatchObject({
      fine: 5_000,
      broken: 15_000,
    });
    expect(band("closeMonth", "ms")).toMatchObject({
      fine: 3_000,
      broken: 10_000,
    });
    expect(band("zip40", "ms")).toMatchObject({
      fine: 15_000,
      broken: 60_000,
      firstGuess: true,
    });
    expect(band("saveDraft", "bodyBytes")).toMatchObject({
      fine: 300 * 1024,
      broken: 800 * 1024,
    });
    // Under Next's own 1 MB, which a hard failure stands on.
    expect(band("saveDraft", "bodyBytes")?.broken).toBeLessThan(
      ACTION_BODY_LIMIT,
    );
    for (const write of Object.keys(WRITE_BANDS)) {
      expect(WORDS.he.writes, write).toHaveProperty(write);
      expect(WORDS.en.writes, write).toHaveProperty(write);
    }
  });

  it("names every write the spec records, in both languages", () => {
    const spec = read("measure/writes.measure.ts");
    const written = [
      ...new Set([...spec.matchAll(/write: "(\w+)"/g)].map((m) => m[1] ?? "")),
    ];
    expect(written.length).toBeGreaterThan(11);
    // And those recorded under a key passed to them.
    for (const key of [
      "publishChanges",
      "publishChanges40",
      "import40",
      "documentEveryone40",
      "zip40",
    ]) {
      expect(spec, key).toContain(`"${key}"`);
      written.push(key);
    }
    for (const write of written) {
      expect(WORDS.he.writes, write).toHaveProperty(write);
    }
    for (const task of ["payslips", "approvals", "building", "departments"]) {
      expect(spec, task).toContain(`task: "${task}"`);
      expect(WORDS.he.work, task).toHaveProperty(task);
    }
  });
});

/** A write part as the spec records one. */
function written(
  write: string,
  ms: number,
  measure: Partial<NonNullable<WriteResult["measure"]>> = {},
): WriteResult {
  return {
    kind: "write",
    write,
    detail: "2026-10",
    ms,
    actionMs: null,
    done: true,
    measure: {
      delayMs: 0,
      requests: null,
      waves: null,
      bodyBytes: null,
      answerBytes: null,
      samplesMs: [],
      lines: {},
      pushing: 0,
      deliveries: 0,
      sms: 0,
      counts: {},
      peakRssBytes: null,
      lockWaits: null,
      deadlocks: null,
      heldMs: null,
      notes: [],
      ...measure,
    },
  };
}

describe("the writes on the page (measure/reporter.ts)", () => {
  it("says a write's time with its band, then what it measured", () => {
    const line = writeLine(
      written("publish", 2_500, {
        requests: 42,
        waves: 7,
        bodyBytes: 120 * 1024,
        lines: { "schedule.published": 299, "schedule.unfilled": 3 },
        counts: { told: 299, mismatched: 0 },
      }),
      "he",
    );
    expect(line).toContain(
      "פרסום השבוע הבא לכל הצוות: 2.5 שניות (איטי, תקין עד 2.0 שניות).",
    );
    expect(line).toContain("גוף הפעולה: 120KB (תקין, תקין עד 300KB)");
    expect(line).toContain("42 בקשות ל-Supabase ב-7 גלים");
    expect(line).toContain(
      "302 שורות בפעמון (schedule.published 299, schedule.unfilled 3), 0 מהן לטלפון",
    );
    expect(line).toContain("קיבלו שורה 299");
    expect(line).not.toContain("!");
    const en = writeLine(written("publish", 2_500), "en");
    expect(en).toContain(
      "publishing next week to the whole staff: 2.5 seconds (slow, fine up to 2.0 seconds).",
    );
    expect(en).toContain("no line in the bell");
  });

  it("judges the samples' median or p90 where the band reads them, and says the rest", () => {
    const alone = writeLine(
      written("messageAlone", 120, { samplesMs: [100, 120, 900] }),
      "he",
    );
    expect(alone).toContain("החציון: 120ms (תקין, תקין עד 150ms)");
    expect(alone).toContain("3 פעמים: חציון 120ms, p90 900ms");
    const atOnce = writeLine(
      written("messagesAtOnce", 2_400, {
        samplesMs: [200, 300, 2_400],
        lockWaits: 4,
        deadlocks: 0,
      }),
      "he",
    );
    expect(atOnce).toContain("ה-p90: 2.4 שניות (שבור, תקין עד 600ms)");
    expect(atOnce).toContain("עד 4 חיכו לנעילה בבת אחת, 0 נעילות הדדיות");
    const zip = writeLine(
      written("zip40", 20_000, {
        delayMs: 40,
        answerBytes: 45 * 1024 * 1024,
        peakRssBytes: 300 * 1024 * 1024,
      }),
      "he",
    );
    expect(zip).toContain("(איטי, תקין עד 15.0 שניות)");
    expect(zip).toContain("התשובה 45.0MB");
    expect(zip).toContain("הזיכרון של השרת בשיא 300.0MB");
    const held = writeLine(
      written("publishChanges40", 3_000, { heldMs: 8_100 }),
      "he",
    );
    expect(held).toContain("חיכה 8.1 שניות ל„ביטול” לפני שנשלח");
    // Not judged at 40 ms where the plan doesn't judge it there.
    expect(held).not.toContain("תקין עד");
    expect(
      bandOf(
        2_500,
        WRITE_BANDS.publish?.[0]?.band ?? {
          fine: 0,
          broken: 0,
          firstGuess: false,
          reason: { he: "", en: "" },
        },
      ),
    ).toBe("slow");
  });

  it("keeps setup's writes as they were, and a write not done says so", () => {
    const close: WriteResult = {
      kind: "write",
      write: "closeMonth",
      detail: "2026-10",
      ms: 2_000,
      actionMs: 1_500,
      done: true,
    };
    expect(writeLine(close, "he")).toBe(
      "סגירת אוקטובר 2026 ממסך שעות לשכר: 2.0 שניות (תקין, תקין עד 3.0 שניות).",
    );
    expect(writeLine({ ...close, done: false }, "he")).toBe(
      "סגירת אוקטובר 2026 ממסך שעות לשכר: כבר היה, לא נמדד",
    );
  });

  it("names a write left out for time in Hebrew", () => {
    expect(writeOutOfTimeLine("zip")).toContain(
      "הקבצים של החודש שעבר וה-ZIP שלהם: לא נעשה",
    );
    expect(writeOutOfTimeLine("zip", "en")).toContain("not done");
    expect(writeOutOfTimeLine("unknown")).toContain("unknown");
  });

  it("says the people's work, each slice and the whole, and the shift change's refreshes", () => {
    const work = (
      task: string,
      extra: Partial<WorkResult> = {},
    ): WorkResult => ({
      kind: "work",
      task,
      done: 5,
      taps: 25,
      ms: 50_000,
      whole: 299,
      minutes: 49.8,
      capPerMinute: 30,
      extra: {},
      why: null,
      ...extra,
    });
    const result = {
      work: [
        work("payslips"),
        work("building", {
          extra: { short: 12, open: 30 },
          taps: 5,
          ms: 9_000,
        }),
        work("departments", {
          why: "No switch was pressed",
          capPerMinute: null,
        }),
      ],
      refresh: {
        kind: "refresh",
        viewer: "lead",
        path: "/home",
        refreshes: 3,
        fromServer: 2,
        staff: 301,
        load: {},
        note: "",
      },
    } as unknown as Result;
    const lines = workLines(result, "he");
    expect(lines[0]).toBe(
      "תלושי שכר, אחד לכל אדם, ממסך השליחה: 5 ב-25 לחיצות ו-50.0 שניות. בעסק הזה 299 תלושים הם כ-49.8 דקות, כי אפשר רק 30 בדקה.",
    );
    expect(lines[1]).toContain(
      "אחרי ההעתקה והמילוי עוד 12 משמרות חסרות עובד (30 מקומות פנויים)",
    );
    expect(lines[2]).toBe(
      "שיבוץ אנשים במחלקות, מתג לכל אחד: לא נמדד (No switch was pressed).",
    );
    expect(lines[3]).toContain("כלומר 602 כשכל 301 האנשים");
    expect(lines[3]).toContain("מול 300 לכל האתר");
    expect(
      workLines({ work: [], refresh: null } as unknown as Result, "en"),
    ).toEqual([]);
  });

  it("says the Storage lines of the cost a month, and what this run put up", () => {
    const result = {
      meta: {
        seed: {
          storage: {
            payslipKb: 150,
            mbAMonth: 43.8,
            monthsUntilFull: { mb50: 1.1, mb200: 4.6 },
            chat: {
              picturesADay: 20,
              pictureKb: 300,
              daysKept: { mb100: 17.1, mb200: 34.1 },
            },
          },
        },
      },
      writes: [
        written("upload", 30_000, {
          answerBytes: 300 * PAYSLIP_BYTES,
          counts: { files: 300 },
        }),
      ],
    } as unknown as Result;
    const lines = costLines(result, "he");
    expect(lines[0]).toBe(
      "תלושים של 150KB לכל אחד מהצוות הם כ-43.8MB בחודש: מקום של 50MB למסמכים מתמלא תוך כ-1.1 חודשים, ושל 200MB תוך כ-4.6.",
    );
    expect(lines[1]).toContain("מקום של 100MB לקבצים מחזיק כ-17.1 ימים");
    expect(lines[2]).toBe(
      "בהרצה הזאת עלו בפועל 300 קבצים של אוקטובר 2026, 43.9MB בסך הכול.",
    );
    expect(
      costLines({ meta: null, writes: [] } as unknown as Result, "en"),
    ).toEqual([]);
  });
});
