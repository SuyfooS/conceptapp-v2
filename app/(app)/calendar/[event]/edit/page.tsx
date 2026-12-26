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

// Changing an event, for whoever may (`calendarEventData`'s `changes`).
export default async function EditEventPage({
  params,
}: PageProps<"/calendar/[event]/edit">) {
  const access = await calendarAccess();
  if (!access) notFound();
  const { event } = await params;
  const data = await calendarFormData(access, { id: event });
  if (!data?.event) notFound();
  return (
    <EventForm
      // Afresh once the stored event moved on.
      key={data.event.updatedAt}
      data={data}
      base="/calendar"
      save={saveEventAction.bind(null, access.businessId)}
    />
  );
}
