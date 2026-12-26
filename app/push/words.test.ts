import type {
  NotificationEntry,
  NotificationLine,
} from "@domain/notifications";
import { describe, expect, it, vi } from "vitest";
import he from "@/messages/he.json";

vi.mock("server-only", () => ({}));

const { pushNotice, pushWords } = await import("./words");
const { baseWording } = await import("@/app/(app)/wording");

const words = he.app.notifications.kinds.chat;

const entry = (line: NotificationLine, settled = false): NotificationEntry => ({
  id: "0a000000-0000-4000-a000-000000000001",
  at: "2026-11-11T08:10:00.000Z",
  read: false,
  settled,
  actor: { kind: "member", name: "שירן הדגמה" },
  group: "chat",
  href: "/chat/0b000000-0000-4000-a000-000000000002",
  line,
});

const say = (line: NotificationLine, settled = false) =>
  pushWords(entry(line, settled), baseWording, "Asia/Jerusalem");

// What a chat's lines say on a phone (chat C1 and C3): who and where, and that
// an announcement waits for "קראתי", never a word of any message, since the
// lines hold none and a lock screen is seen by whoever is near the phone.
describe("a chat's words on the phone", () => {
  const from = { kind: "member", name: "שירן הדגמה" } as const;

  it("names an announcement and its group, and asks for the confirmation", () => {
    expect(
      say({ kind: "chat.announcement", from, chat: { kind: "team" } }),
    ).toEqual({
      title: words.announcement.title,
      body: words.announcement.bodyTeam,
    });
    expect(
      say({
        kind: "chat.announcement",
        from,
        chat: { kind: "department", name: "מטבח" },
      }),
    ).toEqual({
      title: words.announcement.title,
      body: words.announcement.body.replace("{group}", "מטבח"),
    });
    expect(say({ kind: "chat.announcement", from, chat: null }).body).toBe(
      words.announcement.bodyPlain,
    );
  });

  it("says once it was settled that it no longer waits", () => {
    expect(
      say({ kind: "chat.announcement", from, chat: { kind: "team" } }, true)
        .body,
    ).toBe(words.announcement.settledNote);
  });

  it("names who wrote and how many wait in a private chat and a group", () => {
    const direct = say({ kind: "chat.direct", from, count: 3 });
    expect(direct.title).toBe("שירן הדגמה");
    expect(direct.body).toContain("3");
    const group = say({
      kind: "chat.group",
      from,
      count: 1,
      chat: { kind: "team" },
    });
    expect(group.title).toBe(words.group.titleTeam);
    expect(group.body).toContain("שירן הדגמה");
  });
});

// What a document's lines say on a phone (chat C6): who sent it, and that it
// waits for "קראתי", never its category, title or file, even when the line
// was read with its category (only the inbox looks one up).
describe("a document's words on the phone", () => {
  const documents = he.app.notifications.kinds.documents;
  const categories = Object.values(he.app.chat.documents.categories);
  const from = { kind: "member", name: "נועה הדגמה" } as const;

  const never = (said: { title: string; body?: string }) => {
    for (const category of categories) {
      expect(said.title).not.toContain(category);
      expect(said.body ?? "").not.toContain(category);
    }
  };

  it("names who sent one to the business, and nothing of what it is", () => {
    const said = say({
      kind: "documents.received",
      from,
      category: "sick_note",
    });
    expect(said).toEqual({
      title: documents.received.title.replace("{name}", "נועה הדגמה"),
    });
    never(said);
    expect(
      say({ kind: "documents.received", from, category: null }, true).body,
    ).toBe(documents.received.settledNote);
  });

  it("says one came from the business, and asks for the confirmation", () => {
    for (const category of ["payslip", "procedure", "contract"] as const) {
      const sent = say({ kind: "documents.sent", from, category });
      expect(sent).toEqual({ title: documents.sent.title });
      never(sent);
      const asks = say({ kind: "documents.to_confirm", from, category });
      expect(asks).toEqual({
        title: documents.to_confirm.title,
        body: documents.to_confirm.body,
      });
      never(asks);
    }
    expect(
      say({ kind: "documents.to_confirm", from, category: null }, true).body,
    ).toBe(documents.to_confirm.settledNote);
  });
});

