import "server-only";
import {
  type EndedSwap,
  endedSwapOf,
  type ShiftSwap,
  type SwapFailure,
  swapFailureOf,
} from "@domain/swaps";
import { allPages } from "./pages";
import { createAdminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";

/**
 * A business's live shift swaps (open, or taken and waiting for a
 * manager), as the signed-in person may read them (RLS: active members of
 * the business, and "view as"). A live one always has its shift
 * (`shift_swaps_live_shift`, 20261115000200_swap_history.sql); only a
 * request no longer waiting outlives its shift, and `getEndedSwaps` reads
 * those. A live one can outlive the day of its shift, though: the shift
 * stays, and nothing ends a request nobody took.
 */
export async function getLiveSwaps(businessId: string): Promise<ShiftSwap[]> {
  const supabase = await createClient();
  // Page by page (the measuring plan's F1): a request nobody took stays live
  // after its shift has passed, so a business's live requests only grow, and
  // past PostgREST's 1000 rows one read would come back short without a word.
  const data = await allPages((first, last) =>
    supabase
      .from("shift_swaps")
      .select("id, shift_id, requested_by, taken_by, status")
      .eq("business_id", businessId)
      .in("status", ["open", "taken"])
      .order("created_at")
      .order("id")
      .range(first, last),
  );
  return data.flatMap((row) =>
    (row.status === "open" || row.status === "taken") && row.shift_id
      ? [
          {
            id: row.id,
            shiftId: row.shift_id,
            requestedBy: row.requested_by,
            takenBy: row.taken_by,
            status: row.status,
          },
        ]
      : [],
  );
}

/**
 * The business's swap requests that no longer wait (approved, declined, or
 * cancelled, with why), on shifts from `fromDay` on by the shift each asked
 * for (`shift_swaps.shift`, which outlives the shift), as the signed-in
 * person may read them (RLS: its staff, and "view as"). Newest first, at
 * most 200.
 */
export async function getEndedSwaps(
  businessId: string,
  fromDay: string,
): Promise<EndedSwap[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("shift_swaps")
    .select(
      "id, shift_id, shift, requested_by, taken_by, status, cancelled_because, decided_by, created_at",
    )
    .eq("business_id", businessId)
    .in("status", ["approved", "declined", "cancelled"])
    .gte("shift->>day", fromDay)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  return data.flatMap((row) => {
    const swap = endedSwapOf(row);
    return swap ? [swap] : [];
  });
}

export type SwapResult = { ok: true } | { ok: false; failure: SwapFailure };

async function call(
  run: () => PromiseLike<{
    error: { code?: string; message: string; hint?: string | null } | null;
  }>,
): Promise<SwapResult> {
  const { error } = await run();
  if (!error) return { ok: true };
  const failure = swapFailureOf(error.code, error.message, error.hint);
  if (failure === "failed") console.error("shift swap failed", error.message);
  return { ok: false, failure };
}

/*
 * The steps of a swap, with the secret key (`public.request_shift_swap`,
 * `take_shift_swap`, `cancel_shift_swap`). The database checks every rule
 * for `actorId`; callers make sure the actor is the signed-in person and
 * not viewing as someone else.
 */

/** `actorId` asks to give away their shift. */
export const requestShiftSwap = (actorId: string, shiftId: string) =>
  call(() =>
    createAdminClient().rpc("request_shift_swap", {
      actor: actorId,
      shift: shiftId,
    }),
  );

/** `actorId` takes a colleague's open request; a manager decides next. */
export const takeShiftSwap = (actorId: string, swapId: string) =>
  call(() =>
    createAdminClient().rpc("take_shift_swap", {
      actor: actorId,
      swap: swapId,
    }),
  );

/** The person who asked withdraws, until a manager decides. */
export const cancelShiftSwap = (actorId: string, swapId: string) =>
  call(() =>
    createAdminClient().rpc("cancel_shift_swap", {
      actor: actorId,
      swap: swapId,
    }),
  );

/**
 * A manager or owner approves (the colleague takes the worker's place) or
 * declines a taken request. The database checks every rule again.
 */
export const decideShiftSwap = (
  actorId: string,
  swapId: string,
  approve: boolean,
) =>
  call(() =>
    createAdminClient().rpc("decide_shift_swap", {
      actor: actorId,
      swap: swapId,
      approve,
    }),
  );
