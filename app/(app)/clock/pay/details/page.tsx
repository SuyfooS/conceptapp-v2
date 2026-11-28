import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { baseWording, translator } from "../../../wording";
import { notePayViewAction, setDetailsAction, setWageAction } from "../actions";
import { currentPayDetails } from "../details-list";
import { PayDetailsView } from "../details-list-view";
import { payPaths } from "../pay-types";

export async function generateMetadata(): Promise<Metadata> {
  // Page titles stay in the app's own words.
  const t = translator(baseWording, "app.pay");
  return { title: t("everyone.title") };
}

// Everyone's details for payroll on one screen (closing the pilot, PR 22):
// only for those who hold pay access, the not-found screen for everyone else,
// as the other pay screens. Each row saves through the person page's own
// actions, with their checks and their log lines.
export default async function PayDetailsPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const { month } = await searchParams;
  const data = await currentPayDetails(month);
  if (!data) notFound();
  return (
    <PayDetailsView
      // A month asked for afresh draws afresh: its order, and nothing typed.
      key={data.month}
      data={data}
      paths={payPaths}
      note={notePayViewAction}
      setDetails={setDetailsAction}
      setWage={setWageAction}
    />
  );
}
