import { readFileSync } from "node:fs";
import { join } from "node:path";
import type postgres from "postgres";
import { describe, expect, it, vi } from "vitest";
import { appWords } from "./app-words";
import { bandOf, WRITE_BANDS } from "./budgets";
import { writeRowsOf } from "./compare";
import {
  checkLine,
  costLines,
  noteText,
  workLines,
  writeLine,
  writeOutOfTimeLine,
} from "./reporter";
import type { CheckResult, Result, WorkResult, WriteResult } from "./result";
import { OutboundLine } from "./run";
import { removeScaleBusiness } from "./scale/clean";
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
  actionCarrying,
  capMinutes,
  changedShiftsFile,
  changedShiftsOf,
  DOCUMENTS_A_MINUTE,
  draftId,
  importName,
  importPaste,
  inTurn,
  isDeadlock,
  LIST_NAME,
  lastActionBy,
  linesOf,
  linesTotal,
  listTemplate,
  mineMismatches,
  minuteWaits,
  NothingToDo,
  noteOf,
  PAYROLL_FILE_TYPE,
  PAYSLIP_BYTES,
  paddedPdf,
  passes,
  payrollFileCame,
  pluralPattern,
  reachedOf,
  rerunRefusal,
  rssOfPs,
  rssOfStatus,
  selectBranch,
  serverPids,
  shiftChanges,
  shortOnScreen,
  sliceError,
  syncNotesOf,
  toldOnly,
  typedNumber,
  untouchedCheck,
  WRITE_OVERRUN_MS,
  WRITES,
  wholeMinutes,
  wholeTaps,
  withBackground,
  writeEstimateMs,
  writeFindings,
  writesEstimateMs,
  writeTimeoutMs,
  zipEntriesOf,
  zipFilesOf,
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
    // No page or context of its own anywhere, a browser's, a context's or
    // Playwright's implicit one: each would be neither refused nor heard.
    expect(spec).not.toMatch(/newContext\(|newPage\(|context\.route\(/);
    expect(spec).toContain("return await onGuardedPage(");
    // Every page a write uses is the one `onPage` hands its callback.
    const callbacks = [...spec.matchAll(/async \((\w*[pP]age)\) =>/g)];
    const guarded = [
      ...spec.matchAll(
        /await onPage\(\s*browser,\s*testInfo,\s*run,\s*[\w.]+,\s*\w+,\s*async \((\w*[pP]age)\) =>/g,
      ),
    ];
    expect(callbacks.length).toBeGreaterThan(10);
    expect(guarded.length).toBe(callbacks.length);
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
  it("multiplies the slice's pace, and gives the cap's own minutes apart", () => {
    // 5 payslips in 50 s: 10 s each, 299 are about 50 minutes.
    expect(wholeMinutes({ ms: 50_000, done: 5, whole: 299 })).toBe(49.8);
    // 5 in 1 s: a minute at this pace, but the cap's 299 / 30 a minute are
    // about 10 however fast, said beside it.
    expect(wholeMinutes({ ms: 1_000, done: 5, whole: 299 })).toBe(1);
    expect(capMinutes(299, 30)).toBe(10);
    expect(capMinutes(299, null)).toBeNull();
    expect(capMinutes(0, 30)).toBeNull();
    expect(wholeMinutes({ ms: 30_000, done: 20, whole: 600 })).toBe(15);
    expect(wholeMinutes({ ms: 0, done: 0, whole: 600 })).toBe(0);
  });

  it("gives the whole task's taps at the slice's taps an item", () => {
    // 5 taps a payslip, as the send screen takes one: 1,495 for 299.
    expect(wholeTaps({ taps: 25, done: 5, whole: 299 })).toBe(1_495);
    expect(wholeTaps({ taps: 20, done: 20, whole: 600 })).toBe(600);
    expect(wholeTaps({ taps: 0, done: 0, whole: 600 })).toBe(0);
  });
});

describe("the documents' minute, and who the payslips go to", () => {
  it("waits only when what comes and the minute's own would pass 30", () => {
    expect(DOCUMENTS_A_MINUTE).toBe(30);
    // The 30 by SQL ask for a clear minute.
    expect(minuteWaits(0, 30)).toBe(false);
    expect(minuteWaits(1, 30)).toBe(true);
    // A document to everyone twice, then 5 payslips: room enough after 7.
    expect(minuteWaits(2, 2)).toBe(false);
    expect(minuteWaits(2, 5)).toBe(false);
    expect(minuteWaits(26, 5)).toBe(true);
    expect(minuteWaits(25, 5)).toBe(false);
  });

  it("sends the 31 in turn over everyone on the staff but the owner, fewer as they are at 30", () => {
    const staff = Array.from({ length: 29 }, (_, i) => `p${i}`);
    const people = inTurn(staff, 31);
    expect(people).toHaveLength(31);
    // The 30 go, and a 31st is there to be refused.
    expect(people.slice(0, 29)).toEqual(staff);
    expect(people[29]).toBe("p0");
    expect(people[30]).toBe("p1");
    expect(inTurn(["a", "b"], 3)).toEqual(["a", "b", "a"]);
    expect(inTurn([], 31)).toEqual([]);
  });

  it("chooses the 30 by SQL from the whole staff, a clear minute first, and the others wait only when they must", () => {
    const spec = read("measure/writes.measure.ts");
    expect(spec).not.toMatch(/limit 31/);
    expect(spec).toContain("const people = inTurn(");
    expect(spec).toMatch(
      /and private\.is_staff_role\(m\.role\) and m\.user_id <> \$\{owner\}/,
    );
    expect(spec).not.toContain("untilTheMinuteIsClear");
    expect(spec).toContain("await untilTheMinuteHolds(sql, owner, 30);");
    expect(spec).toContain("await untilTheMinuteHolds(sql, owner.id, 2);");
    expect(spec).toContain(
      "await untilTheMinuteHolds(sql, owner.id, people.length);",
    );
    // Both of what the cap counts: the documents and the places for a file.
    expect(spec).toMatch(
      /function untilTheMinuteHolds[\s\S]*?public\.documents d[\s\S]*?private\.file_uploads u[\s\S]*?minuteWaits\(/,
    );
    // The 31st not inside the minute is not tested, never passed.
    expect(spec).toMatch(
      /"payslipsRefused",\n\s*passes\.payslipsRefused\(refused\),[\s\S]*?inside \? undefined : "notInsideMinute",/,
    );
  });
});

describe("what the writes check that they wrote", () => {
  const spec = read("measure/writes.measure.ts");

  it("send the five at once each on a connection of its own, and count a deadlock as one", () => {
    expect(spec).toContain(
      "const lanes = senders.map(() => localDatabase(process.env));",
    );
    expect(spec).toContain(
      "await message(lane, one.id, 100 + round * 10 + i);",
    );
    expect(spec).toMatch(
      /else if \(isDeadlock\(one\.reason\)\) deadlocked \+= 1;/,
    );
    expect(spec).toContain(
      "await Promise.all(lanes.map((lane) => lane.end()));",
    );
    expect(isDeadlock({ code: "40P01" })).toBe(true);
    expect(isDeadlock({ code: "23505" })).toBe(false);
    expect(isDeadlock(new Error("x"))).toBe(false);
    expect(isDeadlock(null)).toBe(false);
  });

  it("wait for the import's take-back to go and be answered, and read it in the database, before the second import", () => {
    const undo =
      /\.locator\("\[data-import-remove\]"\)[\s\S]*?const again = await once\(page, "import40", 40\);/.exec(
        spec,
      )?.[0] ?? "";
    expect(undo).toContain("await page.mouse.move(0, 0);");
    expect(undo).toMatch(/actionGone\(\n\s*actions,\n\s*"importUndo",/);
    expect(undo).toContain("await answered?.finished();");
    expect(undo).toContain("const ms = Date.now() - went.at;");
    expect(undo).toMatch(
      /"importUndone",\n\s*passes\.importUndone\(\{\n\s*status: answered\?\.status\(\),/,
    );
    // Never the optimistic "נמחקו" any more.
    expect(undo).not.toContain("t.done.removed");
  });

  it("read every action's body as it goes, before the screen says it is done", () => {
    for (const write of ["saveDraft", "publish", "key", "messageUi", "list"]) {
      const quoted = write === "key" ? "key" : `"${write}"`;
      expect(spec, write).toMatch(
        new RegExp(
          `actionGone\\([^)]*${quoted}[^)]*\\);\\n\\s*await shownOrRefused\\(\\s*went,\\s*${quoted}`,
        ),
      );
    }
    // The 1 MB edge's finding at once, kept with the page's.
    expect(spec).toMatch(
      /async function actionGone[\s\S]*?keepNew\(\n\s*findings,\n\s*writeFindings\(write, \{[\s\S]*?bodyBytes: bodyOf\(went\.request\),/,
    );
  });

  it("draw every waiting entry before choosing this month's, and keep each approval's answer", () => {
    const confirm =
      spec.match(
        /test\("approving waiting hours on \/clock\/team[\s\S]*?\n\}\);/,
      )?.[0] ?? "";
    // "Show the rest" pressed until it is gone, again if a press came
    // before the page listened, and before the ids are read.
    expect(confirm).toMatch(
      /await expect\(async \(\) => \{\n\s*if \(\(await more\.count\(\)\) > 0\) \{\n\s*await more\.first\(\)\.click\(\{ timeout: 2_000 \}\);\n\s*\}\n\s*await expect\(more\)\.toHaveCount\(0, \{ timeout: 5_000 \}\);\n\s*\}\)\.toPass\(\{ timeout: 60_000 \}\);/,
    );
    expect(confirm.indexOf(".toPass(")).toBeGreaterThan(
      confirm.indexOf('await open(page, "/clock/team"'),
    );
    expect(confirm.indexOf(".toPass(")).toBeLessThan(
      confirm.indexOf('.locator("[data-confirm-target]")'),
    );
    // Each approval's answer heard before its press, its median kept.
    expect(confirm.indexOf("const answered = later(")).toBeLessThan(
      confirm.indexOf("await button.click("),
    );
    expect(confirm).toMatch(
      /answerBytes:\n\s*answers\.length > 0 \? Math\.round\(median\(answers\)\) : null,/,
    );
  });

  it("count what the approvals and the five payslips from the screen touched, as every other write", () => {
    expect(spec).toMatch(
      /write: "confirm",[\s\S]*?\.\.\.\(await sentSince\(sql, run\.business, since\)\),/,
    );
    expect(spec).toMatch(
      /writeFindings\("payslipsUi", \{\n\s*\.\.\.\(await sentSince\(sql, run\.business, since\)\),/,
    );
    expect(spec).toContain(
      "keepFindings(findingsTo(testInfo, run.run), lineFindings);",
    );
  });

  it("check the list's own line for every worker, counted before it goes", () => {
    expect(spec).toMatch(
      /n\.kind = 'lists\.sent'\n\s*and n\.dedupe_key = 'list:' \|\| l\.id::text\) as told/,
    );
    expect(spec).toMatch(
      /passes\.listPeople\(\{[\s\S]*?told: list\?\.told,\n\s*workers: workers\?\.n,\n\s*\}\)/,
    );
    expect(spec).not.toMatch(/linesTotal\(sent\.lines\) > 0/);
    // Counted before the send.
    expect(spec.indexOf("const [workers] = await sql")).toBeLessThan(
      spec.indexOf('await open(page, "/lists/send"'),
    );
  });

  it("approve nothing when nothing of this month waits, and say so rather than fail", () => {
    expect(spec).toContain("if (thisMonth.size > 0) {");
    expect(spec).toContain('chosen.length === 0 ? "noneWaiting" : undefined,');
  });

  it("time a payslip from the screen with its send screen's load", () => {
    expect(spec).toContain("samples.push(sent.wholeMs);");
    expect(spec).toMatch(
      /const opened = Date\.now\(\);\n\s*await open\(\s*page,\s*"\/chat\/documents\/send\?to=people"/,
    );
  });

  it("measure the office's list of documents after the uploads, as a screen", () => {
    const zip = spec.slice(spec.indexOf('begin("zip");'));
    expect(zip).toContain('const path = "/chat/documents";');
    expect(zip).toContain('screen: "documents.office",');
    expect(zip.indexOf('"zip40", 40')).toBeLessThan(
      zip.indexOf('const path = "/chat/documents";'),
    );
    expect(WORDS.he.screens).toHaveProperty("documents.office");
  });

  it("write every note by its key, and no English on the page", () => {
    expect(spec).not.toMatch(/notes\.push\("/);
    expect(spec).not.toMatch(/notes: \[\s*"/);
    expect(spec).not.toMatch(/const notes: string\[\]/);
    for (const key of [...spec.matchAll(/noteOf\("(\w+)"/g)].map(
      (m) => m[1] ?? "",
    )) {
      expect(WORDS.he.notes, key).toHaveProperty(key);
    }
  });

  it("publish the 40 ms pass's changes on other shifts than the first pass's", () => {
    expect(spec).toMatch(/key === "publishChanges40"\n\s*\? changedShiftsOf\(/);
    expect(spec).toMatch(/shiftChanges\(week\.shifts, 10, skip, \[/);
    expect(spec).toMatch(
      /if \(key === "publishChanges"\) \{\n\s*writeFileSync\(\n\s*changedFile,/,
    );
    const file = changedShiftsFile("r", ["s1", "s2"]);
    expect(changedShiftsOf(file, "r")).toEqual(["s1", "s2"]);
    // Another run's, none, or a file that isn't one: nothing to skip.
    expect(changedShiftsOf(file, "other")).toEqual([]);
    expect(changedShiftsOf(null, "r")).toEqual([]);
    expect(changedShiftsOf("{", "r")).toEqual([]);
    expect(read("measure/playwright.config.ts")).toContain("FILES.changed,");
  });
});

describe("after the check", () => {
  const spec = read("measure/writes.measure.ts");
  const send = spec.slice(
    spec.indexOf("async function sendOnScreen("),
    spec.indexOf('test("a document to the whole staff'),
  );

  it("open the send screen on what it shows, never on a file input FileField keeps hidden", () => {
    // FileField's pickers are `hidden`, so a wait for a visible one never ends.
    expect(read("packages/ui/file-field.tsx")).toMatch(
      /type="file"[\s\S]*?\n\s*hidden\n/,
    );
    expect(send).toMatch(
      /await open\(\n\s*page,\n\s*"\/chat\/documents\/send\?to=people",\n\s*'input\[type="radio"\]\[name\$="-person"\]',\n\s*\);/,
    );
    // No write waits for a file input to be ready; the file still goes in one.
    expect(spec).not.toMatch(
      /await open\(\s*page,\s*[^,]+,\s*'input\[type="file"\]/,
    );
    expect(send).toContain(`.locator('input[type="file"][accept*="pdf"]')`);
    // Part 2a's own ready element for the same screen.
    expect(read("measure/screens.ts")).toContain(
      `ready: () => ({ selector: 'input[type="radio"][name$="-person"]' }),`,
    );
  });

  it("close the builder's sheet by Escape, pressing its close only on a sheet still open", () => {
    const takeOff = spec.slice(
      spec.indexOf("async function takeOff("),
      spec.indexOf("async function untilTheMinuteHolds("),
    );
    expect(takeOff).not.toContain("isVisible()");
    expect(takeOff).toMatch(
      /await page\.keyboard\.press\("Escape"\);\n\s*const closed = await sheet\s*\.waitFor\(\{ state: "hidden", timeout: 5_000 \}\)/,
    );
    expect(takeOff).toContain("if (closed) return;");
    expect(takeOff).toMatch(
      /\.locator\('\[role="dialog"\]\[data-state="open"\]'\)\n\s*\.getByRole\("button", \{ name: words\.app\.build\.close, exact: true \}\)/,
    );
  });

  it("time a document's send by its last action before its page, not the place for its file", () => {
    expect(send).not.toContain("actions[0]");
    expect(send).toMatch(
      /const arrived = Date\.now\(\);[\s\S]*?action: lastActionBy\(actions, arrived\)\?\.request,/,
    );
    const actions = [{ at: 10 }, { at: 20 }, { at: 30 }];
    expect(lastActionBy(actions, 25)).toEqual({ at: 20 });
    expect(lastActionBy(actions, 30)).toEqual({ at: 30 });
    expect(lastActionBy(actions, 5)).toBeUndefined();
    expect(lastActionBy([], 5)).toBeUndefined();
  });

  it("count the 30 payslips' recipients as the people reached, not the staff they are taken from", () => {
    const staff30 = Array.from({ length: 29 }, (_, i) => `p${i}`);
    const staff300 = Array.from({ length: 299 }, (_, i) => `p${i}`);
    expect(reachedOf(inTurn(staff300, 31), 30)).toBe(30);
    expect(reachedOf(inTurn(staff300, 31), 31)).toBe(31);
    // At 30 the first gets two: 29 people for 30 payslips.
    expect(reachedOf(inTurn(staff30, 31), 30)).toBe(29);
    expect(reachedOf(inTurn(staff30, 31), 0)).toBe(0);
    expect(reachedOf([], 30)).toBe(0);
    expect(spec).toContain("const reached = reachedOf(people, went);");
    expect(spec).toMatch(
      /sent: went,\n\s*refused: refused === null \? 0 : 1,\n\s*recipients: reached,/,
    );
    expect(spec).not.toContain("recipients: staff.length");
  });

  it("pass the payroll file only as the spreadsheet, never a sign-in page a redirect brought", () => {
    expect(read("app/(app)/clock/pay/export/xlsx.ts")).toContain(
      `export const XLSX_TYPE =\n  "${PAYROLL_FILE_TYPE}";`,
    );
    const file = { status: 200, bytes: 4_096, type: PAYROLL_FILE_TYPE };
    expect(payrollFileCame(file)).toBe(true);
    expect(
      payrollFileCame({
        ...file,
        type: `${PAYROLL_FILE_TYPE}; charset=binary`,
      }),
    ).toBe(true);
    // The door's page after a redirect: a 200 with bytes, of HTML.
    expect(payrollFileCame({ ...file, type: "text/html; charset=utf-8" })).toBe(
      false,
    );
    expect(payrollFileCame({ ...file, type: "" })).toBe(false);
    expect(payrollFileCame({ ...file, bytes: 0 })).toBe(false);
    expect(payrollFileCame({ ...file, status: 403 })).toBe(false);
    expect(spec).toMatch(/"exportFile",\n\s*passes\.exportFile\(answer\),/);
    expect(passes.exportFile(file)).toBe(true);
    expect(passes.exportFile({ ...file, type: "text/html" })).toBe(false);
  });
});

describe("a business a run's writes changed (setup)", () => {
  it("is refused with what it found, and a fresh seed's is not", () => {
    expect(
      rerunRefusal({ published: false, imported: 0, payslips: 0 }),
    ).toBeNull();
    const refused = rerunRefusal({
      published: true,
      imported: 300,
      payslips: 30,
    });
    expect(refused).toContain("next week published");
    expect(refused).toContain("300 invites imported");
    expect(refused).toContain("30 test payslips");
    expect(refused).toContain("pnpm measure:seed");
    expect(
      rerunRefusal({ published: false, imported: 0, payslips: 30 }),
    ).toContain("30 test payslips");
    // Its check fails on any sign, and passes only a business as seeded.
    expect(
      untouchedCheck({ published: false, imported: 0, payslips: 0 }),
    ).toEqual({
      kind: "check",
      check: "untouched",
      ok: true,
      detail: "as the seed made it",
    });
    for (const signs of [
      { published: true, imported: 0, payslips: 0 },
      { published: false, imported: 300, payslips: 0 },
      { published: false, imported: 0, payslips: 30 },
      // Part 3b's punches, which Today, the clock and the hours read.
      { published: false, imported: 0, payslips: 0, punched: 100 },
    ]) {
      const check = untouchedCheck(signs);
      expect(check.ok, JSON.stringify(signs)).toBe(false);
      expect(check.detail).toBe(rerunRefusal(signs));
    }
    expect(
      rerunRefusal({ published: false, imported: 0, payslips: 0, punched: 3 }),
    ).toContain("3 punches since the seed");
    expect(
      untouchedCheck({ published: false, imported: 0, payslips: 0, punched: 0 })
        .ok,
    ).toBe(true);
    const setup = read("measure/setup.measure.ts");
    expect(setup).toMatch(
      /checks\.push\(\s*untouchedCheck\(\s*signs \?\? \{[^}]*punched: 0 \},?\s*\),?\s*\);/,
    );
    // Every entry clocked in after the seed's moment is a run's: the
    // seed's on the clock arrived at least a minute before it.
    expect(setup).toContain(
      ["e.clock_in > $", "{seed.anchor}::timestamptz) as punched"].join(""),
    );
    expect(read("measure/scale/shape.ts")).toContain(
      "if (arrival <= anchor - MINUTE && end > anchor)",
    );
    expect(setup).toContain("i.import_id is not null");
    expect(setup).toContain("w.schedule_published_at is not null");
    expect(setup).toContain("PAYSLIP_TITLE} %`");
    expect(WORDS.he.checks).toHaveProperty("untouched");
  });
});

describe("a write's notes", () => {
  it("keep their key and values for the page, and their English for result.json", () => {
    expect(noteOf("fewWaiting", { n: 7 })).toEqual({
      key: "fewWaiting",
      values: { n: 7 },
      text: "only 7 entries of this month were waiting on the screen",
    });
    expect(noteOf("rolledBack").values).toEqual({});
  });

  it("add the page's prefetches and syncs once, summed across a write's windows", () => {
    const one = withBackground([noteOf("perApproval")], {
      prefetch: 2,
      sync: 1,
    });
    expect(one.map((note) => note.key)).toEqual(["perApproval", "background"]);
    const two = withBackground(one, { prefetch: 3, sync: 0 });
    expect(two.filter((note) => note.key === "background")).toEqual([
      noteOf("background", { prefetches: 5, syncs: 1 }),
    ]);
    expect(withBackground(two, { prefetch: 0, sync: 0 })).toEqual(two);
  });

  it("take syncCall's own note by its key, and any other as it is", () => {
    expect(
      syncNotesOf(["Supabase was never quiet before a sync", "x"]).map(
        (note) => [note.key, note.values],
      ),
    ).toEqual([
      ["notQuietSync", {}],
      ["other", { text: "x" }],
    ]);
    // collect.ts still writes it so.
    expect(read("measure/collect.ts")).toContain(
      'notes.push("Supabase was never quiet before a sync")',
    );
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
    // Publishing's band holds for its changes too, and both bodies are judged.
    expect(band("publishChanges", "ms")).toBe(band("publish", "ms"));
    for (const write of ["publish", "publishChanges"]) {
      expect(band(write, "bodyBytes"), write).toBe(
        band("saveDraft", "bodyBytes"),
      );
    }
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

  it("names every check and every count the spec records, and every metric of its rows in the baseline, in both languages", () => {
    const spec = read("measure/writes.measure.ts");
    const checks = [
      ...new Set(
        [...spec.matchAll(/await check\(\n\s*"(\w+)",/g)].map((m) => m[1]),
      ),
    ];
    expect(checks.length).toBeGreaterThan(15);
    const counts = [...spec.matchAll(/counts: \{([^}]*)\}/g)].flatMap((m) =>
      (m[1] ?? "")
        .split(",")
        .map((part) => part.split(":")[0]?.trim() ?? "")
        .filter((key) => /^\w+$/.test(key)),
    );
    expect(new Set(counts).size).toBeGreaterThan(12);
    for (const lang of ["he", "en"] as const) {
      for (const one of checks) {
        expect(WORDS[lang].checks, `${lang} ${one}`).toHaveProperty(one ?? "");
      }
      for (const key of counts) {
        expect(WORDS[lang].counts, `${lang} ${key}`).toHaveProperty(key);
      }
      for (const metric of writeRowsOf([
        written("publish", 1, { requests: 1, waves: 1, bodyBytes: 1 }),
      ]).map((row) => row.metric)) {
        expect(WORDS[lang].summary.writeMetrics, metric).toHaveProperty(metric);
      }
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
      sentBytes: null,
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
    // The bell's kinds by their names, any other by its key.
    expect(line).toContain(
      "302 שורות בפעמון (הסידור פורסם 299, חסר עובד 3), 0 מהן לטלפון",
    );
    expect(line).toContain("קיבלו שורה 299");
    expect(line).not.toContain("!");
    expect(
      writeLine(written("publish", 2_500, { lines: { "x.new": 2 } }), "he"),
    ).toContain("(x.new 2)");
    const en = writeLine(written("publish", 2_500), "en");
    expect(en).toContain(
      "publishing next week to the whole staff: 2.5 seconds (slow, fine up to 2.0 seconds).",
    );
    expect(en).toContain("no line in the bell");
  });

  it("says a write's notes in the page's language, by their keys", () => {
    const notes = [
      noteOf("notQuiet"),
      noteOf("fewWaiting", { n: 7 }),
      noteOf("background", { prefetches: 3, syncs: 1 }),
      noteOf("other", { text: "something new" }),
    ];
    const he = writeLine(written("confirm", 900, { notes }), "he");
    expect(he).toContain("הערות: Supabase לא נרגע לפני הפעולה");
    expect(he).toContain("רק 7 רישומים של החודש חיכו לאישור במסך");
    expect(he).toContain(
      "בזמן הפעולה הדף טען מראש 3 קישורים וסנכרן את הצ'אט 1 פעמים",
    );
    expect(he).toContain("הערה מהבדיקה: something new");
    expect(he).not.toMatch(/never quiet|entries of this month/);
    const en = writeLine(written("confirm", 900, { notes }), "en");
    expect(en).toContain(
      "only 7 entries of this month were waiting on the screen",
    );
    // A note whose key the page doesn't know: its English as it was kept.
    expect(noteText({ key: "gone", values: {}, text: "as it was" }, "he")).toBe(
      "as it was",
    );
  });

  it("says a check passed, failed with its detail, or not tested and why", () => {
    const check = (over: Partial<CheckResult>): CheckResult => ({
      kind: "check",
      check: "payslipsRefused",
      ok: true,
      detail: "Too many in a minute",
      ...over,
    });
    expect(checkLine(check({}), "he")).toBe(
      "התלוש ה-31 באותה דקה נדחה, כי אפשר רק 30 בדקה: עבר",
    );
    expect(
      checkLine(check({ ok: false, detail: "the 31st was taken" }), "he"),
    ).toBe(
      "התלוש ה-31 באותה דקה נדחה, כי אפשר רק 30 בדקה: נכשל (the 31st was taken)",
    );
    expect(checkLine(check({ untested: "notInsideMinute" }), "he")).toBe(
      "התלוש ה-31 באותה דקה נדחה, כי אפשר רק 30 בדקה: לא נבדק (30 התלושים לקחו יותר מדקה, אז ה-31 לא היה בתוך הדקה)",
    );
    expect(
      checkLine(check({ check: "confirmed", untested: "noneWaiting" }), "en"),
    ).toContain("not tested (no entry of this month was waiting");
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
        work("approvals", {
          done: 20,
          taps: 20,
          ms: 30_000,
          whole: 600,
          minutes: 15,
          capPerMinute: null,
          extra: { days: 14 },
        }),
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
    // The whole task's taps, its minutes at this pace, and the cap's own
    // minutes apart.
    expect(lines[0]).toBe(
      "תלושי שכר, אחד לכל אדם, ממסך השליחה: 5 ב-25 לחיצות ו-50.0 שניות. בעסק הזה 299 תלושים הם לפחות 1,495 לחיצות וכ-49.8 דקות בקצב הזה. ובכל מקרה לא פחות מ-10.0 דקות, כי אפשר רק 30 בדקה.",
    );
    // What the approvals' whole is: what waits, from how many days.
    expect(lines[1]).toBe(
      "אישור שעות ב„שעות הצוות”: 20 ב-20 לחיצות ו-30.0 שניות. בעסק הזה 600 אישורים (כל מה שמחכה לאישור, מ-14 הימים האחרונים) הם לפחות 600 לחיצות וכ-15.0 דקות בקצב הזה.",
    );
    expect(lines[2]).toContain(
      "אחרי ההעתקה והמילוי עוד 12 משמרות חסרות עובד (30 מקומות פנויים)",
    );
    expect(lines[3]).toBe(
      "שיבוץ אנשים במחלקות, מתג לכל אחד: לא נמדד (No switch was pressed).",
    );
    expect(lines[4]).toContain("כלומר 602 כשכל 301 האנשים");
    expect(lines[4]).toContain("מול 300 לכל האתר");
    expect(workLines(result, "en")[0]).toContain(
      "are at least 1,495 taps and about 49.8 minutes at this pace. And never under 10.0 minutes, since only 30 a minute may go.",
    );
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
          sentBytes: 300 * PAYSLIP_BYTES,
          counts: { files: 300 },
        }),
      ],
    } as unknown as Result;
    const lines = costLines(result, "he");
    // What a full space means: no document goes, and nothing makes room.
    expect(lines[0]).toBe(
      "תלושים של 150KB לכל אחד מהצוות הם כ-43.8MB בחודש: מקום של 50MB למסמכים מתמלא תוך כ-1.1 חודשים, ושל 200MB תוך כ-4.6. אחרי זה העסק לא יכול לשלוח אף מסמך, גם לא תלוש או נוהל, ושום מסמך לא נמחק לבד כדי לפנות מקום.",
    );
    expect(lines[1]).toContain("מקום של 100MB לקבצים מחזיק כ-17.1 ימים");
    // And that the run kept its own rows small to go on.
    expect(lines[2]).toBe(
      "בהרצה הזאת עלו בפועל 300 קבצים של אוקטובר 2026, 43.9MB בסך הכול. במסד הם נשארו בגודל של הדוגמה: אילו נספרו ב-150KB, מקום המסמכים היה מתמלא, וההרצה לא הייתה יכולה לשלוח אחריהם אף מסמך.",
    );
    expect(
      costLines({ meta: null, writes: [] } as unknown as Result, "en"),
    ).toEqual([]);
  });
});

describe("after the second review", () => {
  const spec = read("measure/writes.measure.ts");
  const between = (from: string, to: string) =>
    spec.slice(spec.indexOf(from), spec.indexOf(to, spec.indexOf(from)));

  it("fail a people's-work slice that writes once it threw, its line kept first, and only say why when it had nothing to do", () => {
    expect(sliceError(new NothingToDo("No switch was left off"))).toEqual({
      why: "No switch was left off",
      failed: null,
    });
    // A send refused: the screen never goes to the document's page.
    const refused = new Error(
      "page.waitForURL: Timeout 120000ms exceeded.\n=== logs ===\nwaiting for navigation",
    );
    expect(sliceError(refused)).toEqual({
      why: "page.waitForURL: Timeout 120000ms exceeded.",
      failed: "page.waitForURL: Timeout 120000ms exceeded.",
    });
    expect(sliceError("closed")).toEqual({ why: "closed", failed: "closed" });
    const payslips = between('begin("payslipsUi")', "const execFileAsync");
    const departments = between(
      'begin("departments")',
      "test(\"last month's payroll file",
    );
    for (const [name, slice] of [
      ["payslipsUi", payslips],
      ["departments", departments],
    ] as const) {
      expect(slice, name).toContain("({ why, failed } = sliceError(error));");
      // Failed after its line, so the page still says why.
      expect(slice, name).toMatch(
        /await record\(testInfo, \{\n\s*kind: "work",[\s\S]*?\n {2}\}\);\n[\s\S]*?\n {2}expect\(failed, "[^"]+"\)\.toBeNull\(\);\n\}\);\n/,
      );
    }
    // Nothing to do is said, never failed: no department, no switch off.
    expect(departments).toContain(
      'throw new NothingToDo("The business has no department")',
    );
    expect(departments).toContain(
      'throw new NothingToDo("No switch was left off")',
    );
    // Building a week saves nothing: it still only says why.
    const building = between('begin("building")', 'begin("publish")');
    expect(building).not.toContain("failed");
  });

  it("say only what the writes check and how each is timed, and that the app has no mail sender", () => {
    const he = WORDS.he.summary.writesIntro;
    const en = WORDS.en.summary.writesIntro;
    expect(he).not.toMatch(/מייל לא נשלח|רצה פעם אחת/);
    expect(he).toContain("לאפליקציה אין שולח מיילים");
    expect(he).toContain("לכל פעולה הזמן שלה");
    expect(en).not.toMatch(/no email sent|runs once/);
    expect(en).toContain("the app has no mail sender");
    expect(en).toContain("Each write's time is its own");
    // Nothing in the run reads a mailbox.
    expect(spec).not.toMatch(/mailpit|inbucket|mailbox/i);
  });

  it("count a write's push deliveries since it began, as its lines and its SMS codes", () => {
    expect(spec).toMatch(
      /from public\.push_deliveries d\n\s*join public\.notifications n on n\.id = d\.notification_id\n\s*where n\.business_id = \$\{business\}\n\s*and d\.created_at >= \$\{since\}::timestamptz\) as deliveries,/,
    );
    expect(spec).toMatch(
      /from dev\.sms_codes c\n\s*where c\.created_at >= \$\{since\}::timestamptz\) as sms/,
    );
  });

  it("read the shifts still short from the week on the screen, never the running week's badge beside it", () => {
    const words = appWords();
    const gaps = words.app.build.gaps;
    const next = words.app.shifts.week.next;
    // As Segmented draws a week's button: its label, the count, and the
    // count's words as hidden text, the running week first.
    const running = { pressed: false, text: "השבוע5, 5 משמרות חסרות עובד" };
    expect(
      shortOnScreen(gaps, [
        running,
        { pressed: true, text: `${next}12, 12 משמרות חסרות עובד` },
      ]),
    ).toBe(12);
    expect(
      shortOnScreen(gaps, [
        running,
        { pressed: true, text: `${next}1, משמרת אחת חסרה עובד` },
      ]),
    ).toBe(1);
    // No badge at 0, and no switch at all: none short.
    expect(shortOnScreen(gaps, [running, { pressed: true, text: next }])).toBe(
      0,
    );
    expect(shortOnScreen(gaps, [])).toBe(0);
    const building = between('begin("building")', 'begin("publish")');
    expect(building).toContain("short = shortOnScreen(build.gaps, weeks);");
    expect(building).not.toContain("pluralCount(build.gaps");
    expect(building).toMatch(
      /\.filter\(\{ has: page\.locator\("legend", \{ hasText: build\.pickWeek \}\) \}\)\n\s*\.locator\("button\[aria-pressed\]"\)/,
    );
    // The switch is the builder's Segmented under "בחירת שבוע", its
    // translator over app.build (fix F8).
    const builder = read("app/(app)/schedule/build/schedule-builder.tsx");
    expect(builder).toContain('const t = useTranslations("app.build");');
    expect(builder).toContain('label={t("pickWeek")}');
    const segmented = read("packages/ui/segmented.tsx");
    expect(segmented).toContain('<legend className="sr-only">{label}</legend>');
    expect(segmented).toContain("aria-pressed={selected}");
    expect(segmented).toContain(
      '<span className="sr-only">, {counted.label}</span>',
    );
  });

  it("pass each write's check only on what it should have written, and give each check its own", () => {
    expect(passes.payslipsSent({ sent: 30, lines: 30, refused: true })).toBe(
      true,
    );
    expect(passes.payslipsSent({ sent: 30, lines: 31, refused: false })).toBe(
      true,
    );
    expect(passes.payslipsSent({ sent: 28, lines: 28, refused: true })).toBe(
      false,
    );
    expect(passes.payslipsSent({ sent: 30, lines: 29, refused: true })).toBe(
      false,
    );
    expect(passes.payslipsSent({ sent: 30, lines: 30, refused: false })).toBe(
      false,
    );
    expect(passes.payslipsRefused("Too many in a minute")).toBe(true);
    expect(passes.payslipsRefused("Only to people on the staff")).toBe(false);
    expect(passes.payslipsRefused(null)).toBe(false);
    expect(passes.confirmed({ confirmed: 20, pressed: 20 })).toBe(true);
    expect(passes.confirmed({ confirmed: 19, pressed: 20 })).toBe(false);
    expect(passes.confirmed({ confirmed: undefined, pressed: 20 })).toBe(false);
    expect(passes.saved(0)).toBe(true);
    expect(passes.saved(1)).toBe(false);
    expect(passes.saved(undefined)).toBe(false);
    expect(passes.publishDbLines({ lines: [299, 299, 299], told: 299 })).toBe(
      true,
    );
    expect(passes.publishDbLines({ lines: [299, 298, 299], told: 299 })).toBe(
      false,
    );
    expect(passes.publishDbLines({ lines: [299, 299], told: 299 })).toBe(false);
    const published = { lines: 299, told: 299, mismatched: 0, accountant: 0 };
    expect(passes.publishedLines(published)).toBe(true);
    expect(passes.publishedLines({ ...published, lines: 298 })).toBe(false);
    expect(passes.publishedLines({ ...published, mismatched: 1 })).toBe(false);
    expect(passes.publishedLines({ ...published, accountant: 1 })).toBe(false);
    expect(passes.publishedLines({ ...published, accountant: undefined })).toBe(
      false,
    );
    expect(passes.changedLines(toldOnly(["a", "b"], ["a", "b"]))).toBe(true);
    expect(passes.changedLines(toldOnly(["a"], ["a", "b"]))).toBe(false);
    expect(passes.changedLines(toldOnly(["a", "x"], ["a"]))).toBe(false);
    const messages = {
      alone: [299, 299],
      each: 299,
      rounds: [300, 300],
      staff: 300,
    };
    expect(passes.messageLines(messages)).toBe(true);
    expect(passes.messageLines({ ...messages, alone: [299, 298] })).toBe(false);
    expect(passes.messageLines({ ...messages, rounds: [300, 299] })).toBe(
      false,
    );
    expect(passes.noDeadlock({ deadlocks: 0, sent: 25, senders: 5 })).toBe(
      true,
    );
    expect(passes.noDeadlock({ deadlocks: 1, sent: 25, senders: 5 })).toBe(
      false,
    );
    expect(passes.noDeadlock({ deadlocks: 0, sent: 24, senders: 5 })).toBe(
      false,
    );
    const list = { role: "worker", items: 20, told: 285, workers: 285 };
    expect(passes.listPeople(list)).toBe(true);
    expect(passes.listPeople({ ...list, role: "manager" })).toBe(false);
    expect(passes.listPeople({ ...list, role: undefined })).toBe(false);
    expect(passes.listPeople({ ...list, items: 19 })).toBe(false);
    expect(passes.listPeople({ ...list, told: 284 })).toBe(false);
    expect(passes.listPeople({ ...list, told: 0, workers: 0 })).toBe(false);
    expect(passes.imported({ made: 300, waiting: 400, before: 100 })).toBe(
      true,
    );
    expect(passes.imported({ made: 299, waiting: 399, before: 100 })).toBe(
      false,
    );
    expect(passes.imported({ made: 300, waiting: 300, before: 100 })).toBe(
      false,
    );
    const undone = {
      status: 200,
      cancelled: 300,
      made: 300,
      waiting: 100,
      before: 100,
    };
    expect(passes.importUndone(undone)).toBe(true);
    expect(passes.importUndone({ ...undone, status: undefined })).toBe(false);
    expect(passes.importUndone({ ...undone, status: 500 })).toBe(false);
    expect(passes.importUndone({ ...undone, cancelled: 299 })).toBe(false);
    expect(passes.importUndone({ ...undone, waiting: 400 })).toBe(false);
    const everyone = { recipients: 299, lines: 299, everyone: 299 };
    expect(passes.documentRecipients(everyone)).toBe(true);
    expect(passes.documentRecipients({ ...everyone, recipients: 298 })).toBe(
      false,
    );
    expect(
      passes.documentRecipients({ ...everyone, recipients: undefined }),
    ).toBe(false);
    expect(passes.documentRecipients({ ...everyone, lines: 0 })).toBe(false);
    expect(passes.uploaded({ up: 300, files: 300 })).toBe(true);
    expect(passes.uploaded({ up: 299, files: 300 })).toBe(false);
    expect(passes.uploaded({ up: 0, files: 0 })).toBe(false);
    expect(passes.zipComplete({ status: 200, entries: 301, files: 300 })).toBe(
      true,
    );
    expect(passes.zipComplete({ status: 200, entries: 300, files: 300 })).toBe(
      false,
    );
    expect(passes.zipComplete({ status: 200, entries: null, files: 0 })).toBe(
      false,
    );
    expect(passes.zipComplete({ status: 500, entries: 301, files: 300 })).toBe(
      false,
    );
    // Each check in the spec is given the one of its name, and every one is used.
    const used = [...spec.matchAll(/await check\(\n\s*"(\w+)",\n\s*(\S+)/g)];
    expect(used.length).toBeGreaterThan(15);
    for (const [, name, ok] of used) {
      expect(ok, name).toMatch(new RegExp(`^passes\\.${name}\\(`));
    }
    expect(new Set(used.map((m) => m[1]))).toEqual(
      new Set(Object.keys(passes)),
    );
  });

  it("count the ZIP's entries from its end record as StoredZip writes it, the month's files and the list beside them", () => {
    // An archive laid out as StoredZip lays one out: its files stored
    // (one PDF carrying the end record's signature), its directory, then
    // the 22-byte end record with no comment, its total at offset 10.
    const pdf = Uint8Array.from([
      ...Buffer.from("%PDF-1.4 "),
      0x50,
      0x4b,
      0x05,
      0x06,
      0,
      0,
      0,
      0,
      9,
      0,
      9,
      0,
      ...new Array(30).fill(0x30),
    ]);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(301, 8);
    end.writeUInt16LE(301, 10);
    const zip = Uint8Array.from([
      ...new Array(70_000).fill(0x41),
      ...pdf,
      ...Buffer.from("PK the directory"),
      ...end,
    ]);
    expect(zipEntriesOf(zip)).toBe(301);
    // The page brings back the last 64 KiB alone.
    expect(zipEntriesOf(zip.slice(zip.length - 65_536))).toBe(301);
    // Cut before the real record, the one inside the PDF is what is left.
    expect(zipEntriesOf(zip.slice(0, zip.length - 22))).toBe(9);
    expect(zipFilesOf(301)).toBe(300);
    // Not a ZIP (a sign-in page after a redirect): no entries, no files.
    expect(
      zipEntriesOf(Uint8Array.from(Buffer.from("<html></html>"))),
    ).toBeNull();
    expect(zipEntriesOf(new Uint8Array(0))).toBeNull();
    expect(zipFilesOf(null)).toBe(0);
    expect(zipFilesOf(0)).toBe(0);
    // StoredZip's end record as this reads it, and the route's one entry
    // after the files: the list of the documents.
    const stored = read("app/document-files/download/stored-zip.ts");
    expect(stored).toContain("const end = Buffer.alloc(22);");
    expect(stored).toContain("end.writeUInt32LE(END_OF_DIRECTORY, 0);");
    expect(stored).toContain("const END_OF_DIRECTORY = 0x06054b50;");
    expect(stored).toContain("end.writeUInt16LE(this.#count, 10);");
    expect(stored).toContain("end.writeUInt16LE(0, 20); // no comment");
    const route = read("app/document-files/download/route.ts");
    expect([...route.matchAll(/zip\.entry\(/g)]).toHaveLength(2);
    expect(route).toContain("yield* zip.entry(entry, file.data);");
    expect(route).toContain(
      'yield* zip.entry(downloadListName(t("download.list")), csvOf(rows));',
    );
    // The spec reads it in Node, from the tail the page brought back: the
    // Uint8Array itself, one base64 string through Playwright, never
    // 65,536 numbers serialised one by one inside the ZIP's time.
    const zipTest = spec.slice(spec.indexOf('begin("zip");'));
    expect(zipTest).toMatch(/bytes: total,\n\s*tail,\n\s*\};/);
    expect(zipTest).not.toContain("Array.from(tail)");
    expect(zipTest).toContain(
      "const entries = zipEntriesOf(Uint8Array.from(answer.tail));",
    );
    expect(zipTest).toContain("files: zipFilesOf(entries),");
  });

  it("hand Storage the files it wrote, by bucket and name, before their rows go, and without it warn and go on", async () => {
    const uploaded = [
      {
        bucket: "documents",
        name: `${PREFIX}-0000-4000-b000-000000000300/a.pdf`,
      },
      {
        bucket: "chat-files",
        name: `${PREFIX}-0000-4000-b000-000000000007/b.webp`,
      },
    ];
    /** A transaction that answers the clean's steps by their SQL, and keeps their order. */
    const tx = (steps: string[]) =>
      ({
        unsafe: async (text: string) => {
          const step = /select o\.bucket_id as bucket, o\.name/.test(text)
            ? "uploaded"
            : /delete from storage\.objects/.test(text)
              ? "objects"
              : /select checks\.problem/.test(text)
                ? "left"
                : "other";
          steps.push(step);
          return step === "uploaded" ? uploaded : [];
        },
      }) as unknown as postgres.TransactionSql;
    const steps: string[] = [];
    const given: { bucket: string; name: string }[] = [];
    await removeScaleBusiness(tx(steps), {
      storage: async (objects) => {
        steps.push("storage");
        given.push(...objects);
      },
    });
    expect(given).toEqual(uploaded);
    expect(steps.indexOf("uploaded")).toBeLessThan(steps.indexOf("storage"));
    expect(steps.indexOf("storage")).toBeLessThan(steps.indexOf("objects"));
    expect(steps.at(-1)).toBe("left");
    // Without the key: the rows go by SQL, and it says the bytes stay.
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const bare: string[] = [];
      await expect(removeScaleBusiness(tx(bare))).resolves.toBeUndefined();
      expect(bare).toContain("objects");
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0]?.[0])).toMatch(
        /^2 files Storage wrote are removed by their rows alone: .*SUPABASE_SECRET_KEY/,
      );
    } finally {
      warn.mockRestore();
    }
  });

  it("time the message from its screen by the send's own action, never the screen's mark-read before it", () => {
    const markRead = { body: '["c-1","2026-11-29T10:00:00.000Z"]' };
    const send = {
      body: '[{"draft":"d","words":"בדיקה מהמסך r1","conversation":"c-1"}]',
    };
    const bodyOf = (one: { body: string }) => one.body;
    expect(actionCarrying([markRead, send], bodyOf, "בדיקה מהמסך r1")).toBe(
      send,
    );
    expect(
      actionCarrying([markRead], bodyOf, "בדיקה מהמסך r1"),
    ).toBeUndefined();
    // Without a text, the first, as every other write takes its own.
    expect(actionCarrying([markRead, send], bodyOf)).toBe(markRead);
    expect(spec).toMatch(
      /actionGone\(\n\s*actions,\n\s*"messageUi",\n\s*workerFindings,\n\s*30_000,\n\s*text,\n\s*\);/,
    );
    expect(spec).toMatch(
      /async function actionGone[\s\S]*?actionCarrying\(\n\s*sent,\n\s*\(one\) => one\.request\.postDataBuffer\(\)\?\.toString\("utf8"\) \?\? "",\n\s*carrying,\n\s*\);/,
    );
  });

  it("say the upload's bytes as put up, never as an answer, and no list's people of its own", () => {
    const upload = written("upload", 30_000, {
      sentBytes: 300 * PAYSLIP_BYTES,
      counts: { files: 300 },
    });
    expect(writeLine(upload, "he")).toContain("עלו 43.9MB בסך הכול");
    expect(writeLine(upload, "he")).not.toContain("התשובה");
    expect(writeLine(upload, "en")).toContain("43.9 MB put up in all");
    expect(spec).toMatch(
      /write: "upload",[\s\S]*?sentBytes: up \* bytes\.length,/,
    );
    expect(spec).not.toMatch(/answerBytes: up \*/);
    const list = between('begin("list")', 'test("inviting a list of 300');
    expect(list).toMatch(/counts: \{\n\s*told: list\?\.told \?\? 0,/);
    expect(list).not.toMatch(/counts: \{[^}]*people:/);
  });
});
