import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EventView } from "../../../../(app)/calendar/event-view";
import { demoEventWrite } from "../actions";
import { DEMO_EVENT_IDS, demoEvent } from "../data";

export const generateStaticParams = () =>
  DEMO_EVENT_IDS.map((event) => ({ event }));

type Props = {
  params: Promise<{ event: string }>;
  searchParams: Promise<{ state?: string }>;
};

// One event, `?state=view` for someone who only reads it.
export default function ShellEvent(props: Props) {
  return (
    <Suspense>
      <Demo {...props} />
    </Suspense>
  );
}

async function Demo({ params, searchParams }: Props) {
  const [{ event }, { state }] = await Promise.all([params, searchParams]);
  const data = demoEvent(event, state);
  if (!data) notFound();
  return (
    <EventView
      data={data}
      base="/design/shell/calendar"
      remove={demoEventWrite}
      restore={demoEventWrite}
    />
  );
}
