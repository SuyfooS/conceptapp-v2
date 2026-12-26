import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { baseWording, translator } from "../../../wording";
import { saveEventAction } from "../../actions";
import { calendarAccess, calendarFormData } from "../../calendar";
import { EventForm } from "../../event-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = translator(baseWording, "app.calendar");
  return { title: t("form.editTitle") };
}

// Changing an event, for whoever may (`calendarEventData`'s `changes`). `?on=`
// is the day it was opened on, which the way back returns to.
export default async function EditEventPage({
  params,
  searchParams,
}: PageProps<"/calendar/[event]/edit">) {
  const access = await calendarAccess();
  if (!access) notFound();
  const [{ event }, { on }] = await Promise.all([params, searchParams]);
  const data = await calendarFormData(access, { id: event, on });
  if (!data?.event) notFound();
  return (
    <EventForm
      // Afresh once the stored event moved on.
      key={`${data.event.updatedAt}:${data.day}`}
      data={data}
      base="/calendar"
      save={saveEventAction.bind(null, access.businessId)}
    />
  );
}
