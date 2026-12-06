import { Suspense } from "react";
import { TeamHoursView } from "../../../../(app)/clock/team/team-view";
import { baseWording } from "../../../../(app)/wording";
import {
  demoConfirmEntry,
  demoRestartStation,
  demoStopStation,
} from "./actions";
import {
  demoAwayToday,
  demoManyToConfirm,
  demoTeamHours,
  demoTeamPaths,
} from "./data";

type Props = { searchParams: Promise<{ away?: string; waiting?: string }> };

// The real team hours with mock data: two entries to approve, one shift to
// fix, two at work, the clock's code to show, and three clock stations.
// `?away=1` adds who is away today (known issue 19): Noa sick, and Yoav
// recorded away while at work. `?waiting=many` has eight entries waiting
// in place of the two (the heavy pages, step 2): the card draws the five
// oldest, and "הצגת עוד 3 רישומים" under them draws the rest.
export default function ShellClockTeam({ searchParams }: Props) {
  return (
    <Suspense>
      <Demo searchParams={searchParams} />
    </Suspense>
  );
}

async function Demo({ searchParams }: Props) {
  const { away, waiting } = await searchParams;
  const data =
    waiting === "many"
      ? { ...demoTeamHours, toConfirm: demoManyToConfirm }
      : demoTeamHours;
  return (
    <TeamHoursView
      data={away === "1" ? { ...data, awayToday: demoAwayToday } : data}
      actions={{
        confirm: demoConfirmEntry,
        stopStation: demoStopStation,
        restartStation: demoRestartStation,
      }}
      paths={demoTeamPaths}
      wording={baseWording}
    />
  );
}