// With details kept off the lock screen (notifications part 3), a line says
// its group alone: no name, no shift, no time, and no body.
describe("a line with details kept off the lock screen", () => {
  const hidden = he.app.notifications.push.notice.hidden;
  const from = { kind: "member", name: "שירן הדגמה" } as const;
  const shift = {
    day: "2026-11-17",
    name: "ערב",
    start: "16:00",
    end: "23:00",
  };

  it("says its group alone", () => {
    const notice = pushNotice(
      {
        ...entry({ kind: "swap.offered", shift, from }),
        group: "swaps",
      },
      baseWording,
      "Asia/Jerusalem",
      { previews: false },
    );
    expect(notice.title).toBe(hidden.swaps);
    expect(notice.body).toBeUndefined();
    expect(JSON.stringify(notice)).not.toContain("שירן");
    expect(JSON.stringify(notice)).not.toContain("16:00");
    expect(notice.url).toBe(
      "/notifications/open/0a000000-0000-4000-a000-000000000001",
    );
  });

  it("says only that something is new for a line with no group", () => {
    const notice = pushNotice(
      { ...entry({ kind: "pay.wage_set", since: "2026-11-01" }), group: null },
      baseWording,
      "Asia/Jerusalem",
      { previews: false, again: true },
    );
    expect(notice).toMatchObject({ title: hidden.other, silent: true });
    expect(notice.body).toBeUndefined();
  });

  it("shows the line itself by default", () => {
    const notice = pushNotice(
      entry({ kind: "chat.direct", from, count: 2 }),
      baseWording,
      "Asia/Jerusalem",
    );
    expect(notice.title).toBe("שירן הדגמה");
    expect(notice.silent).toBeUndefined();
  });
});

