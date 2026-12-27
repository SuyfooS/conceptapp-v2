import { connection } from "next/server";
import { Suspense } from "react";
import { PayslipDetailsView } from "../../../../../../(app)/clock/pay/payslip-details-view";
import { demoPayslipPaths } from "../data";
import { demoSavePayslipBusiness } from "./actions";
import { demoPayslipDetails } from "./data";

type Props = { searchParams: Promise<{ state?: string }> };

// What the payslips are made from, with mock data (payslips S2b), here to be
// approved before the real screen. ?state=new is a business that hasn't
// filled in its own part yet.
export default function ShellPayslipDetails({ searchParams }: Props) {
  return (
    <Suspense>
      <Demo searchParams={searchParams} />
    </Suspense>
  );
}

async function Demo({ searchParams }: Props) {
  await connection();
  const { state } = await searchParams;
  return (
    <PayslipDetailsView
      key={state ?? "all"}
      data={demoPayslipDetails(state)}
      paths={demoPayslipPaths}
      save={demoSavePayslipBusiness}
    />
  );
}
