"use client";

import { useRef, useState, useTransition } from "react";
import { Button } from "./button";
import type { FocusCandidate } from "./focus-after";
import { Spinner } from "./spinner";
import { useFocusWhenGone } from "./use-focus-after";

/**
 * The hairline row the press sits in under a card's rows. The line starts at the
 * rows' padding, where the lines between rows without an avatar start; rows with
 * an avatar start theirs after it, so above the press it reaches a little further.
 */
const PRESS_ROW =
  "relative px-4 pt-2 pb-3 before:absolute before:start-4 before:end-0 before:top-0 before:h-px before:bg-line";

export type ShowRestProps = {
  /** What a press draws, with how many: the screen's words, the press's only text. */
  label: string;
  /**
   * Drawing the rest: busy (`aria-busy`, its spinner) and dimmed, while it
   * keeps the focus (`aria-disabled`, never `disabled`, which would drop
   * the focus to the page until the rest are drawn). A press meanwhile does
   * nothing.
   */
  showing: boolean;
  /** The press: the screen's window opens (`useShowRest`'s `show`). */
  onShow: () => void;
  /**
   * Where the focus goes when the press goes while it holds it (a
   * keyboard's or a screen reader's press), in order: the first row it
   * drew, else whichever row now stands there; the page's title after
   * them. Read once it is gone (`useFocusWhenGone`).
   */
  focusAfter: () => readonly FocusCandidate[];
  /**
   * In a row of its own, with the rows' hairline above it: a `div` under a
   * list or a table inside its card, an `li` as an item of the list.
   * Without it, the press alone: in a table's cell, or under a card.
   */
  row?: "div" | "li";
  /** `ghost` inside a card (the default), `secondary` on the page under one. */
  variant?: "ghost" | "secondary";
  /** The press's own classes, Button's: `w-full` to fill its row or card. */
  className?: string;
} & {
  /**
   * Marks on the button, where a screen's checks and the measuring find it
   * (`data-team-more`).
   */
  [mark: `data-${string}`]: string | undefined;
};

/**
 * The press under a long list's first rows that draws the rest, with how
 * many: the team's hours, availability, the team and a business in the
 * console. Pressed, it is busy at once while the screen draws the rest
 * (`useShowRest`). A part of its own, so it watches the focus from whenever
 * it appears: after a list read again brought more rows, too. Nothing folds
 * again, so no `aria-expanded`. Its words and marks are the screen's.
 */
export function ShowRest({
  label,
  showing,
  onShow,
  focusAfter,
  row,
  variant = "ghost",
  className,
  ...marks
}: ShowRestProps) {
  const button = useRef<HTMLButtonElement>(null);
  useFocusWhenGone(button, focusAfter);
  // The props in the order the screens' own presses gave them, so the
  // button's attributes come out in the same order: `type`, `class`, then
  // `aria-busy` in Button's place, the marks, `aria-disabled`.
  const press = (
    <Button
      ref={button}
      variant={variant}
      className={className}
      {...marks}
      aria-disabled={showing || undefined}
      aria-busy={showing || undefined}
      onClick={() => {
        if (!showing) onShow();
      }}
    >
      {showing ? <Spinner /> : null}
      {label}
    </Button>
  );
  if (row === "li") return <li className={PRESS_ROW}>{press}</li>;
  if (row === "div") return <div className={PRESS_ROW}>{press}</div>;
  return press;
}

/** A long list's window: whether it is open, whether it is drawing the rest, and its press. */
export type ShowRestState = {
  open: boolean;
  showing: boolean;
  show: () => void;
};

export type ShowRestOptions = {
  /**
   * Asked as the press comes: true draws the rest at once, outside a
   * transition. For a screen whose server action may be on its way: a
   * transition started then joins the action's lane and waits for its
   * answer, the server's and all.
   */
  atOnce?: () => boolean;
};

/**
 * The window's rule: the rest drawn in a transition, so the press says it
 * is busy within a frame however many are behind it; at once while
 * `atOnce()` says so. Exported for its test.
 */
export function drawTheRest(
  draw: () => void,
  start: (draw: () => void) => void,
  atOnce?: () => boolean,
): void {
  if (atOnce?.()) draw();
  else start(draw);
}

/**
 * A long list's window: closed until pressed, then open for as long as the
 * screen is kept; busy while the rest are drawn. A screen with two shapes
 * holds one per shape, so a press on a phone never draws the table its
 * width hides. `show` is made anew each drawing, so `atOnce` is the one
 * the press came from.
 */
export function useShowRest({ atOnce }: ShowRestOptions = {}): ShowRestState {
  const [open, setOpen] = useState(false);
  const [showing, start] = useTransition();
  return {
    open,
    showing,
    show: () => drawTheRest(() => setOpen(true), start, atOnce),
  };
}