// What the reminders say on a phone (notifications part 4): what they ask for
// and by when, on the business's clock, from what the line holds (a week, a
// moment, a count). Never who hasn't sent availability: the count alone.
describe("the reminders' words on the phone", () => {
  const kinds = he.app.notifications.kinds;
  const ltr = (text: string) => `⁦${text}⁩`;
  // Wednesday 25 November 2026 at 18:00 in Israel, for the week of 29.11.
  const dueAt = "2026-11-25T16:00:00.000Z";
  const reminder = (line: NotificationLine, settled = false) =>
    pushWords(
      { ...entry(line, settled), actor: { kind: "unknown" } },
      baseWording,
      "Asia/Jerusalem",
    );

  it("asks for next week's availability, and says by when", () => {
    expect(
      reminder({ kind: "availability.due", startsOn: "2026-11-29", dueAt }),
    ).toEqual({
      title: "תזכורת לשלוח זמינות לשבוע של 29.11",
      body: `עוד לא נשלחה. אפשר לשלוח עד יום רביעי בשעה ${ltr("18:00")}`,
    });
    // Without its moment it still asks; once sent, it says nothing waits.
    expect(
      reminder({
        kind: "availability.due",
        startsOn: "2026-11-29",
        dueAt: null,
      }),
    ).toEqual({ title: "תזכורת לשלוח זמינות לשבוע של 29.11" });
    expect(
      reminder(
        { kind: "availability.due", startsOn: "2026-11-29", dueAt },
        true,
      ),
    ).toEqual({ title: "הזמינות לשבוע של 29.11 כבר לא מחכה לך" });
  });

  it("tells managers how many haven't sent it, never who", () => {
    const missing = (count: number, settled = false) =>
      reminder(
        {
          kind: "availability.missing",
          startsOn: "2026-11-29",
          dueAt,
          missing: count,
        },
        settled,
      );
    expect(missing(3)).toEqual({
      title: "חסרות 3 תשובות בזמינות לשבוע של 29.11",
      body: `המועד היה יום רביעי בשעה ${ltr("18:00")}. בזמינות הצוות רואים מי עוד לא שלח`,
    });
    expect(missing(1).title).toBe("חסרה תשובה אחת בזמינות לשבוע של 29.11");
    expect(missing(0).title).toBe("הגיע המועד לזמינות לשבוע של 29.11");
    expect(missing(3, true)).toEqual({
      title: "הזמינות לשבוע של 29.11 כבר לא מחכה לך",
    });
  });

  it("says which event of the calendar is coming, and when", () => {
    const coming = (at: string | null, settled = false) =>
      reminder(
        {
          kind: "calendar.reminder",
          title: "ספירת מלאי",
          on: "2026-12-27",
          at,
        },
        settled,
      );
    expect(coming("10:00")).toEqual({
      title: "תזכורת: ספירת מלאי",
      body: `יום ראשון, ${ltr("27.12")}, בשעה ${ltr("10:00")}`,
    });
    expect(coming(null).body).toBe(`יום ראשון, ${ltr("27.12")}, כל היום`);
    expect(coming("10:00", true)).toEqual({
      title: "ספירת מלאי: האירוע השתנה או נמחק",
    });
    // One that repeats is cancelled for good, not on that day alone.
    const event = { title: "ספירת מלאי", on: "2026-12-27", at: null } as const;
    expect(
      reminder({ kind: "calendar.cancelled", ...event, repeats: "weekly" }),
    ).toEqual({
      title: "האירוע בוטל ולא יחזור: ספירת מלאי",
      body: `יום ראשון, ${ltr("27.12")}, כל היום\nכל שבוע`,
    });
    expect(reminder({ kind: "calendar.cancelled", ...event }).title).toBe(
      "האירוע בוטל: ספירת מלאי",
    );
  });

  it("reminds someone to clock out, by their shift's end or their arrival", () => {
    const since = "2026-11-25T05:55:00.000Z";
    expect(
      reminder({
        kind: "clock.open",
        since,
        shiftEnd: "2026-11-25T14:00:00.000Z",
      }),
    ).toEqual({
      title: kinds.clock.open.title,
      body: `המשמרת נגמרה ב-${ltr("16:00")}, ועוד לא נרשמה יציאה`,
    });
    expect(reminder({ kind: "clock.open", since, shiftEnd: null })).toEqual({
      title: kinds.clock.open.title,
      body: `נרשמה כניסה ביום רביעי ב-${ltr("07:55")}, ועוד לא נרשמה יציאה`,
    });
    expect(
      reminder({ kind: "clock.open", since: null, shiftEnd: null }).body,
    ).toBe(kinds.clock.open.plain);
    expect(
      reminder({ kind: "clock.open", since, shiftEnd: null }, true),
    ).toEqual({ title: kinds.clock.open.settledTitle });
  });

  it("names whose shift is open too long, or says it is the reader's own", () => {
    const since = "2026-11-24T06:00:00.000Z";
    const person = { kind: "member", name: "יואב לוי" } as const;
    expect(
      reminder({ kind: "clock.overdue", person, since, mine: false }),
    ).toEqual({
      title: "משמרת פתוחה יותר מ-24 שעות: יואב לוי",
      body: `כניסה ביום שלישי ב-${ltr("08:00")}, בלי יציאה\n${kinds.clock.overdue.note}`,
    });
    const mine = reminder({ kind: "clock.overdue", person, since, mine: true });
    expect(mine.title).toBe(kinds.clock.overdue.titleMine);
    expect(JSON.stringify(mine)).not.toContain("יואב");
    // Corrected: it says so, and asks for nothing.
    expect(
      reminder({ kind: "clock.overdue", person, since, mine: false }, true),
    ).toEqual({
      title: "המשמרת של יואב לוי תוקנה",
      body: `כניסה ביום שלישי ב-${ltr("08:00")}, בלי יציאה`,
    });
    expect(
      reminder(
        { kind: "clock.overdue", person, since: null, mine: true },
        true,
      ),
    ).toEqual({ title: kinds.clock.overdue.settledTitleMine });
  });

  it("say only their group with details kept off the lock screen", () => {
    const hidden = he.app.notifications.push.notice.hidden;
    const notice = pushNotice(
      {
        ...entry({
          kind: "clock.open",
          since: "2026-11-25T05:55:00.000Z",
          shiftEnd: null,
        }),
        group: "clock",
      },
      baseWording,
      "Asia/Jerusalem",
      { previews: false },
    );
    expect(notice.title).toBe(hidden.clock);
    expect(notice.body).toBeUndefined();
    expect(JSON.stringify(notice)).not.toContain("07:55");
  });
});

