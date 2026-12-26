import {
  EVENT_MAX_DAYS,
  REMINDER_CHOICES,
  startsOnDay,
} from "@domain/calendar";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

/**
 * The events calendar reads the same in the database as in the app: the
 * reminders offered (private.calendar_reminder_choices against
 * REMINDER_CHOICES) and the days a repeating event begins on
 * (private.calendar_days against startsOnDay), over shorter months and leap
 * years. pgTAP can't read TypeScript, so this asks SQL. Needs the local
 * database (`pnpm db:start`); run with `pnpm test:db`.
 */

const sql = postgres(
  process.env.DATABASE_URL ??
    "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
  { max: 1, onnotice: () => {} },
);

afterAll(() => sql.end());

const DAY = 86_400_000;
const daysFrom = (from: string, to: string) => {
  const days: string[] = [];
  for (let at = Date.parse(from); at <= Date.parse(to); at += DAY) {
    days.push(new Date(at).toISOString().slice(0, 10));
  }
  return days;
};

describe("the calendar in the database and the app", () => {
  it("offers the same reminders", async () => {
    const [row] = await sql<{ choices: number[] }[]>`
      select private.calendar_reminder_choices() as choices`;
    expect(row?.choices).toEqual([...REMINDER_CHOICES]);
  });

  it("holds an event of the longest the form takes, and no longer", async () => {
    const [row] = await sql<{ definition: string }[]>`
      select pg_get_constraintdef(oid) as definition from pg_constraint
      where conname = 'calendar_events_days'`;
    expect(row?.definition).toContain(`<= ${EVENT_MAX_DAYS - 1}`);
  });

  it("begins a repeating event on the same days", async () => {
    const [from, to] = ["2027-12-01", "2029-04-30"];
    const days = daysFrom(from, to);
    for (const startsOn of ["2027-12-29", "2027-12-31", "2028-02-29"]) {
      for (const repeats of ["none", "weekly", "monthly", "yearly"] as const) {
        for (const until of [null, "2029-02-28"]) {
          const rows = await sql<{ day: string }[]>`
            select d::text as day from private.calendar_days(
              ${startsOn}::date, ${repeats}, ${until}::date, ${from}::date, ${to}::date
            ) as d order by d`;
          expect(
            rows.map((row) => row.day),
            `${startsOn} ${repeats} ${until}`,
          ).toEqual(
            days.filter((day) =>
              startsOnDay({ startsOn, repeats, until }, day),
            ),
          );
        }
      }
    }
  });
});
