import Link from "next/link";
import type { ComponentProps, MouseEvent, ReactNode } from "react";
import { cn } from "./cn";
import { RowChevron } from "./row-chevron";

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

/*
 * The row's styles are classes of app/globals.css's components layer, written
 * once there rather than in every row a screen of people draws: `list-row`,
 * the hairline `row-line` (`row-line-lead` after a leading circle), `row-press`
 * (pointer, press and focus), `row-focus` (the focus alone), the current row's
 * bar `row-current` (`row-current-wide` from the tablet up), and inside it
 * `row-leading`, `row-text`, `row-title`, `row-sub` and RowChevron. A caller's
 * `className` is a utility, so it beats them in every state, the hover, press,
 * focus and hairline included, where it used to lose to those variants: a
 * caller that recolours a row that leads somewhere passes its `hover:` and
 * `active:` fills too.
 */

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
    "list-row",
    leading ? "row-line-lead" : "row-line",
    current === true && "row-current",
    current === "wide" && "row-current-wide",
  );
  const ariaCurrent = current === true ? "true" : undefined;
  // A row the focus can still reach shows where it is, and nothing else.
  const pressClass = disabled
    ? cn("opacity-50", disabled === "focusable" && "row-focus")
    : "row-press";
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
        // Its icon's size stays a utility: a class of the components layer
        // would lose to a size the caller's icon carries.
        <span className="row-leading [&_svg]:size-5">{leading}</span>
      ) : null}
      <span className="row-text">
        <span className="row-title">{title}</span>
        {subtitle ? <span className="row-sub">{subtitle}</span> : null}
      </span>
      {trailing ? <span className="shrink-0">{trailing}</span> : null}
      {interactive ? <RowChevron /> : null}
    </>
  );

  if (href !== undefined) {
    return (
      <Link
        href={href}
        onNavigate={onNavigate}
        aria-current={ariaCurrent}
        className={cn(row, "row-press", className)}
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
export function ListGroup({
  glass = false,
  className,
  ...props
}: ComponentProps<"div"> & {
  /** In glass, for the one group of a screen that waits for the person. */
  glass?: boolean;
}) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-card",
        glass ? "liquid" : "bg-surface shadow-card",
        className,
      )}
      {...props}
    />
  );
}
