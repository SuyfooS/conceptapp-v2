import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PersonDetailsView } from "../../../../../../../(app)/clock/pay/payslip-person-details-view";
import { demoPayslipPaths, demoPayslipPeople } from "../../data";
import { demoSavePayslipDetails } from "../actions";
import { demoPersonDetails } from "../data";

export const generateStaticParams = () =>
  demoPayslipPeople.map((person) => ({ person }));

type Props = { params: Promise<{ person: string }> };

// One person's payslip details with mock data (payslips S2b): Noa's are all
// filled in, Yoav has no Form 101 or days left, Maya only what the business
// gives everyone.
export default function ShellPersonPayslipDetails({ params }: Props) {
  return (
    <Suspense>
      <Demo params={params} />
    </Suspense>
  );
}

async function Demo({ params }: Props) {
  const { person } = await params;
  const data = demoPersonDetails(person);
  if (!data) notFound();
  return (
    <PersonDetailsView
      key={person}
      data={data}
      paths={demoPayslipPaths}
      save={demoSavePayslipDetails}
    />
  );
}
