"use server";

import { redirect } from "next/navigation";
import type { ClockActionResult } from "../../../(app)/clock/clock-types";

// Stand-ins for the sample's clock, as the shell demo's: they keep nothing and
// move to the state the real action would leave, inside the sample.

const CLOCK = "/design/app/clock";

export async function sampleWork(): Promise<ClockActionResult> {
  redirect(`${CLOCK}?state=working`);
}

export async function sampleLeave(): Promise<ClockActionResult> {
  redirect(`${CLOCK}?state=left`);
}

export async function sampleBreak(): Promise<ClockActionResult> {
  redirect(`${CLOCK}?state=break`);
}