// Pay access given to the reader alone (payroll P3): who gave it is said only
// when it was the ConceptApp team, from the console, so nobody reads a
// stranger's grant as a colleague's. The owner's own needs no name.
describe("pay access's words on the phone", () => {
  const pay = he.app.notifications.kinds.access.pay_granted;
  const granted = (
    actor: NotificationEntry["actor"],
    settled = false,
  ): NotificationEntry => ({
    ...entry({ kind: "access.pay_granted" }, settled),
    actor,
    group: null,
    href: "/clock/pay",
  });

  it("says the ConceptApp team gave it from the console", () => {
    expect(
      pushWords(granted({ kind: "team" }), baseWording, "Asia/Jerusalem"),
    ).toEqual({ title: pay.title, body: `${pay.byTeam}\n${pay.note}` });
    expect(pay.byTeam).toContain("ConceptApp");
  });

  it("names nobody when the owner gave it", () => {
    for (const actor of [
      { kind: "member", name: "אורי הדגמה" },
      { kind: "former" },
      { kind: "unknown" },
    ] as const) {
      expect(pushWords(granted(actor), baseWording, "Asia/Jerusalem")).toEqual({
        title: pay.title,
        body: pay.note,
      });
    }
  });

  it("says once it was taken back, and nothing about who", () => {
    expect(
      pushWords(granted({ kind: "team" }, true), baseWording, "Asia/Jerusalem"),
    ).toEqual({ title: pay.settledTitle });
  });
});

// Shifts freed by a team change (Orel, 14 November 2026): the schedule's
// builders hear how many of a week's shifts still to start lack someone,
// never who left (they are nameless to the team by then), and that it no
// longer waits once the week is published again or nothing is left.
describe("the freed shifts' words on the phone", () => {
  const unfilled = he.app.notifications.kinds.schedule.unfilled;
  // The line is written on Wednesday 11.11 (`entry`'s moment), about the
  // week of Sunday 15.11, unless it says otherwise.
  const freed = (count: number, settled = false, at?: string) =>
    pushWords(
      {
        ...entry({ kind: "schedule.unfilled", startsOn: "2026-11-15", count }),
        ...(at ? { at } : {}),
        settled,
        actor: { kind: "member", name: "אורי הדגמה" },
        group: "approvals",
        href: "/schedule",
      },
      baseWording,
      "Asia/Jerusalem",
    );

  it("says how many in which week, and why", () => {
    expect(freed(2)).toEqual({
      title: "2 משמרות בשבוע של 15.11 חסרות עובד",
      body: "הן התפנו בשינוי בצוות",
    });
    expect(freed(1)).toEqual({
      title: "משמרת אחת בשבוע של 15.11 חסרה עובד",
      body: "היא התפנתה בשינוי בצוות",
    });
    expect(freed(0).title).toBe("בשבוע של 15.11 התפנו משמרות בסידור");
  });

  // The running-week plan's R4: the line opens this week's builder, where
  // the shifts are filled.
  it("says a week already under way is filled in this week's schedule", () => {
    // Sunday 15.11 at 09:00 in Israel: the week has begun.
    expect(freed(1, false, "2026-11-15T07:00:00.000Z").body).toBe(
      "אפשר למלא אותה בסידור של השבוע",
    );
    expect(freed(3, false, "2026-11-15T07:00:00.000Z")).toEqual({
      title: "3 משמרות בשבוע של 15.11 חסרות עובד",
      body: "אפשר למלא אותן בסידור של השבוע",
    });
    expect(unfilled.begun).not.toContain("ישירות");
    // Saturday night 14.11, 23:30 in Israel: not yet.
    expect(freed(1, false, "2026-11-14T21:30:00.000Z").body).toBe(
      "היא התפנתה בשינוי בצוות",
    );
    // Settled, it says only that it no longer waits.
    expect(freed(1, true, "2026-11-15T07:00:00.000Z")).toEqual({
      title: "המשמרת בשבוע של 15.11 כבר לא מחכה לך",
    });
  });

  it("names nobody: not who left, not who took them off", () => {
    const words = JSON.stringify(freed(3));
    expect(words).not.toContain("אורי");
  });

  it("says once settled that it no longer waits", () => {
    expect(freed(2, true)).toEqual({
      title: "המשמרות בשבוע של 15.11 כבר לא מחכות לך",
    });
    expect(freed(1, true)).toEqual({
      title: "המשמרת בשבוע של 15.11 כבר לא מחכה לך",
    });
  });
});

