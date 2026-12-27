import { Check, Search } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "./cn";

/*
 * The register's own look (the sample at /design/register): a tablet at the
 * counter, read from a step away and pressed in a hurry. A bar in the
 * business's colour across the top with white pills on it, large white cards
 * under it, and tiles for what is sold.
 */

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const card = "pressable rounded-card bg-surface shadow-card";

/**
 * The bar across the top: the way back and what is about the order at its
 * start, the actions in the middle, which register this is at its end.
 */
export function RegisterBar({
  start,
  center,
  end,
}: {
  start: ReactNode;
  center?: ReactNode;
  end?: ReactNode;
}) {
  return (
    <header className="register-bar px-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-4 xl:px-6">
      <div className="mx-auto flex max-w-[96rem] items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-2">{start}</div>
        {center ? (
          <div className="flex items-center gap-2">{center}</div>
        ) : null}
        {end ? <div className="flex items-center gap-2">{end}</div> : null}
      </div>
    </header>
  );
}

type BarPillProps = {
  icon: ReactNode;
  /** Its words; the whole name when `hint` is not there. */
  label: ReactNode;
  /** A second, quieter line ("הקשה להוספת שם"). */
  hint?: ReactNode;
  disabled?: boolean;
} & ({ href: string; onClick?: never } | { onClick: () => void; href?: never });

/** A white pill on the bar: one action, with its icon and its words. */
export function BarPill({ icon, label, hint, ...props }: BarPillProps) {
  const className = cn(
    "pressable inline-flex min-h-12 items-center gap-2.5 rounded-full bg-surface py-1 ps-3 pe-4 text-start font-semibold text-base text-ink",
    "focus-visible:outline-2 focus-visible:outline-current focus-visible:outline-offset-2 disabled:opacity-60",
  );
  const content = (
    <>
      <span aria-hidden="true" className="text-accent [&_svg]:size-6">
        {icon}
      </span>
      <span className="flex flex-col leading-tight">
        <span>{label}</span>
        {hint ? (
          <span className="font-normal text-ink-2 text-sm">{hint}</span>
        ) : null}
      </span>
    </>
  );
  return props.href !== undefined ? (
    <Link href={props.href} className={className}>
      {content}
    </Link>
  ) : (
    <button
      type="button"
      disabled={props.disabled}
      onClick={props.onClick}
      className={className}
    >
      {content}
    </button>
  );
}

/** Which register this is: its number in a circle, the business and its name. */
export function BarPlace({
  number,
  numberLabel,
  name,
  detail,
}: {
  number: number;
  /** Said before the number, to screen readers ("קופה מספר"). */
  numberLabel: string;
  name: string;
  detail: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex flex-col text-end leading-tight">
        <span className="font-semibold text-base">{name}</span>
        <span className="text-sm">{detail}</span>
      </div>
      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-surface font-bold text-accent text-lg">
        <span className="sr-only">{numberLabel} </span>
        {number}
      </span>
    </div>
  );
}

/** Somewhere to go, or something to do: its icon, its name and what is there. */
export function ActionCard({
  icon,
  title,
  text,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  text: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        card,
        focus,
        "flex min-h-32 w-full items-center gap-4 p-4 text-start xl:min-h-36 xl:p-6",
      )}
    >
      <span
        aria-hidden="true"
        className="grid size-14 shrink-0 place-items-center rounded-full bg-accent-soft text-accent [&_svg]:size-7"
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="font-bold text-lg">{title}</span>
        <span className="text-base text-ink-2">{text}</span>
      </span>
    </button>
  );
}

/** A new sale of one kind: a drawing (`@ui/register-pictures`) over its name. */
export function KindTile({
  picture,
  label,
  onClick,
}: {
  picture: ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        card,
        focus,
        "flex min-h-64 w-full flex-col items-center justify-center gap-5 p-4 text-center",
      )}
    >
      <span aria-hidden="true" className="w-52 max-w-full xl:w-64">
        {picture}
      </span>
      <span className="font-bold text-xl">{label}</span>
    </button>
  );
}

