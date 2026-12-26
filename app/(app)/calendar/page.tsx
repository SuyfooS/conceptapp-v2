import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { currentWording } from "../current-wording";
import { baseWording, translator } from "../wording";
import { calendarAccess, calendarMonthData } from "./calendar";
import { CalendarView } from "./calendar-view";

export async function generateMetadata(): Promise<Metadata> {
  const t = translator(baseWording, "app.calendar");
  return { title: t("title") };
}

// The business's events by month, for the staff who hold calendar.view while
// the module is on; the not-found screen for everyone else. Reached from
// Today's row and the side menu, not a tab.
export default async function CalendarPage({
  searchParams,
}: PageProps<"/calendar">) {
  const access = await calendarAccess();
  if (!access) notFound();
  const [query, wording] = await Promise.all([searchParams, currentWording()]);
  const data = await calendarMonthData(access, query, wording);
  return (
    <CalendarView
      // Another day asked for opens on it, whatever was chosen before.
      key={`${data.month}:${data.day}`}
      data={data}
      base="/calendar"
    />
  );
}
