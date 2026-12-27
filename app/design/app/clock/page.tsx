import { connection } from "next/server";
import { Suspense } from "react";
import { ClockView } from "../../../(app)/clock/clock-view";
import { baseWording } from "../../../(app)/wording";
import { demoClock, demoRecords } from "../../shell/clock/data";
import { demoOwnPay } from "../../shell/clock/pay/data";
import { sampleBreak, sampleLeave, sampleWork } from "./actions";

type Props = PageProps<"/design/app/clock">;

// The real clock in the sample's look, with the shell demo's worker and month:
// ?state=working, break and left, which its own buttons lead to.
export default function AppSampleClock({ searchParams }: Props) {
  return (
    <Suspense>
      <Sample searchParams={searchParams} />
    </Suspense>
  );
}

async function Sample({ searchParams }: Pick<Props, "searchParams">) {
  await connection();
  const { state } = await searchParams;
  const at = typeof state === "string" ? state : undefined;
  return (
    <ClockView
      data={demoClock(at, new Date(), false, undefined)}
      ownPay={demoOwnPay(
        demoRecords,
        "2026-11",
        undefined,
        at === "working" || at === "break",
      )}
      actions={{
        clockIn: sampleWork,
        clockOut: sampleLeave,
        startBreak: sampleBreak,
        endBreak: sampleWork,
        undoClockOut: sampleWork,
      }}
      paths={{
        clock: "/design/app/clock",
        history: "/design/shell/clock/history",
        team: "/design/shell/clock/team",
        code: "/design/shell/clock/code",
        pay: "/design/shell/clock/pay",
      }}
      wording={baseWording}
    />
  );
}
