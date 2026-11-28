import { getPayPeople } from "@db/payroll";
import { getEmploymentPeriods, getPayrollDetails } from "@db/payroll-details";
import { getClosedMonths } from "@db/payroll-months";
import { getTimeEntries } from "@db/time-clock";
import { getWages, wagesByPerson } from "@db/wages";
import { payDetailsList } from "@domain/pay-details-list";
import { awayInMonth } from "@domain/payroll";
import { payMonthFrom } from "@domain/payroll-access";
import { formArg } from "@domain/profile";
import { entryDate, monthOf, monthRange } from "@domain/time-clock";
import { payAccess } from "./pay-access";
import { payrollAbsences } from "./pay-month";
import type { PayDetailsData, PayDetailsPerson } from "./pay-types";

/**
 * Everyone's details for payroll on one screen (closing the pilot, PR 22),
 * for the month the pay screens open on (`?month=`, clamped as theirs). Null
 * when the person may not open the pay screens (`payAccess`: clock.payroll,
 * or a view as an accountant): then nothing at all is read, no wage least of
 * all. Each read runs under the person's own session, so RLS decides what
 * comes back; a row's save goes through the person page's actions, which
 * check the actor again. Who is listed, in what order and what each row
 * offers is `@domain/pay-details-list`'s.
 */
export async function currentPayDetails(
  askedMonth: string | undefined,
): Promise<PayDetailsData | null> {
  const access = await payAccess();
  if (!access) return null;
  const month = payMonthFrom(
    askedMonth,
    access.currentMonth,
    access.defaultMonth,
  );
  const { from, to } = monthRange(month, access.timeZone);
  const [people, details, wages, periods, entries, absences, closed] =
    await Promise.all([
      getPayPeople(access.businessId),
      getPayrollDetails(access.businessId),
      getWages(access.businessId),
      getEmploymentPeriods(access.businessId),
      // Who has shifts in the month: listed if they left, and counted as
      // the month's card counts a missing number.
      getTimeEntries(access.businessId, from, to),
      // Who left with only days away in it, whom the month's file lists
      // too (known issue 19), as the hours engine reads them.
      payrollAbsences(access.businessId, month),
      getClosedMonths(access.businessId),
    ]);
  const worked = new Set(
    entries
      .filter((entry) => monthOf(entryDate(entry, access.timeZone)) === month)
      .map((entry) => entry.userId),
  );
  const list = payDetailsList<PayDetailsPerson>({
    people: people.map((person) => ({
      userId: person.userId,
      name: person.name,
      photo: person.photo,
      form: formArg(person.addressForm),
      role: person.role,
      active: person.active,
    })),
    details,
    wages: wagesByPerson(wages),
    periods,
    worked,
    away: new Set(awayInMonth(absences, month).map((one) => one.userId)),
    closed,
    month,
    today: access.today,
    reader: {
      userId: access.userId,
      role: access.role,
      viewOnly: access.viewOnly,
    },
  });
  return {
    month,
    today: access.today,
    from: list.from,
    closed,
    rows: list.rows,
    counts: list.counts,
    viewOnly: access.viewOnly,
  };
}
