import { teamAvailability } from "@domain/availability";
import { buildTeam } from "@domain/team";
import { Suspense } from "react";
import { TeamAvailabilityView } from "../../../../../(app)/schedule/availability/team/team-availability-view";
import { baseWording } from "../../../../../(app)/wording";
import {
  business,
  teamAnswers,
  teamInvites,
  teamMembers,
  teamToday,
} from "../../../data";
import { demoWeek } from "../week";
import { crowd, crowdAnswers } from "./crowd";

type Props = { searchParams: Promise<{ state?: string }> };

// The real team availability screen with mock answers for the demo week:
// five sent (one late, one with no hours), two missing. ?state=none shows
// nobody sent yet, ?state=all everyone sent, ?state=empty a team of no one.
// While someone is missing, the header offers a reminder on WhatsApp, its
// link to the availability twin; ?state=late words it for after the due
// moment (the demo week's is fixed, so the state says which). ?state=many
// adds 80 workers (./crowd.ts), 39 of whom sent theirs: 43 missing and 44
// sent, so each list draws its first 40 with a press for the rest, and the
// table its 80 with a press for the last 7 answers (the heavy pages, step 3).
export default function ShellTeamAvailability({ searchParams }: Props) {
  return (
    <Suspense>
      <Demo searchParams={searchParams} />
    </Suspense>
  );
}

async function Demo({ searchParams }: Props) {
  const { state } = await searchParams;
  const many = state === "many";
  const { members } = buildTeam(
    many ? [...teamMembers, ...crowd] : teamMembers,
    teamInvites,
    teamToday,
  );
  const answers = many ? [...teamAnswers, ...crowdAnswers] : teamAnswers;
  const answered = new Set(answers.map((answer) => answer.userId));
  const team =
    state === "empty"
      ? []
      : state === "all"
        ? members.filter((member) => answered.has(member.userId))
        : members;
  return (
    <TeamAvailabilityView
      data={{
        week: demoWeek,
        team: teamAvailability(
          team,
          state === "none" ? [] : answers,
          demoWeek.dueAt,
        ),
      }}
      backHref="/design/shell/schedule"
      // The screen offers it only while someone is missing.
      remind={{
        business: business.name,
        late: state === "late",
        path: "/design/shell/schedule/availability",
      }}
      wording={baseWording}
    />
  );
}
