import { ChevronRight, Delete, Search } from "lucide-react";
import Link from "next/link";
import type { ReactNode, Ref } from "react";
import { cn } from "./cn";
import { Stepper } from "./stepper";

/*
 * The register's parts (the sample at /design/register): the app's own look,
 * on a tablet at the counter, read from a step away and pressed in a hurry.
 * Large titles over the page's wash of colour, soft white cards, one card in
 * the business's colour, and tiles for what is sold.
 */

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const card = "pressable rounded-card bg-surface shadow-card";

/**
 * The top of a screen: the way back, what the screen is in the app's large
 * title, and its actions beside it. No bar of its own: the page's wash of
 * colour runs behind it.
 */
export function RegisterHeader({
  back,
  eyebrow,
  title,
  headingRef,
  children,
}: {
  back: ReactNode;
  eyebrow: ReactNode;
  title: ReactNode;
  /** The title takes the focus as its screen opens. */
  headingRef?: Ref<HTMLHeadingElement>;
  children?: ReactNode;
}) {
  return (
    <header className="px-6 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-2 xl:px-10 xl:pt-[calc(env(safe-area-inset-top)+1.75rem)]">
      <div className="mx-auto flex max-w-[90rem] flex-wrap items-center gap-x-4 gap-y-3">
        {back}
        <div className="me-auto flex min-w-0 flex-col">
          <p className="text-base text-ink-2">{eyebrow}</p>
          <h1
            ref={headingRef}
            tabIndex={-1}
            data-focus-landing=""
            className="font-bold text-2xl outline-none"
          >
            {title}
          </h1>
        </div>
        {children ? (
          <div className="flex flex-wrap items-center gap-2">{children}</div>
        ) : null}
      </div>
    </header>
  );
}

type HeaderPillProps = {
  icon: ReactNode;
  /** Its words; the whole name when `hint` is not there. */
  label: ReactNode;
  /** A second, quieter line ("הקשה להוספת שם"). */
  hint?: ReactNode;
  disabled?: boolean;
} & ({ href: string; onClick?: never } | { onClick: () => void; href?: never });

/** A white pill in the header: one action, with its icon and its words. */
export function HeaderPill({ icon, label, hint, ...props }: HeaderPillProps) {
  const className = cn(
    "pressable inline-flex min-h-12 items-center gap-2.5 rounded-full bg-surface py-1 ps-3 pe-4 text-start font-semibold text-base text-ink shadow-card",
    "focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 disabled:opacity-60",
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
        "flex min-h-22 w-full items-center gap-4 p-4 text-start xl:px-5",
      )}
    >
      <span
        aria-hidden="true"
        className="grid size-12 shrink-0 place-items-center rounded-[15px] bg-accent-soft text-accent [&_svg]:size-6 [&_svg]:stroke-[1.8]"
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-semibold">{title}</span>
        <span className="text-base text-ink-2">{text}</span>
      </span>
      <ChevronRight
        aria-hidden="true"
        className="size-5 shrink-0 text-ink-2 rtl:-scale-x-100"
      />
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
        "flex min-h-52 w-full flex-col items-center justify-center gap-4 p-3 text-center text-ink",
      )}
    >
      <span aria-hidden="true" className="w-44 max-w-full xl:w-56">
        {picture}
      </span>
      <span className="font-bold text-md xl:text-lg">{label}</span>
    </button>
  );
}

/** How many wait for one thing, and the way to them: the app's Tile, pressed. */
export function CountCard({
  icon,
  count,
  label,
  tone,
  onClick,
}: {
  icon: ReactNode;
  count: number;
  label: string;
  tone: "warning" | "accent";
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(card, focus, "flex w-full flex-col p-4 text-start")}
    >
      <span
        aria-hidden="true"
        className={cn(
          "grid size-11 place-items-center rounded-[14px] [&_svg]:size-6 [&_svg]:stroke-[1.8]",
          tone === "warning"
            ? "bg-warning-soft text-warning"
            : "bg-accent-soft text-accent",
        )}
      >
        {icon}
      </span>
      <span className="mt-3 font-bold text-2xl tabular-nums">{count}</span>
      <span className="text-base text-ink-2">{label}</span>
    </button>
  );
}

/** One of a few to choose from, as a pill: a filter, a stretch of days. */
export function ChoicePill({
  label,
  pressed,
  onClick,
}: {
  label: ReactNode;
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

/** A group of the menu beside its items; the one shown is filled. */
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
        "pressable grid min-h-20 place-items-center rounded-card px-2 text-center shadow-card transition-colors duration-150",
        focus,
        pressed
          ? "bg-accent font-bold text-accent-ink"
          : "bg-surface font-medium text-ink",
        className,
      )}
    >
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

