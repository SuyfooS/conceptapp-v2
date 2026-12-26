import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PayslipView } from "../../../../../../(app)/clock/pay/payslip-view";
import { baseWording } from "../../../../../../(app)/wording";
import { demoPayslipPaths, demoPayslipPeople, demoPayslips } from "../data";

export const generateStaticParams = () =>
  demoPayslipPeople.map((person) => ({ person }));

type Props = { params: Promise<{ person: string }> };

// One person's payslip with mock data (payslips S1): Noa's is ready to
// approve; Shiran's hours aren't final; Yoav has no Form 101 and a pension
// whose first payment is still held; Maya is a minor with no wage set.
export default function ShellPayslip({ params }: Props) {
  return (
    <Suspense>
      <Demo params={params} />
    </Suspense>
  );
}

async function Demo({ params }: Props) {
  const { person } = await params;
  const found = demoPayslips().slips?.people.find(
    (one) => one.userId === person,
  );
  if (!found) notFound();
  return (
    <PayslipView
      person={found}
      paths={demoPayslipPaths}
      wording={baseWording}
    />
  );
}
