"use client";

import type { FileFilter as FileChoice, FileTag } from "@domain/file-holders";
import { announce } from "@ui/announcer";
import { Button } from "@ui/button";
import { Card, CardText } from "@ui/card";
import { cn } from "@ui/cn";
import { Segmented } from "@ui/segmented";
import { useFocusWhenGone } from "@ui/use-focus-after";
import {
  createContext,
  type ReactNode,
  use,
  useEffect,
  useRef,
  useState,
} from "react";

/*
 * The team's filter of the hiring files (profile H6b-2): everyone, the
 * files missing details, or an open 101, the same choice over the phone's
 * and the tablet's lists and the desktop's table. Each row says which it
 * shows under (`fileFilterTags`, from what the viewer sees, worked out on
 * the server); invites, owners and the accountant have no file, so they
 * show under "כולם" alone. The choice isn't kept: a reload shows everyone.
 */

type Filtering = {
  choice: FileChoice;
  choose: (choice: FileChoice) => void;
  /** How many rows show under each choice. */
  counts: Record<FileTag, number>;
};

const FilterContext = createContext<Filtering | null>(null);

/** The choice, over what it filters. */
export function FileFilter({
  counts,
  initial = "all",
  children,
}: {
  counts: Record<FileTag, number>;
  /**
   * The choice it opens with: everyone, since none is kept. Another only
   * where a drawing starts from one already made (the tests).
   */
  initial?: FileChoice;
  children: ReactNode;
}) {
  const [choice, choose] = useState<FileChoice>(initial);
  return (
    <FilterContext value={{ choice, choose, counts }}>{children}</FilterContext>
  );
}

/** The filter's choice, "all" outside one (no file shows). */
export function useFileChoice(): FileChoice {
  return use(FilterContext)?.choice ?? "all";
}

/** Whether the choice shows nobody: never under "כולם" or outside a filter. */
function useShowsNobody(): boolean {
  const filtering = use(FilterContext);
  const choice = filtering?.choice ?? "all";
  return choice !== "all" && filtering?.counts[choice] === 0;
}

/**
 * The phone's and the tablet's lists: on a tablet the invites and the
 * members side by side (`columns={2}`), or one list across, capped. Under
 * any choice but "כולם" the invites go (they have no file), so the members
 * take one list across as well, with no empty column beside it. Hidden
 * under a choice that shows nobody (`FileFiltered`).
 */
export function FileColumns({
  columns,
  className,
  children,
}: {
  columns: 1 | 2;
  className: string;
  children: ReactNode;
}) {
  const choice = useFileChoice();
  const nobody = useShowsNobody();
  return (
    <div
      className={cn(
        className,
        columns === 2 && choice === "all" ? "md:grid-cols-2" : "md:max-w-2xl",
      )}
      hidden={nobody}
    >
      {children}
    </div>
  );
}

/** The desktop's table: hidden under a choice that shows nobody (`FileFiltered`). */
export function FileTable({
  className,
  children,
}: {
  className: string;
  children: ReactNode;
}) {
  const nobody = useShowsNobody();
  return (
    <div className={className} hidden={nobody}>
      {children}
    </div>
  );
}

/**
 * "כולם · חסרים פרטים · 101 פתוח" (the last only while the business takes
 * the 101 in the app): no counts on the choices, so it fits a phone; each
 * row already says what is missing.
 */
export function FileFilterChoice({
  label,
  options,
}: {
  label: string;
  options: { value: FileChoice; label: string }[];
}) {
  const filtering = use(FilterContext);
  if (!filtering) return null;
  return (
    <Segmented
      label={label}
      options={options}
      value={filtering.choice}
      onChange={filtering.choose}
      className="w-full md:w-auto md:self-start"
    />
  );
}

/** A row, while the choice shows it: under "כולם" always, else by its tags. */
export function FileShown({
  tags,
  children,
}: {
  tags: readonly FileTag[];
  children: ReactNode;
}) {
  const choice = useFileChoice();
  return choice === "all" || tags.includes(choice) ? children : null;
}

/**
 * The filter's choice pressed now: where "הצגת את כולם" leaves the focus
 * once it went, on "כולם", the choice it made. The filter is the screen's
 * one choice (`Segmented`, a fieldset of pressed buttons), above the lists.
 */
export const CHOSEN = 'main fieldset button[aria-pressed="true"]';

/**
 * Whether the choice made now, from `before`, is said: one that shows
 * nobody, as it is made, since its press says only that it is pressed and
 * the lists going say nothing. Never "כולם", a choice that shows someone
 * (their rows are there), or the same choice drawn again.
 */
export function saysNobody(
  before: FileChoice,
  now: FileChoice,
  counts: Record<FileTag, number>,
): now is FileTag {
  return now !== before && now !== "all" && counts[now] === 0;
}

/**
 * The lists and the table, and above them, when the choice shows nobody,
 * what that means ("לאף אחד לא חסרים פרטים לשכר.") and the way back to
 * everyone; the announcer says that line as the choice is made. Under such
 * a choice the lists and the table are hidden, not taken away (`FileColumns`
 * and `FileTable` say `hidden`), so what they hold is still there after
 * "הצגת את כולם": a list opened past its first 40 (`TeamPeople`), a row
 * whose first link was made here. A deletion held for its undo goes on
 * waiting, as under a choice that shows someone. Under "כולם" or such a
 * choice nothing is drawn of its own: no element, and no `<Activity>`,
 * whose boundary would mark the HTML and put off hydrating the lists to a
 * later pass.
 */
export function FileFiltered({
  empty,
  showAll,
  children,
}: {
  empty: Record<FileTag, string>;
  showAll: string;
  children: ReactNode;
}) {
  const filtering = use(FilterContext);
  const choice = filtering?.choice ?? "all";
  const nobody = useShowsNobody();
  // The choice last drawn: a new one that shows nobody is said once.
  const before = useRef(choice);
  useEffect(() => {
    const was = before.current;
    before.current = choice;
    if (filtering && saysNobody(was, choice, filtering.counts)) {
      announce(empty[choice]);
    }
  }, [choice, filtering, empty]);
  return (
    <>
      {nobody && choice !== "all" ? (
        <NobodyShown
          line={empty[choice]}
          showAll={showAll}
          onShowAll={() => filtering?.choose("all")}
        />
      ) : null}
      {children}
    </>
  );
}

/**
 * A choice that shows nobody: its line and "הצגת את כולם". A part of its
 * own, so it watches the focus from whenever it appears: pressed by a key
 * or a screen reader, the press goes with the card, and the focus goes on
 * to "כולם" (`CHOSEN`), never the page's body.
 */
function NobodyShown({
  line,
  showAll,
  onShowAll,
}: {
  line: string;
  showAll: string;
  onShowAll: () => void;
}) {
  const back = useRef<HTMLButtonElement>(null);
  useFocusWhenGone(back, () => [CHOSEN]);
  return (
    <Card padding="lg" className="flex flex-col gap-3 md:max-w-2xl">
      <CardText>{line}</CardText>
      <Button
        ref={back}
        variant="secondary"
        className="self-start"
        onClick={onShowAll}
      >
        {showAll}
      </Button>
    </Card>
  );
}
