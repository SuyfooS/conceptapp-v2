import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { baseWording, translator } from "../../wording";
import { saveEventAction } from "../actions";
import { calendarAccess, calendarFormData } from "../calendar";
import { EventForm } from "../event-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = translator(baseWording, "app.calendar");
  return { title: t("form.newTitle") };
}

// A new event, on the day chosen in the month (`?day=`): the business's for
// whoever holds calendar.edit, one's own for the rest.
export default async function NewEventPage({
  searchParams,
}: PageProps<"/calendar/new">) {
  const access = await calendarAccess();
  if (!access) notFound();
  const { day } = await searchParams;
  const data = await calendarFormData(access, { day });
  if (!data) notFound();
  return (
    <EventForm
      // Another day asked for starts the form on it.
      key={data.day}
      data={data}
      base="/calendar"
      save={saveEventAction.bind(null, access.businessId)}
    />
  );
}
