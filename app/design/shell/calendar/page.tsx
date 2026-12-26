import { calendarMonth, eventDay } from "@domain/calendar";
import { Suspense } from "react";
import { CalendarView } from "../../../(app)/calendar/calendar-view";
import { DEMO_TODAY, demoMonth } from "./data";

type Props = {
  searchParams: Promise<{ state?: string; month?: string; day?: string }>;
};

// The events calendar's twin, drawn by the real view on a made-up
// restaurant's month. `?state=empty` a calendar with nothing in it, `view`
// someone who only reads.
export default function ShellCalendar({ searchParams }: Props) {
  return (
    <Suspense>
      <Demo searchParams={searchParams} />
    </Suspense>
  );
}

async function Demo({ searchParams }: Props) {
  const { state, month, day } = await searchParams;
  const asked = eventDay(day);
  const data = demoMonth(
    state,
    calendarMonth(month) ?? asked?.slice(0, 7) ?? DEMO_TODAY.slice(0, 7),
    asked,
  );
  return (
    <CalendarView
      key={`${data.month}:${data.day}`}
      data={data}
      base="/design/shell/calendar"
    />
  );
}
