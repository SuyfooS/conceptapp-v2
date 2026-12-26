import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { baseWording, translator } from "../../wording";
import { removeEventAction, restoreEventAction } from "../actions";
import { calendarAccess, calendarEventData } from "../calendar";
import { EventView } from "../event-view";

export async function generateMetadata(): Promise<Metadata> {
  const t = translator(baseWording, "app.calendar");
  return { title: t("title") };
}

// One event, for whoever sees it, on the day it was opened from (`?on=`): a
// line about its reminder leads here too. One they don't see, or a deleted
// one, doesn't exist for them.
export default async function EventPage({
  params,
  searchParams,
}: PageProps<"/calendar/[event]">) {
  const access = await calendarAccess();
  if (!access) notFound();
  const [{ event }, { on }] = await Promise.all([params, searchParams]);
  const data = await calendarEventData(access, event, on);
  if (!data) notFound();
  return (
    <EventView
      key={`${data.event.id}:${data.event.updatedAt}`}
      data={data}
      base="/calendar"
      remove={removeEventAction.bind(null, access.businessId)}
      restore={restoreEventAction.bind(null, access.businessId)}
    />
  );
}
