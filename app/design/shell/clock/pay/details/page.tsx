import { connection } from "next/server";
import { Suspense } from "react";
import { PayDetailsView } from "../../../../../(app)/clock/pay/details-list-view";
import { demoNotePayView, demoSetDetails, demoSetWage } from "../actions";
import { demoPayDetails, demoPayPaths } from "../data";

type Props = { searchParams: Promise<{ state?: string }> };

// Everyone's details for payroll on one screen (closing the pilot, PR 22)
// with mock data: October at the demo, read by its owner. Maya, who left
// with October's shifts, has neither a number nor a wage, and comes first;
// the owner's own row reads only. A row saved goes through the demo's
// stand-ins, which read it by the app's own rules and store nothing.
// ?state=done is everyone with both, ?state=view the screen as ConceptApp's
// team views it (everything reads, nothing changes), ?state=accountant read
// by the accountant, for whom the owner's row reads only.
export default function ShellClockPayDetails({ searchParams }: Props) {
  return (
    <Suspense>
      <Demo searchParams={searchParams} />
    </Suspense>
  );
}

async function Demo({ searchParams }: Props) {
  await connection();
  const { state } = await searchParams;
  const data = demoPayDetails(state);
  return (
    <PayDetailsView
      key={state ?? "owner"}
      data={data}
      paths={demoPayPaths}
      note={demoNotePayView}
      setDetails={demoSetDetails}
      setWage={demoSetWage}
    />
  );
}
