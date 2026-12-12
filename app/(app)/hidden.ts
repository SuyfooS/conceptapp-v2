import { getHiddenFrom } from "@db/hidden";
import type { HiddenFrom } from "@domain/permissions";
import { cache } from "react";
import { currentMember } from "./member";

/**
 * Who in the signed-in person's business doesn't see a module area, once per
 * request (`getHiddenFrom`, the roles plan's R13b-2), for the screens that
 * pick people. Nobody when it can't be read (only its code is logged): a
 * picker then offers everyone, as it did before areas could be hidden, and
 * the database still gives nobody what their role doesn't see.
 */
export const currentHiddenFrom = cache(async (): Promise<HiddenFrom> => {
  const membership = (await currentMember())?.membership;
  if (!membership) return new Map();
  try {
    return await getHiddenFrom(membership.business.id);
  } catch (error) {
    const code =
      error && typeof error === "object" && "code" in error
        ? String((error as { code: unknown }).code)
        : "without a code";
    console.error("reading who doesn't see an area failed", code);
    return new Map();
  }
});
