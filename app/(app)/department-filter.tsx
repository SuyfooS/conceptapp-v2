"use client";

import { ChoiceMenu } from "@ui/choice-menu";
import { cn } from "@ui/cn";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

/**
 * A department filter beside a screen's content: a menu, "כל המחלקות / מטבח
 * / בר", rather than a row of pills, since a business may have many. Lists
 * (L6) and analytics (A5b) draw it. Choosing one opens the screen for that
 * department (`hrefs`, by key); the choice shows at once, and the filter reads
 * as busy until the screen arrives. Choosing the one shown does nothing. The
 * menu is named with what it shows (`names`, by key: the word beside it,
 * then the choice), the new choice included while the screen loads.
 */
export function DepartmentFilter({
  label,
  value,
  options,
  hrefs,
  names,
  buttonClassName,
}: {
  /** "מחלקה", beside the menu. */
  label: string;
  value: string;
  options: { key: string; label: string }[];
  hrefs: Record<string, string>;
  /** The menu's name for each choice, by key ("מחלקה: מטבח"). */
  names: Record<string, string>;
  /** The menu's button, where a screen draws it otherwise (a pill). */
  buttonClassName?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [picked, setPicked] = useState(value);
  const shown = pending ? picked : value;
  return (
    <div
      aria-busy={pending || undefined}
      className={cn(
        "flex flex-wrap items-center gap-x-2 px-1 transition-opacity duration-150 motion-reduce:transition-none",
        pending && "opacity-70",
      )}
    >
      <span aria-hidden="true" className="text-base text-ink-2">
        {label}
      </span>
      <ChoiceMenu
        label={names[shown] ?? label}
        value={shown}
        options={options}
        className={cn("text-base text-ink", buttonClassName)}
        onChange={(key) => {
          const href = hrefs[key];
          if (!href || key === shown) return;
          setPicked(key);
          start(() => router.push(href));
        }}
      />
    </div>
  );
}
