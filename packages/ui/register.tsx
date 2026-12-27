"use client";

import { ChevronRight, Delete, Search } from "lucide-react";
import Link from "next/link";
import { type ReactNode, type Ref, useEffect, useRef } from "react";
import { cn } from "./cn";
import { LiquidGlass } from "./liquid";
import { Stepper } from "./stepper";

/*
 * The register's parts (the sample at /design/register): the app's own look,
 * on a tablet at the counter, read from a step away and pressed in a hurry.
 * Two layers, as Apple's Liquid Glass has them: the content on calm panes
 * (`liquid-pane`: its light and rim, nearly plain under the words), and over
 * it, in glass that bends what passes behind, what moves around and acts: the
 * header's presses, the dock, the menu's groups, the bill and a payment's bar.
 */

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const card = "pressable rounded-card liquid-pane";

/**
 * The top of a screen: the way back, what the screen is in the app's large
 * title, and its actions beside it in one piece of glass. It stays as the
 * content scrolls under it, into a soft fade and not under a bar. Its height
 * is on its parent as `--register-header`, for what sticks under it: a
 * narrow tablet, or a long name, wraps its actions to a second row.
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
  /** Its `HeaderPill`s. */
  children?: ReactNode;
}) {
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    const header = root.current;
    const parent = header?.parentElement;
    if (!header || !parent) return;
    const sized = new ResizeObserver(() =>
      parent.style.setProperty("--register-header", `${header.offsetHeight}px`),
    );
    sized.observe(header);
    return () => sized.disconnect();
  }, []);
  return (
    <header
      ref={root}
      className="sticky top-0 z-20 px-6 pt-[calc(env(safe-area-inset-top)+1rem)] pb-3 xl:px-10 xl:pt-[calc(env(safe-area-inset-top)+1.5rem)]"
    >
      <div
        aria-hidden="true"
        className="edge-fade-top pointer-events-none absolute inset-x-0 top-0 -bottom-5 -z-10"
      />
      <div
        aria-hidden="true"
        className="register-veil pointer-events-none absolute inset-x-0 top-0 -bottom-3 -z-10"
      />
      <div className="mx-auto flex max-w-[90rem] flex-wrap items-center gap-x-4 gap-y-3">
        <LiquidGlass className="relative rounded-full">{back}</LiquidGlass>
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
          <LiquidGlass className="relative flex flex-wrap items-center rounded-[1.75rem] p-1">
            {children}
          </LiquidGlass>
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

/** One action in the header's glass, with its icon and its words. */
export function HeaderPill({ icon, label, hint, ...props }: HeaderPillProps) {
  const className = cn(
    "pressable inline-flex min-h-12 items-center gap-2.5 rounded-full py-1 ps-3 pe-4 text-start font-semibold text-base text-ink",
    "hover:bg-[var(--glass-lens)] focus-visible:outline-2 focus-visible:outline-accent focus-visible:-outline-offset-2 disabled:opacity-60",
  );
  const content = (
    <>
      <span aria-hidden="true" className="[&_svg]:size-6 [&_svg]:stroke-[1.8]">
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

/**
 * The register's few places, in glass at the foot of the screen, with a lens
 * that slides to the one shown: the app's tab bar, for a tablet at a counter.
 */
export function RegisterDock<K extends string>({
  label,
  items,
  current,
  onGo,
}: {
  /** Names the navigation, to screen readers. */
  label: string;
  items: readonly {
    key: K;
    label: string;
    icon: ReactNode;
    /** How many wait there, and what they are ("5 הזמנות פתוחות"). */
    count?: { value: number; label: string };
  }[];
  current: K;
  onGo: (key: K) => void;
}) {
  const index = items.findIndex((item) => item.key === current);
  return (
    <nav
      aria-label={label}
      className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+1.25rem)] z-20 flex justify-center"
    >
      <LiquidGlass className="pointer-events-auto relative rounded-full p-1.5">
        <ul className="relative grid auto-cols-fr grid-flow-col">
          {index >= 0 ? (
            <li
              aria-hidden="true"
              className="absolute inset-y-0 rounded-full bg-[var(--glass-lens)] shadow-[0_2px_10px_rgb(16_18_26/0.12),inset_0_0.5px_0_var(--glass-edge)] transition-[inset-inline-start] duration-500 ease-spring"
              style={{
                width: `calc(100% / ${items.length})`,
                insetInlineStart: `calc(100% * ${index / items.length})`,
              }}
            />
          ) : null}
          {items.map((item) => (
            <li key={item.key} className="relative">
              <button
                type="button"
                aria-current={item.key === current ? "page" : undefined}
                onClick={() => onGo(item.key)}
                className={cn(
                  "pressable flex min-h-14 w-full min-w-32 items-center justify-center gap-2.5 rounded-full px-5 text-base text-ink",
                  focus,
                  item.key === current ? "font-bold" : "font-medium",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "[&_svg]:size-6 [&_svg]:stroke-[1.8]",
                    item.key === current && "text-accent",
                  )}
                >
                  {item.icon}
                </span>
                {item.label}
                {item.count && item.count.value > 0 ? (
                  <>
                    <span
                      aria-hidden="true"
                      className="min-w-6 rounded-full bg-accent px-1.5 text-center font-bold text-accent-ink text-sm leading-6 tabular-nums"
                    >
                      {item.count.value}
                    </span>
                    <span className="sr-only">, {item.count.label}</span>
                  </>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      </LiquidGlass>
    </nav>
  );
}

/**
 * Something to do, as a row in a ListGroup: its icon, its name and what it
 * is about.
 */
export function ActionRow({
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
      className="relative flex min-h-20 w-full items-center gap-4 px-4 py-3 text-start not-first:before:absolute not-first:before:start-20 not-first:before:end-0 not-first:before:top-0 not-first:before:h-px not-first:before:bg-line not-first:before:content-[''] hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent focus-visible:-outline-offset-2"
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

/**
 * A new sale of one kind, in glass over the backdrop: a drawing
 * (`@ui/register-pictures`) over its name.
 */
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
    <LiquidGlass className="pressable relative flex rounded-sheet">
      <button
        type="button"
        onClick={onClick}
        className={cn(
          focus,
          "flex min-h-64 w-full flex-col items-center justify-center gap-6 rounded-sheet p-4 text-center text-ink",
        )}
      >
        <span aria-hidden="true" className="w-48 max-w-full xl:w-64">
          {picture}
        </span>
        <span className="font-bold text-lg xl:text-xl">{label}</span>
      </button>
    </LiquidGlass>
  );
}

/** How many wait for one thing, and the way to them, in one line of glass. */
export function CountCard({
  icon,
  count,
  label,
  tone,
  onClick,
}: {
  icon: ReactNode;
  /** Left out for one thing to do, which its label says. */
  count?: number;
  label: string;
  tone: "warning" | "accent";
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "pressable liquid flex w-full items-center gap-3 rounded-full p-2 pe-6 text-start",
        focus,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "grid size-12 shrink-0 place-items-center rounded-full bg-surface [&_svg]:size-6 [&_svg]:stroke-[1.8]",
          tone === "warning" ? "text-warning" : "text-accent",
        )}
      >
        {icon}
      </span>
      {count === undefined ? null : (
        <span className="font-bold text-xl tabular-nums">{count}</span>
      )}
      <span className="font-medium">{label}</span>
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
        "pressable min-h-11 rounded-full px-4 text-base transition-colors duration-150",
        focus,
        pressed
          ? "bg-accent-soft font-bold text-ink"
          : "font-medium text-ink-2 hover:text-ink",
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
    <label className="flex min-h-12 w-full items-center gap-2 rounded-full liquid-pane ps-5 pe-1 focus-within:outline-2 focus-within:outline-accent focus-within:outline-offset-2">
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
        className="grid size-10 shrink-0 place-items-center text-ink-2 [&_svg]:size-5"
      >
        <Search />
      </span>
    </label>
  );
}

/** A group of the menu, in the glass over its items; the one shown is filled. */
export function GroupPill({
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
        "pressable min-h-12 shrink-0 whitespace-nowrap rounded-full px-5 transition-colors duration-150",
        "focus-visible:outline-2 focus-visible:outline-accent focus-visible:-outline-offset-2",
        pressed
          ? "bg-ink font-bold text-bg"
          : "font-medium text-ink hover:bg-[var(--glass-lens)]",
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
        "relative flex min-h-28 w-full flex-col items-start justify-between gap-3 p-4 text-start disabled:opacity-50",
      )}
    >
      {count > 0 ? (
        <span
          key={count}
          className="register-pop absolute end-3 bottom-3 grid min-w-7 place-items-center rounded-full bg-accent px-1.5 font-bold text-accent-ink text-sm leading-7 tabular-nums"
        >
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

/**
 * One way to pay: a press takes the sum by it, with nothing more to confirm.
 * The way used most is tinted, the screen's one strong press.
 */
export function MethodCard({
  icon,
  label,
  hint,
  main = false,
  disabled = false,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  hint: ReactNode;
  main?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "pressable flex w-full flex-col items-start gap-3 rounded-sheet p-5 text-start disabled:opacity-50",
        main ? "liquid-tint" : "liquid-pane text-ink",
        focus,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "grid size-13 shrink-0 place-items-center rounded-full [&_svg]:size-6.5 [&_svg]:stroke-[1.8]",
          main ? "bg-surface text-accent" : "bg-accent-soft text-accent",
        )}
      >
        {icon}
      </span>
      <span className="mt-auto flex min-w-0 flex-col">
        <span className="font-bold text-lg">{label}</span>
        <span className={cn("text-base", !main && "text-ink-2")}>{hint}</span>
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
        "pressable flex min-h-16 flex-col items-center justify-center rounded-control px-1 text-center text-ink transition-colors duration-150",
        focus,
        pressed
          ? "bg-accent-soft outline-2 outline-accent -outline-offset-2"
          : "bg-surface-2",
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
        "flex w-full flex-col items-center gap-3 rounded-card liquid-pane p-3",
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
