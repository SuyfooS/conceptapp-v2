import { dayMonth } from "@domain/availability-form";
import { PageBody, PageHeader } from "@ui/page";
import type { ReactNode } from "react";
import { type AppWording, translator } from "../../../wording";
import type { TeamAvailabilityWeek } from "../../week";
import { type Remind, RemindButton } from "./remind-button";
import { TeamAnswers } from "./team-answers";
import { packTeamAnswers } from "./team-answers-pack";

const ltr = (chunks: ReactNode) => <span dir="ltr">{chunks}</span>;

/**
 * The manager's view of next week's availability: who has not sent it, with a
 * way to call them, and what everyone else sent. Phone: the hero with the
 * missing people lifted over it, and the answers under that; tablet: the same
 * two in two columns; desktop: one table with a column per day. Everyone is
 * drawn in the browser from one compact copy of the week (`TeamAnswers`, the
 * heavy pages, step 3), each person sent once. While someone is missing, the
 * screen's main action is a reminder for the whole team (`remind`), on
 * WhatsApp or another way, in the header on all three. Also rendered with
 * mock data on /design/shell/schedule/availability/team.
 */
export function TeamAvailabilityView({
  data,
  backHref,
  remind = null,
  wording,
}: {
  data: TeamAvailabilityWeek;
  /** The schedule screen this one sits under. */
  backHref: string;
  /**
   * The reminder, until next week is published; null once it is, and while
   * viewing as a role, which speaks for nobody.
   */
  remind?: Remind | null;
  /** The business's words. */
  wording: AppWording;
}) {
  const t = translator(wording, "app");
  const tm = translator(wording, "modules.scheduling");
  const { week, team } = data;
  return (
    <PageBody>
      <PageHeader
        back={{ href: backHref, label: tm("name") }}
        eyebrow={t.rich("availability.subtitle", {
          from: dayMonth(week.start),
          to: dayMonth(week.dates.at(-1) ?? week.start),
          ltr,
        })}
        title={t("availability.team.title")}
        actions={
          remind && team.counts.missing > 0 ? (
            <RemindButton
              {...remind}
              week={{
                dates: week.dates,
                dueAt: week.dueAt,
                timeZone: week.timeZone,
              }}
            />
          ) : undefined
        }
      />
      <TeamAnswers pack={packTeamAnswers(data)} />
    </PageBody>
  );
}
