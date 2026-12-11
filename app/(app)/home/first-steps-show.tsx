"use client";

import { cn } from "@ui/cn";
import { ListGroup, ListRow } from "@ui/list-row";
import { ListChecks } from "lucide-react";
import { useActionState } from "react";

/** What bringing the steps back answers when it couldn't; success leaves for Today. */
export type ShowFirstStepsResult = { failed: true } | null;

/**
 * "החזרת הצעדים הראשונים" on the owner's profile, once they hid the first
 * steps and some are still left: one press brings the card back on all
 * their devices and opens Today, where it is. If it couldn't, the row stays
 * and a line says so.
 */
export function ShowFirstStepsRow({
  action,
  title,
  hint,
  failed,
  className,
}: {
  action: () => Promise<ShowFirstStepsResult>;
  title: string;
  /** How many steps are left, in words. */
  hint: string;
  /** What the row says when it couldn't bring them back. */
  failed: string;
  className?: string;
}) {
  const [state, run, pending] = useActionState(action, null);
  return (
    <form action={run} className={cn("min-w-0", className)}>
      {state?.failed ? (
        <p role="alert" className="px-1 pb-2 text-base text-danger">
          {failed}
        </p>
      ) : null}
      <ListGroup>
        <ListRow
          submit
          busy={pending}
          leading={<ListChecks />}
          title={title}
          subtitle={hint}
        />
      </ListGroup>
    </form>
  );
}
