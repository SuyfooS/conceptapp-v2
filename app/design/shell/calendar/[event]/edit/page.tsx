import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EventForm } from "../../../../../(app)/calendar/event-form";
import { demoSaveEvent } from "../../actions";
import { DEMO_EVENT_IDS, demoForm } from "../../data";

export const generateStaticParams = () =>
  DEMO_EVENT_IDS.map((event) => ({ event }));

type Props = { params: Promise<{ event: string }> };

// Changing an event.
export default function ShellEditEvent({ params }: Props) {
  return (
    <Suspense>
      <Demo params={params} />
    </Suspense>
  );
}

async function Demo({ params }: Props) {
  const { event } = await params;
  const data = demoForm(event, undefined, null);
  if (!data.event) notFound();
  return (
    <EventForm data={data} base="/design/shell/calendar" save={demoSaveEvent} />
  );
}
