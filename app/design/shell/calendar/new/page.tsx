import { eventDay, eventValuesOf } from "@domain/calendar";
import { Suspense } from "react";
import { EventForm } from "../../../../(app)/calendar/event-form";
import { demoSaveEvent } from "../actions";
import { demoForm } from "../data";

type Props = { searchParams: Promise<{ state?: string; day?: string }> };

// Adding an event. `?state=worker` someone who keeps only their own,
// `people` one for people named.
export default function ShellNewEvent({ searchParams }: Props) {
  return (
    <Suspense>
      <Demo searchParams={searchParams} />
    </Suspense>
  );
}

async function Demo({ searchParams }: Props) {
  const { state, day } = await searchParams;
  const data = demoForm(null, state, eventDay(day));
  return (
    <EventForm
      data={data}
      base="/design/shell/calendar"
      save={demoSaveEvent}
      start={
        state === "people"
          ? { ...eventValuesOf(null, data.day, true), audience: "people" }
          : undefined
      }
    />
  );
}