/** One way to pay, large enough to press without looking twice. */
export function MethodCard({
  icon,
  label,
  hint,
  pressed,
  disabled = false,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  hint: string;
  pressed: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "pressable flex min-h-36 w-full flex-col items-start gap-3 rounded-card p-4 text-start transition-colors duration-150 disabled:opacity-50",
        focus,
        pressed ? "bg-accent text-accent-ink" : "bg-surface-2 text-ink",
      )}
    >
      <span
        aria-hidden="true"
        className="grid size-12 shrink-0 place-items-center rounded-[15px] bg-surface text-accent [&_svg]:size-6 [&_svg]:stroke-[1.8]"
      >
        {icon}
      </span>
      <span className="mt-auto flex min-w-0 flex-col">
        <span className="font-bold">{label}</span>
        <span className={cn("text-base", !pressed && "text-ink-2")}>
          {hint}
        </span>
      </span>
    </button>
  );
}

/** A share of a bill and what it comes to ("חצי", 47.00). */
export function ShareTile({
  label,
  sum,
  pressed,
  onClick,
}: {
  label: string;
  /** In an LTR span. */
  sum: ReactNode;
  pressed: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "pressable flex min-h-16 flex-col items-center justify-center rounded-control px-1 text-center transition-colors duration-150",
        focus,
        pressed ? "bg-accent text-accent-ink" : "bg-surface-2 text-ink",
      )}
    >
      <span className="font-bold">{label}</span>
      <span className="text-sm">{sum}</span>
    </button>
  );
}

/** Each coin and note in the colour people know it by, from the tokens. */
const PIECE_LOOK: Record<number, string> = {
  10: "bg-warning-soft text-ink",
  50: "bg-warning-soft text-ink",
  100: "bg-surface-3 text-ink",
  200: "bg-surface-3 text-ink",
  500: "bg-surface-3 text-ink",
  1000: "bg-warning-soft text-ink outline-6 outline-surface-3 -outline-offset-6",
  2000: "bg-danger text-bg",
  5000: "bg-success text-bg",
  10000: "bg-warning text-bg",
  20000: "bg-chart-1 text-bg",
};

/**
 * A coin or a note and how many were handed over: a press on it adds one,
 * and the count under it goes both ways. Drawn, never a copy of the money.
 */
export function CashPiece({
  agorot,
  addLabel,
  countLabel,
  lessLabel,
  moreLabel,
  count,
  onCount,
}: {
  agorot: number;
  addLabel: string;
  countLabel: string;
  lessLabel: string;
  moreLabel: string;
  count: number;
  onCount: (count: number) => void;
}) {
  const note = agorot >= 2000;
  return (
    <div
      className={cn(
        "flex w-full flex-col items-center gap-3 rounded-card bg-surface p-3 shadow-card",
        count > 0 && "outline-2 outline-accent",
      )}
    >
      <button
        type="button"
        aria-label={addLabel}
        disabled={count >= MOST_PIECES}
        onClick={() => onCount(count + 1)}
        className={cn(
          "pressable grid min-h-20 w-full place-items-center rounded-control",
          focus,
        )}
      >
        <span
          aria-hidden="true"
          dir="ltr"
          className={cn(
            "relative grid place-items-center overflow-hidden font-bold tabular-nums shadow-card",
            note
              ? "h-15 w-28 max-w-full rounded-[10px] text-xl"
              : "size-18 rounded-full text-lg",
            PIECE_LOOK[agorot],
          )}
        >
          {note ? (
            <span className="absolute inset-y-0 end-3 w-2 bg-bg/35" />
          ) : null}
          {agorot < 100 ? `0.${agorot}` : agorot / 100}
        </span>
      </button>
      <Stepper
        value={String(count)}
        onValueChange={(value) => {
          const next = Number(value);
          if (Number.isInteger(next) && next >= 0 && next <= MOST_PIECES) {
            onCount(next);
          }
        }}
        min={0}
        max={MOST_PIECES}
        label={countLabel}
        decreaseLabel={lessLabel}
        increaseLabel={moreLabel}
      />
    </div>
  );
}

/** The most of one coin or note a payment counts. */
const MOST_PIECES = 99;

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0"] as const;

/** A sum in shekels as it is typed: up to five digits, and two after a dot. */
const TYPED = /^\d{0,5}(\.\d{0,2})?$/;

/**
 * The keys a sum is typed with, for a tablet whose own keyboard would cover
 * half the screen. In the order every till has them, in both directions.
 */
export function Keypad({
  label,
  backLabel,
  value,
  onChange,
}: {
  label: string;
  /** Names the key that takes the last digit off. */
  backLabel: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const key = cn(
    "pressable grid min-h-14 place-items-center rounded-card bg-surface-2 font-semibold text-xl tabular-nums active:bg-surface-3 [&_svg]:size-6",
    focus,
  );
  return (
    <fieldset dir="ltr" className="m-0 grid grid-cols-3 gap-2 border-0 p-0">
      <legend className="sr-only">{label}</legend>
      {KEYS.map((one) => (
        <button
          key={one}
          type="button"
          className={key}
          onClick={() => {
            const next = value + one;
            if (TYPED.test(next)) onChange(next);
          }}
        >
          {one}
        </button>
      ))}
      <button
        type="button"
        aria-label={backLabel}
        title={backLabel}
        className={key}
        onClick={() => onChange(value.slice(0, -1))}
      >
        <Delete aria-hidden="true" />
      </button>
    </fieldset>
  );
}
