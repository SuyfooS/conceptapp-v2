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

/** The answer, or undefined when it couldn't be read or isn't theirs. */
export async function askRegister<Q extends RegisterQuestion>(
  business: string,
  asked: Q,
): Promise<Answers[Q["ask"]] | undefined> {
  try {
    const response = await fetch(registerReadHref(business, asked), {
      cache: "no-store",
      signal: AbortSignal.timeout(WAIT_MS),
    });
    if (!response.ok) return undefined;
    const answer = REGISTER_ANSWERS[asked.ask].safeParse(await response.json());
    return answer.success ? (answer.data as Answers[Q["ask"]]) : undefined;
  } catch {
    return undefined;
  }
}
