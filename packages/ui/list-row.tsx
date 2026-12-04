import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ComponentProps, MouseEvent, ReactNode } from "react";
import { cn } from "./cn";

type Content = {
  title: ReactNode;
  subtitle?: ReactNode;
  /** Icon, initials or an Avatar at the start of the row. */
  leading?: ReactNode;
  /** Badge, time or value at the end of the row. */
  trailing?: ReactNode;
  /**
   * The row whose content is shown now, beside the list: a bar in the
   * business's colour at its start, and on a link or button `aria-current`,
   * so screen readers say so too. "wide": the bar alone, and only from the
   * tablet up (`md`), drawn by CSS: for a list that has something beside it
   * only there, drawn before the page knows its width (the server's HTML),
   * whose `aria-current` waits until it does (`true`).
   */
  current?: boolean | "wide";
  className?: string;
};

/** What only a row that sends its form has. */
type NoSubmit = { submit?: never; name?: never; value?: never };

/**
 * Dimmed, and it takes no press, for as long as it can't help. "focusable"
 * keeps it where the focus can reach it, for a row the focus comes back to
 * while it can't help (a role change waiting for its undo): no `disabled`,
 * `aria-disabled` instead, and a press does nothing.
 */
type RowDisabled = boolean | "focusable";

/** What a button row has: dimmed, or on its way. */
type ButtonRow = {
  disabled?: RowDisabled;
  /** On its way (a switch of business): `aria-busy`, its spinner the caller's. */
  busy?: boolean;
};

/**
 * A link row's plain press, before the app goes to `href` (next/link's
 * `onNavigate`): `preventDefault()` keeps the app where it is, for a screen
 * that shows what the row leads to itself. Never called for a press that
 * opens a new tab or window (ctrl, cmd, shift, a middle click), which goes
 * to `href` as any link does. A function, so only a client part passes it.
 */
export type ListRowNavigate = (event: { preventDefault(): void }) => void;

export type ListRowProps = Content &
  (
    | ({
        href: string;
        onNavigate?: ListRowNavigate;
        onClick?: never;
        disabled?: never;
        busy?: never;
      } & NoSubmit)
    | ({
        /** Gets the click, whose `currentTarget` is the row, to focus later. */
        onClick: (event: MouseEvent<HTMLButtonElement>) => void;
        href?: never;
        onNavigate?: never;
      } & ButtonRow &
        NoSubmit)
    | ({
        /**
         * Sends the form it is in, with `name` and `value` when given: a row
         * that works before the page's script has loaded, as a server
         * action's form does.
         */
        submit: true;
        name?: string;
        value?: string;
        href?: never;
        onNavigate?: never;
        onClick?: never;
      } & ButtonRow)
    | ({
        href?: never;
        onNavigate?: never;
        onClick?: never;
        disabled?: never;
        busy?: never;
      } & NoSubmit)
  );

const base =
  "relative flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-start not-first:before:absolute not-first:before:end-0 not-first:before:top-0 not-first:before:h-px not-first:before:bg-line not-first:before:content-['']";
const focusClass =
  "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent";
const interactiveClass = `transition-colors duration-150 ease-calm hover:bg-surface-2 active:bg-surface-3 ${focusClass}`;
// The current row's bar, which keeps every colour of the row readable.
const currentClass =
  "after:absolute after:inset-y-2 after:start-0 after:w-1 after:rounded-full after:bg-accent after:content-['']";
// The same bar from the tablet up only (`current="wide"`).
const currentWideClass =
  "md:after:absolute md:after:inset-y-2 md:after:start-0 md:after:w-1 md:after:rounded-full md:after:bg-accent md:after:content-['']";

/** One row of a list. A link or button when it leads somewhere, plain otherwise. */
export function ListRow({
  title,
  subtitle,
  leading,
  trailing,
  href,
  onNavigate,
  onClick,
  submit,
  name,
  value,
  disabled = false,
  busy = false,
  current = false,
  className,
}: ListRowProps) {
  const interactive =
    href !== undefined || onClick !== undefined || submit === true;
  // The separator starts at the text, as in a grouped list; the current row
  // has its bar.
  const row = cn(
    base,
    leading ? "not-first:before:start-[68px]" : "not-first:before:start-4",
    current === true && currentClass,
    current === "wide" && currentWideClass,
  );
  const ariaCurrent = current === true ? "true" : undefined;
  // A row the focus can still reach shows where it is, and nothing else.
  const pressClass = disabled
    ? cn("opacity-50", disabled === "focusable" && focusClass)
    : interactiveClass;
  const buttonProps = {
    disabled: disabled === true,
    "aria-disabled": disabled === "focusable" ? true : undefined,
    "aria-busy": busy || undefined,
    "aria-current": ariaCurrent,
  } as const;
  // A row waiting with the focus on it takes no press, a submit included.
  const refuse =
    disabled === "focusable"
      ? (event: MouseEvent<HTMLButtonElement>) => event.preventDefault()
      : undefined;
  const content = (
    <>
      {leading ? (
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-2 font-medium text-ink-2 text-sm [&_svg]:size-5">
          {leading}
        </span>
      ) : null}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-medium text-ink">{title}</span>
        {subtitle ? (
          <span className="text-ink-2 text-sm">{subtitle}</span>
        ) : null}
      </span>
      {trailing ? <span className="shrink-0">{trailing}</span> : null}
      {interactive ? (
        <ChevronRight
          aria-hidden="true"
          className="size-5 shrink-0 text-ink-2 rtl:-scale-x-100"
        />
      ) : null}
    </>
  );

  if (href !== undefined) {
    return (
      <Link
        href={href}
        onNavigate={onNavigate}
        aria-current={ariaCurrent}
        className={cn(row, interactiveClass, className)}
      >
        {content}
      </Link>
    );
  }
  if (submit) {
    return (
      <button
        type="submit"
        name={name}
        value={value}
        {...buttonProps}
        onClick={refuse}
        className={cn(row, pressClass, className)}
      >
        {content}
      </button>
    );
  }
  if (onClick) {
    return (
      <button
        type="button"
        onClick={refuse ?? onClick}
        {...buttonProps}
        className={cn(row, pressClass, className)}
      >
        {content}
      </button>
    );
  }
  return <div className={cn(row, className)}>{content}</div>;
}

/** A grouped list: one soft card, with hairlines between its rows. */
export function ListGroup({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-card bg-surface shadow-card",
        className,
      )}
      {...props}
    />
  );
}
