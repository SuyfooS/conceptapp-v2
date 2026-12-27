import { connection } from "next/server";
import { Suspense } from "react";
import { PayslipsView } from "../../../../../(app)/clock/pay/payslips-view";
import { baseWording } from "../../../../../(app)/wording";
import { demoPayslipPaths, demoPayslips } from "./data";
import { demoDetailsMissing } from "./details/data";

type Props = { searchParams: Promise<{ month?: string }> };

// The month's payslips and the pension report with mock data (payslips S1):
// October at the demo restaurant, worked out by the payslip engine from the
// pay screens' own hours. No real screen shows it yet: it is here to be
// approved first. ?month=2027-01 is a month whose tax figures aren't in.
export default function ShellPayslips({ searchParams }: Props) {
  return (
    <Suspense>
      <Demo searchParams={searchParams} />
    </Suspense>
  );
}

async function Demo({ searchParams }: Props) {
  await connection();
  const { month } = await searchParams;
  return (
    <PayslipsView
      data={demoPayslips(month)}
      detailsMissing={demoDetailsMissing()}
      paths={demoPayslipPaths}
      wording={baseWording}
    />
  );
}
