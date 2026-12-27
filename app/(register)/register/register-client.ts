import {
  REGISTER_ANSWERS,
  type RegisterQuestion,
  type RegisterWriteInput,
  registerReadHref,
  registerWriteAnswer,
} from "@domain/register-sync";
import type { z } from "zod";

/*
 * The register's calls from the browser (R2): each answers in words the
 * screen can say, and never throws. A write that got no answer may have been
 * recorded, so it says "offline" and is sent again as it was.
 */

/** Past this the counter is told, and the seller presses again. */
const WAIT_MS = 15_000;

export type WriteAnswer = z.infer<typeof registerWriteAnswer>;

const offline: WriteAnswer = { ok: false, failure: "offline", sale: null };

export async function sendWrite(
  business: string,
  user: string,
  write: RegisterWriteInput,
): Promise<WriteAnswer> {
  try {
    const response = await fetch("/register-write", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ business, user, write }),
      signal: AbortSignal.timeout(WAIT_MS),
    });
    const answer = registerWriteAnswer.safeParse(await response.json());
    return answer.success ? answer.data : offline;
  } catch {
    return offline;
  }
}

type Answers = {
  [K in keyof typeof REGISTER_ANSWERS]: z.infer<(typeof REGISTER_ANSWERS)[K]>;
};

type Read<T> =
  | { ok: true; value: T }
  /** The status that refused it; null when nothing answered. */
  | { ok: false; status: number | null };

export async function readRegister<Q extends RegisterQuestion>(
  business: string,
  user: string,
  asked: Q,
): Promise<Read<Answers[Q["ask"]]>> {
  try {
    const response = await fetch(registerReadHref(business, user, asked), {
      cache: "no-store",
      signal: AbortSignal.timeout(WAIT_MS),
    });
    if (!response.ok) return { ok: false, status: response.status };
    const answer = REGISTER_ANSWERS[asked.ask].safeParse(await response.json());
    return answer.success
      ? { ok: true, value: answer.data as Answers[Q["ask"]] }
      : { ok: false, status: null };
  } catch {
    return { ok: false, status: null };
  }
}
