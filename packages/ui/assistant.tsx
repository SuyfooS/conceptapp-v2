"use client";

import { Sparkles } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { Button } from "./button";
import { cn } from "./cn";
import { Composer } from "./composer";
import { IconButton } from "./icon-button";
import { ListGroup, ListRow } from "./list-row";
import { Sheet } from "./sheet";
import { Spinner } from "./spinner";

/**
 * Where the button sits: at the bottom on the right in Hebrew (the start), as
 * apps put their assistant. On phones and tablets above the tab bar, lifted
 * over a floating main action or dock on a phone when the screen has one; on
 * desktop at the content's corner, beside the sidebar. Away while a
 * conversation hides the tab bar (`ImmersiveScreen`), whose composer is
 * there. The shell keeps room for it under the page (`AppShell`), so it never
 * covers the end of one.
 */
const place = cn(
  "fixed z-30 start-4 bottom-[calc(env(safe-area-inset-bottom)+5.5rem)]",
  "max-md:[body:has([data-floating-action])_&]:bottom-[calc(env(safe-area-inset-bottom)+9.75rem)]",
  "max-md:[body:has([data-floating-dock])_&]:bottom-[calc(env(safe-area-inset-bottom)+11rem)]",
  "[body:has([data-immersive])_&]:hidden",
  "xl:start-[18.5rem] xl:bottom-6",
);

export type AssistantButtonProps = {
  /** Its name and tooltip ("עוזר AI"). */
  label: string;
  onClick: () => void;
  /** The panel it opens is open. */
  expanded: boolean;
  /** False shows it in place, as the /design gallery does. */
  floating?: boolean;
};

/**
 * The AI assistant's button: round, lifted over the page on a card's
 * surface, the sparkles in the business's colour, so it never competes with
 * the screen's own main action. On every screen of the app for who may use
 * the assistant; it opens the assistant's panel.
 */
export function AssistantButton({
  label,
  onClick,
  expanded,
  floating = true,
}: AssistantButtonProps) {
  return (
    <div className={floating ? place : undefined} data-assistant-button="">
      <IconButton
        label={label}
        icon={<Sparkles aria-hidden="true" />}
        onClick={onClick}
        aria-haspopup="dialog"
        aria-expanded={expanded}
        className="size-14 bg-surface text-accent shadow-float hover:bg-surface-2 active:bg-surface-3 [&_svg]:size-6"
      />
    </div>
  );
}

export type AssistantTurn = { role: "user" | "assistant"; text: string };

/** What the panel is doing, beside the conversation. */
export type AssistantStatus =
  /** Reading the conversation as it opens. */
  | { kind: "loading" }
  | { kind: "ready" }
  /** A question is on its way. */
  | { kind: "thinking" }
  /** Nobody can ask now: the reason stands where the field was. */
  | { kind: "blocked"; reason: ReactNode }
  /** The last question got no answer: why, and a way to ask again. */
  | {
      kind: "failed";
      message: ReactNode;
      retry: { label: string; onClick: () => void } | null;
    };

export type AssistantPanelWords = {
  title: string;
  subtitle: string;
  close: string;
  newChat: string;
  field: string;
  send: string;
  tooLong: ReactNode;
  thinking: string;
  loading: string;
  /** Who reads the conversation and where it goes. */
  privacy: ReactNode;
  /** How a screen reader hears whose each turn is. */
  you: string;
  assistant: string;
  emptyTitle: string;
  emptyBody: string;
  /** The suggestions' list's name. */
  suggestionsLabel: string;
};

export type AssistantPanelProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  words: AssistantPanelWords;
  turns: readonly AssistantTurn[];
  status: AssistantStatus;
  value: string;
  onValueChange: (value: string) => void;
  onSend: (text: string) => void;
  /** Starts again, the old conversation kept; none while there is nothing to leave. */
  onNewChat: (() => void) | null;
  /** Questions to start with, on an empty conversation. */
  suggestions: readonly string[];
  /** False draws the panel's insides in place, as the /design gallery does. */
  inSheet?: boolean;
};

function Turn({
  turn,
  words,
}: {
  turn: AssistantTurn;
  words: AssistantPanelWords;
}) {
  const own = turn.role === "user";
  return (
    <li className={cn("flex", own ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "max-w-[85%] whitespace-pre-wrap break-words rounded-card px-4 py-2.5 text-md",
          own ? "bg-accent-soft text-ink" : "bg-elevated text-ink shadow-card",
        )}
      >
        <span className="sr-only">{own ? words.you : words.assistant}: </span>
        {/* Its own direction: English in Hebrew reads left to right. */}
        <span dir="auto">{turn.text}</span>
      </div>
    </li>
  );
}

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