// A request open again (Orel, 15 November 2026): whoever took the shift left
// the team or the staff before a manager approved. The one who asked hears it
// is open again and still theirs, and never who took it.
describe("a request open again, on the phone", () => {
  const reopened = he.app.notifications.kinds.swap.reopened;
  const shift = {
    day: "2026-11-26",
    name: "ערב",
    start: "16:00",
    end: "23:00",
  };
  const again = (withShift: boolean) =>
    pushWords(
      {
        ...entry({
          kind: "swap.reopened",
          shift: withShift ? shift : null,
        }),
        actor: { kind: "member", name: "אורי הדגמה" },
        group: "swaps",
        href: "/schedule/shifts",
      },
      baseWording,
      "Asia/Jerusalem",
    );

  it("says it is open again, with the shift, and that it stays theirs", () => {
    const said = again(true);
    expect(said.title).toBe(reopened.title);
    expect(said.body?.split("\n")).toHaveLength(2);
    expect(said.body).toContain("ערב");
    expect(said.body).toContain("26.11");
    expect(said.body?.endsWith(reopened.note)).toBe(true);
  });

  it("still says so without its shift", () => {
    expect(again(false)).toEqual({
      title: reopened.title,
      body: reopened.note,
    });
  });

  it("names nobody: not who took it, not who removed them", () => {
    expect(JSON.stringify(again(true))).not.toContain("אורי");
  });
});

// A list still late a while after its late line (Orel, 15 November 2026): its
// owners hear it is still open, with its name and when it was due, on the
// business's clock, and once settled that it is no longer open: true whether
// it was finished, cancelled or missed, never that it got done.
describe("a list still late, to its owners, on the phone", () => {
  const words = he.app.notifications.kinds.lists.late_owner;
  const name = "פתיחת בוקר";
  const still = (due: string | null, settled = false) =>
    pushWords(
      {
        ...entry({ kind: "lists.late_owner", name, due }, settled),
        actor: { kind: "app" },
        group: "lists",
        href: "/lists/0b000000-0000-4000-a000-000000000002",
      },
      baseWording,
      "Asia/Jerusalem",
    );

  it("names the list, and says by when it was due and that it is still open", () => {
    expect(still("2026-11-16T07:15:00.000Z")).toEqual({
      title: words.title.replace("{name}", name),
      body: words.note.replace("<ltr>{time}</ltr>", "\u206609:15\u2069"),
    });
  });

  it("still says so without its due time", () => {
    expect(still(null)).toEqual({ title: words.title.replace("{name}", name) });
  });

  it("says once settled that it is no longer open, not that it is no longer late", () => {
    const settled = still("2026-11-16T07:15:00.000Z", true);
    expect(settled).toEqual({
      title: words.settledTitle.replace("{name}", name),
    });
    // Missed or cancelled settle it too: "no longer late" would read as done.
    expect(settled.title).not.toContain("באיחור");
  });
});

