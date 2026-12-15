"use client";

import { AlertTriangle, CircleHelp } from "lucide-react";
import { AlertDialog } from "radix-ui";
import {
  type ReactNode,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Button } from "./button";
import { cn } from "./cn";
import { focusLost } from "./focus-after";

export type ConfirmOptions = {
  /** The question, naming what happens: "להסיר את נועה מהצוות?" */
  title: string;
  /** What it changes and for whom, in a sentence or two. */
  body: ReactNode;
  /** The press that does it, named by what it does: "הסרה מהצוות". */
  confirm: string;
  /** The press that leaves everything as it is. */
  cancel: string;
  /**
   * danger for what takes something away (someone off the team, access
   * withdrawn); accent for what goes out to people (publishing the week).
   */
  tone?: "danger" | "accent";
};

/**
 * A second press for what is critical (Orel, 14 December 2026: "אישור כפול
 * בהודעה שתקפוץ למסך"): a card in the middle of the screen that says what
 * will happen and asks once. Everything else keeps its undo instead
 * (CLAUDE.md, "Destructive actions offer undo"). The focus starts on the
 * way out, so a held Enter or a second tap never confirms by accident, and
 * goes back to what opened it. Escape and the scrim leave it as it was.
 */
export function ConfirmDialog({
  open,
  options,
  onAnswer,
  returnTo,
  onClosed,
}: {
  open: boolean;
  options: ConfirmOptions | null;
  onAnswer: (yes: boolean) => void;
  /** What had the focus when it asked: it has it back as the card goes. */
  returnTo?: { current: HTMLElement | null };
  /** The card has gone, and the focus is back. */
  onClosed?: () => void;
}) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [container, setContainer] = useState<HTMLElement | undefined>();
  useLayoutEffect(() => {
    setContainer(
      anchor.current?.closest<HTMLElement>("[data-accent]") ?? undefined,
    );
  }, []);
  const danger = (options?.tone ?? "danger") === "danger";
  return (
    <>
      <span ref={anchor} hidden />
      <AlertDialog.Root
        open={open && options !== null}
        onOpenChange={(next) => {
          if (!next) onAnswer(false);
        }}
      >
        <AlertDialog.Portal container={container}>
          <AlertDialog.Overlay className="fixed inset-0 z-[60] bg-[var(--scrim)] data-[state=closed]:animate-[fade-out_150ms] data-[state=open]:animate-[fade-in_150ms]" />
          <AlertDialog.Content
            data-confirm-dialog
            onEscapeKeyDown={() => onAnswer(false)}
            onCloseAutoFocus={(event) => {
              // The focus back to what asked, if it is still there, before
              // the answer goes on: what the screen does then (an undo's
              // line, the share after publishing) starts from where the
              // press was, as with no question.
              event.preventDefault();
              const back = returnTo?.current;
              if (returnTo) returnTo.current = null;
              if (back?.isConnected && focusLost()) {
                back.focus({ preventScroll: true });
              }
              onClosed?.();
            }}
            className={cn(
              "fixed inset-x-4 top-1/2 z-[61] mx-auto flex max-w-[420px] -translate-y-1/2 flex-col gap-4 rounded-card bg-elevated p-6 shadow-float",
              "data-[state=closed]:animate-[fade-out_150ms] data-[state=open]:animate-[confirm-in_250ms_var(--ease-spring)]",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "grid size-12 place-items-center rounded-full [&_svg]:size-6",
                danger
                  ? "bg-danger-soft text-danger"
                  : "bg-accent-soft text-accent",
              )}
            >
              {danger ? <AlertTriangle /> : <CircleHelp />}
            </span>
            <div className="flex flex-col gap-2">
              <AlertDialog.Title className="text-balance font-bold text-lg">
                {options?.title}
              </AlertDialog.Title>
              <AlertDialog.Description className="text-base text-ink-2">
                {options?.body}
              </AlertDialog.Description>
            </div>
            <div className="flex flex-col-reverse gap-2 md:flex-row md:justify-end">
              <AlertDialog.Cancel asChild>
                <Button variant="secondary" className="md:w-auto">
                  {options?.cancel}
                </Button>
              </AlertDialog.Cancel>
              <AlertDialog.Action asChild>
                <Button
                  variant={danger ? "danger" : "primary"}
                  className="md:w-auto"
                  onClick={() => onAnswer(true)}
                  data-confirm-yes
                >
                  {options?.confirm}
                </Button>
              </AlertDialog.Action>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </>
  );
}

/**
 * Asks before a critical press goes on: `ask(options)` opens the card and
 * answers true once confirmed, false when left. Draw `dialog` once, anywhere
 * in the screen.
 *
 *   const [dialog, ask] = useConfirm();
 *   async function remove() {
 *     if (!(await ask({ ... }))) return;
 *     ...
 *   }
 */
export function useConfirm(): [
  ReactNode,
  (options: ConfirmOptions) => Promise<boolean>,
] {
  const [open, setOpen] = useState(false);
  const returnTo = useRef<HTMLElement | null>(null);
  // The question stays drawn while the card fades out, in its own colour.
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((yes: boolean) => void) | null>(null);
  // The answer goes on once the card has gone and the focus is back
  // (`onClosed`), or soon after in any case.
  const answer = useRef<{ yes: boolean; timer: number } | null>(null);
  const settle = useCallback(() => {
    const given = answer.current;
    answer.current = null;
    if (!given) return;
    window.clearTimeout(given.timer);
    const resolve = resolver.current;
    resolver.current = null;
    resolve?.(given.yes);
  }, []);
  const ask = useCallback(
    (next: ConfirmOptions) => {
      // A question still open is left unanswered: the new one replaces it.
      if (answer.current) settle();
      resolver.current?.(false);
      if (document.activeElement instanceof HTMLElement) {
        returnTo.current = document.activeElement;
      }
      setOptions(next);
      setOpen(true);
      return new Promise<boolean>((resolve) => {
        resolver.current = resolve;
      });
    },
    [settle],
  );
  const onAnswer = useCallback(
    (yes: boolean) => {
      if (answer.current || !resolver.current) return;
      answer.current = { yes, timer: window.setTimeout(settle, 600) };
      setOpen(false);
    },
    [settle],
  );
  const dialog = (
    <ConfirmDialog
      open={open}
      options={options}
      onAnswer={onAnswer}
      returnTo={returnTo}
      onClosed={settle}
    />
  );
  return [dialog, ask];
}