/**
 * The assistant's conversation: the person's questions at the end in the
 * business's tint, the answers at the start on a card, the newest in sight.
 * An empty one says what it can do and offers a few questions to start with.
 * The field is the chat's composer; where nobody can ask now (the month's
 * cap reached) the reason stands in its place. A line says who reads the
 * conversation and where it goes; "שיחה חדשה" starts again. What a screen
 * reader should hear as it happens (an answer, a failure) the caller says
 * with `announce()`, never the whole conversation again. A press whose
 * button goes with it (a question to start with, "שיחה חדשה", "לנסות שוב")
 * leaves the keyboard's focus in the field.
 */
export function AssistantPanel({
  open,
  onOpenChange,
  words,
  turns,
  status,
  value,
  onValueChange,
  onSend,
  onNewChat,
  suggestions,
  inSheet = true,
}: AssistantPanelProps) {
  const end = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement | null>(null);
  const busy = status.kind === "thinking" || status.kind === "loading";
  // The newest turn, or the line saying it is being written, in sight. Only
  // in its sheet: drawn in place (the gallery), it must not move the page.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new turn or status moves it
  useEffect(() => {
    if (!open || !inSheet) return;
    const still = window.matchMedia(REDUCED_MOTION).matches;
    end.current?.scrollIntoView({
      block: "end",
      behavior: still ? "auto" : "smooth",
    });
  }, [open, inSheet, turns.length, status.kind]);

  /** Runs a press whose button goes with it, then the focus to the field. */
  const thenField = (act: () => void) => () => {
    act();
    requestAnimationFrame(() => field.current?.focus());
  };

  const empty = turns.length === 0 && status.kind !== "loading";
  const body = (
    <div className="flex flex-col gap-4">
      {onNewChat ? (
        <Button
          variant="secondary"
          className="self-start"
          onClick={thenField(onNewChat)}
        >
          {words.newChat}
        </Button>
      ) : null}
      {empty ? (
        <div className="flex flex-col items-center gap-4 pt-2 text-center">
          <span
            aria-hidden="true"
            className="grid size-16 place-items-center rounded-card bg-accent-soft text-ink [&_svg]:size-8"
          >
            <Sparkles />
          </span>
          <div className="flex flex-col gap-1">
            <h3 className="font-bold text-lg">{words.emptyTitle}</h3>
            <p className="text-pretty text-ink-2">{words.emptyBody}</p>
          </div>
          {suggestions.length > 0 && status.kind !== "blocked" ? (
            <ListGroup className="w-full bg-elevated text-start">
              <ul aria-label={words.suggestionsLabel}>
                {suggestions.map((suggestion) => (
                  <li key={suggestion}>
                    <ListRow
                      title={suggestion}
                      onClick={thenField(() => onSend(suggestion))}
                      disabled={busy}
                    />
                  </li>
                ))}
              </ul>
            </ListGroup>
          ) : null}
        </div>
      ) : null}
      {turns.length > 0 ? (
        <ol aria-label={words.title} className="flex flex-col gap-3">
          {turns.map((turn, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: turns are only ever added at the end
            <Turn key={i} turn={turn} words={words} />
          ))}
        </ol>
      ) : null}
      {busy ? (
        <p className="flex items-center gap-2 text-ink-2">
          <Spinner />
          {status.kind === "thinking" ? words.thinking : words.loading}
        </p>
      ) : null}
      {status.kind === "failed" ? (
        <div className="flex flex-col items-start gap-2 rounded-card bg-warning-soft px-4 py-3">
          <p className="text-ink">{status.message}</p>
          {status.retry ? (
            <Button
              variant="secondary"
              onClick={thenField(status.retry.onClick)}
            >
              {status.retry.label}
            </Button>
          ) : null}
        </div>
      ) : null}
      <p className="text-ink-2 text-sm">{words.privacy}</p>
      <div ref={end} />
    </div>
  );
  const composer = (
    <Composer
      label={words.field}
      sendLabel={words.send}
      value={value}
      onValueChange={onValueChange}
      onSend={(text) => {
        if (!busy) onSend(text);
      }}
      tooLong={words.tooLong}
      blocked={status.kind === "blocked" ? status.reason : undefined}
      fieldRef={field}
      floating={false}
    />
  );

  if (!inSheet) {
    return (
      <div className="flex flex-col gap-4 rounded-sheet bg-surface p-4 shadow-card">
        {body}
        {composer}
      </div>
    );
  }
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={words.title}
      subtitle={words.subtitle}
      closeLabel={words.close}
      footer={composer}
    >
      {body}
    </Sheet>
  );
}