/** How many wait for one thing, and the way to them. */
export function CountCard({
  count,
  label,
  onClick,
}: {
  count: number;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        card,
        focus,
        "flex min-h-28 w-full items-center justify-center gap-5 p-4",
      )}
    >
      <span className="grid size-18 shrink-0 place-items-center rounded-full bg-accent-soft font-semibold text-xl tabular-nums">
        {count}
      </span>
      <span className="font-semibold text-lg">{label}</span>
    </button>
  );
}

/** One of a few to choose from, as a pill: a filter, a stretch of days. */
export function ChoicePill({
  label,
  pressed,
  onClick,
}: {
  label: string;
  pressed: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "pressable min-h-11 rounded-full px-4 font-medium text-base shadow-card transition-colors duration-150",
        focus,
        pressed ? "bg-accent text-accent-ink" : "bg-surface text-ink",
      )}
    >
      {label}
    </button>
  );
}

/** Looks through what is on the screen as it is typed, in one pill. */
export function SearchPill({
  label,
  value,
  autoFocus = false,
  onChange,
}: {
  /** Its name, also shown while it is empty. */
  label: string;
  value: string;
  autoFocus?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex min-h-12 w-full items-center gap-2 rounded-full bg-surface ps-5 pe-1 shadow-card focus-within:outline-2 focus-within:outline-accent focus-within:outline-offset-2">
      <span className="sr-only">{label}</span>
      <input
        type="search"
        autoComplete="off"
        // biome-ignore lint/a11y/noAutofocus: opened by its own press, to type in at once
        autoFocus={autoFocus}
        placeholder={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-11 w-full min-w-0 bg-transparent text-md outline-none placeholder:text-ink-2"
      />
      <span
        aria-hidden="true"
        className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-accent-ink [&_svg]:size-5"
      >
        <Search />
      </span>
    </label>
  );
}

/** A group of the menu beside its items; the one shown lifts, with a check. */
export function CategoryTile({
  label,
  pressed,
  className,
  onClick,
}: {
  label: string;
  pressed: boolean;
  className?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "pressable relative grid min-h-24 place-items-center rounded-card px-2 text-center",
        focus,
        pressed
          ? "bg-surface font-bold shadow-card"
          : "bg-surface-2 font-medium text-ink-2",
        className,
      )}
    >
      {pressed ? (
        <Check
          aria-hidden="true"
          className="absolute end-2.5 top-2.5 size-4 text-accent"
        />
      ) : null}
      {label}
    </button>
  );
}

/** Something to sell: one press adds it, or opens its choices. */
export function ProductCard({
  name,
  price,
  count,
  countLabel,
  soldOut = null,
  opens = false,
  onPick,
}: {
  name: string;
  /** In an LTR span. */
  price: ReactNode;
  /** How many the bill holds already. */
  count: number;
  /** Said after the count, to screen readers ("בחשבון"). */
  countLabel: string;
  /** Sold out, in these words: greyed, and it can't be added. */
  soldOut?: string | null;
  /** A press opens its choices. */
  opens?: boolean;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={soldOut !== null}
      aria-haspopup={opens ? "dialog" : undefined}
      onClick={onPick}
      className={cn(
        card,
        focus,
        "relative flex min-h-24 w-full flex-col items-center justify-center gap-1 px-3 py-4 text-center disabled:opacity-50",
      )}
    >
      {count > 0 ? (
        <span className="absolute end-2 top-2 grid min-w-7 place-items-center rounded-full bg-accent px-1.5 font-bold text-accent-ink text-sm leading-7 tabular-nums">
          {count}
          <span className="sr-only"> {countLabel}</span>
        </span>
      ) : null}
      <span className="font-semibold">{name}</span>
      <span className="register-price font-semibold text-base">
        {soldOut ?? price}
      </span>
    </button>
  );
}