// The running week (Orel, 15 November 2026, answers 4 and 5): a line written
// while the week ran says "this week", names the nearest shift that changed
// with its hours now (or that the reader came off it), and how many of their
// shifts are left; a week still to come reads as before.
describe("the running week's words on the phone", () => {
  const schedule = he.app.notifications.kinds.schedule;
  const shift = {
    day: "2026-11-17",
    name: "צהריים",
    start: "12:00",
    end: "18:00",
  };
  const week = (
    kind: "schedule.published" | "schedule.changed",
    mine: number,
    running: boolean,
    nearest: { change: "moved" | "added" | "removed" | "edited" } | null = null,
  ) =>
    pushWords(
      {
        ...entry({
          kind,
          startsOn: "2026-11-15",
          mine,
          running,
          nearest: nearest ? { ...nearest, shift } : null,
        }),
        actor: { kind: "member", name: "אורי הדגמה" },
        group: "schedule",
        href: "/schedule/shifts",
      },
      baseWording,
      "Asia/Jerusalem",
    );

  it("names the nearest shift that changed, with its hours now, and what is left", () => {
    expect(week("schedule.changed", 2, true, { change: "moved" })).toEqual({
      title: schedule.changed.titleRunning,
      body: "המשמרת שלך ביום שלישי עכשיו מ-⁦12:00⁩ עד ⁦18:00⁩\nנשארו לך 2 משמרות השבוע",
    });
    expect(week("schedule.changed", 1, true, { change: "added" }).body).toBe(
      "יש לך משמרת חדשה ביום שלישי מ-⁦12:00⁩ עד ⁦18:00⁩\nנשארה לך משמרת אחת השבוע",
    );
    expect(week("schedule.changed", 0, true, { change: "removed" }).body).toBe(
      "כבר אין לך משמרת ביום שלישי מ-⁦12:00⁩ עד ⁦18:00⁩\nלא נשארו לך משמרות השבוע",
    );
  });

  it("says a change of name or position alone without new hours", () => {
    expect(week("schedule.changed", 2, true, { change: "edited" }).body).toBe(
      "יש שינוי במשמרת שלך ביום שלישי מ-⁦12:00⁩ עד ⁦18:00⁩\nנשארו לך 2 משמרות השבוע",
    );
  });

  // A shift under way they joined is the only one not counted as still to
  // start: "none left" would contradict it.
  it("leaves out what is left beside a shift under way they joined", () => {
    expect(week("schedule.changed", 0, true, { change: "added" })).toEqual({
      title: schedule.changed.titleRunning,
      body: "יש לך משמרת חדשה ביום שלישי מ-⁦12:00⁩ עד ⁦18:00⁩",
    });
  });

  it("still says what is left without a shift to name", () => {
    expect(week("schedule.changed", 3, true)).toEqual({
      title: schedule.changed.titleRunning,
      body: "נשארו לך 3 משמרות השבוע",
    });
  });

  it("says a week published once it began, and how many shifts are left", () => {
    expect(week("schedule.published", 1, true)).toEqual({
      title: schedule.published.titleRunning,
      body: "נשארה לך משמרת אחת השבוע",
    });
  });

  it("says a week still to come as before", () => {
    expect(week("schedule.changed", 4, false)).toEqual({
      title: "יש שינוי במשמרות שלך בשבוע של 15.11",
      body: "עכשיו יש לך 4 משמרות",
    });
    expect(week("schedule.published", 1, false)).toEqual({
      title: "הסידור לשבוע של 15.11 פורסם",
      body: "יש לך משמרת אחת",
    });
  });

  it("names nobody: not who changed it", () => {
    expect(
      JSON.stringify(week("schedule.changed", 2, true, { change: "moved" })),
    ).not.toContain("אורי");
  });
});

// What the lines about orders say on a phone (waiter mode P8b): the place in
// the business's words and the department, how many items, never a price;
// the group's words alone without details.
describe("the order lines' words on the phone", () => {
  const order = he.app.notifications.kinds.order;
  const where = { placeName: "4", takeaway: null };
  const ready = {
    kind: "order.ready",
    where,
    department: "מטבח",
    count: 2,
  } as const;

  it("says where and which department, and how many to serve", () => {
    expect(say(ready)).toEqual({
      title: "מקום 4 · מטבח: מוכן",
      body: "שני פריטים להגשה",
    });
    expect(say({ ...ready, count: 1 }).body).toBe("פריט אחד להגשה");
    expect(
      say({
        ...ready,
        kind: "order.unseen",
        where: { placeName: "בר", takeaway: null },
      }),
    ).toEqual({
      title: "בר: המסך לא מחובר · מטבח",
      body: order.unseen.body,
    });
  });

  it("says a takeaway by its number, and plainly what lost its place or department", () => {
    expect(
      say({ ...ready, where: { placeName: null, takeaway: 12 } }).title,
    ).toBe("הזמנה 12 · מטבח: מוכן");
    expect(
      say({ ...ready, where: { placeName: null, takeaway: null } }).title,
    ).toBe(order.ready.titlePlain);
    expect(say({ ...ready, department: null }).title).toBe(
      order.ready.titlePlain,
    );
    expect(
      say({ ...ready, kind: "order.unseen", department: null }).title,
    ).toBe(order.unseen.titlePlain);
  });

  it("says once settled that it no longer waits", () => {
    expect(say(ready, true).body).toBe(order.ready.settledNote);
    expect(say({ ...ready, kind: "order.unseen" }, true).body).toBe(
      order.unseen.settledNote,
    );
  });

  it("says the group's words alone without details", () => {
    const notice = pushNotice(
      { ...entry(ready), group: "orders" },
      baseWording,
      "Asia/Jerusalem",
      { previews: false },
    );
    expect(notice.title).toBe(he.app.notifications.push.notice.hidden.orders);
    expect(notice.body).toBeUndefined();
    expect(JSON.stringify(notice)).not.toContain("מטבח");
  });
});
