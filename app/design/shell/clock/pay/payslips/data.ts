import { pensionByFund, stateTotals } from "@domain/payroll-reports";
import {
  type Earning,
  earningsFromHours,
  insuranceGroupIn,
  payslipOf,
  type TaxWay,
} from "@domain/payslip";
import type { FileFacts } from "@domain/payslip-forms";
import {
  type PensionPerson,
  pensionDueIn,
  pensionPayBy,
} from "@domain/pension-due";
import type {
  PayslipPaths,
  PayslipPerson,
  PayslipsMonthData,
} from "../../../../../(app)/clock/pay/payslip-types";
import { demoPayMonth, demoPayPaths } from "../data";

// The payslips' demo: October at the demo restaurant, its hours from the pay
// screens' own rows and engine, with what the hiring file and Form 101 would
// hold made up here. No name and no copy: those come from the pay rows.

export const demoPayslipPaths: PayslipPaths = {
  pay: demoPayPaths.pay,
  payslips: "/design/shell/clock/pay/payslips",
  details: "/design/shell/clock/pay/payslips/details",
  team: "/design/shell/team",
};

type DemoFile = {
  pension: PensionPerson;
  tax: TaxWay;
  fund: string | null;
  youthUntil: string | null;
  travelAgorot: number;
  /** The accountant looked at the hours engine's remarks. */
  checked: boolean;
};

const files: Record<string, DemoFile> = {
  // Waited her six months, which ended in September.
  noa: {
    pension: {
      birthDate: "1998-02-11",
      sex: "female",
      startedOn: "2026-03-01",
      hadPension: false,
      drawsPension: null,
    },
    tax: { kind: "main", creditPointsHundredths: 275 },
    fund: "migdal_makefet",
    youthUntil: null,
    travelAgorot: 31_500,
    checked: true,
  },
  shiran: {
    pension: {
      birthDate: "1991-07-20",
      sex: "female",
      startedOn: "2025-09-01",
      hadPension: true,
      drawsPension: null,
    },
    tax: { kind: "main", creditPointsHundredths: 375 },
    fund: "menora_mivtachim",
    youthUntil: null,
    travelAgorot: 31_500,
    checked: false,
  },
  // Came back in August with a pension of his, and no Form 101 yet.
  yoav: {
    pension: {
      birthDate: "2000-01-05",
      sex: "male",
      startedOn: "2026-08-10",
      hadPension: true,
      drawsPension: null,
    },
    tax: { kind: "maximum", why: "noForm101" },
    fund: "unknown",
    youthUntil: null,
    travelAgorot: 27_000,
    checked: false,
  },
  // 17, and nobody set her wage.
  maya: {
    pension: {
      birthDate: "2009-04-15",
      sex: "female",
      startedOn: "2026-03-01",
      hadPension: false,
      drawsPension: null,
    },
    tax: { kind: "main", creditPointsHundredths: 375 },
    fund: null,
    youthUntil: "2027-04-15",
    travelAgorot: 0,
    checked: false,
  },
};

export const demoPayslipPeople = Object.keys(files);

/** What the hiring file and the start of work say of someone. */
export function demoFileFacts(userId: string): FileFacts {
  const pension = files[userId]?.pension;
  return {
    birth_date: pension?.birthDate ?? null,
    started_on: pension?.startedOn ?? null,
    pension_answer: pension?.hadPension ? "existing" : "new",
  };
}

/** The month's payslips; `month` "2027-01" is one whose figures aren't in yet. */
export function demoPayslips(asked?: string): PayslipsMonthData {
  const source = demoPayMonth();
  const month = asked === "2027-01" ? asked : source.month;
  const dueBy = pensionPayBy(month, null);
  const people = source.people.flatMap((row): PayslipPerson[] => {
    const file = files[row.userId];
    if (!file || !row.rates) return [];
    const { earnings, flags } = earningsFromHours({
      byWage: row.rates.segments,
      holidayPay: row.rates.holidayPay,
      openEntries: row.totals.open,
      unconfirmedEntries: row.totals.waiting,
      toCheck: row.rates.toCheck,
      daysAway: Object.values(row.absenceDays ?? {}).reduce(
        (sum, days) => sum + days,
        0,
      ),
    });
    const travel: Earning[] =
      file.travelAgorot > 0
        ? [
            {
              kind: "travel",
              agorot: file.travelAgorot,
              minutes: null,
              hourlyAgorot: null,
              date: null,
            },
          ]
        : [];
    const payslip = payslipOf({
      userId: row.userId,
      month,
      earnings: [...earnings, ...travel],
      tax: file.tax,
      insuranceGroup: insuranceGroupIn(month, file.youthUntil),
      insuredElsewhere: false,
      pension: pensionDueIn(month, file.pension),
      hoursFlags: flags.filter(
        (flag) => !(file.checked && flag === "hoursToCheck"),
      ),
    });
    return payslip ? [{ userId: row.userId, name: row.name, payslip }] : [];
  });
  if (people.length === 0) return { month, slips: null, dueBy };
  const payslips = people.map((person) => person.payslip);
  return {
    month,
    slips: {
      people,
      totals: stateTotals(payslips),
      funds: pensionByFund(payslips, (id) => files[id]?.fund ?? null),
    },
    dueBy,
  };
}
