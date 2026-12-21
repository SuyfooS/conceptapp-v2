"use client";

import {
  type Answer,
  answerSchema,
  type PanelState,
  panelStateSchema,
} from "@domain/assistant";
import { announce } from "@ui/announcer";
import {
  AssistantButton,
  AssistantPanel,
  type AssistantStatus,
  type AssistantTurn,
} from "@ui/assistant";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

export type AssistantSuggestion = "hours" | "coverage" | "lists" | "general";

/**
 * The assistant on every screen of the app for who may use it (AI1b): the
 * floating button, and the panel it opens. Opened the first time, it reads
 * the person's newest conversation here (`GET /assistant`), whether the
 * model is connected and whether the month's cap is reached; each question
 * goes to `POST /assistant` and its answer joins the conversation. What
 * fails says so with a way to ask again, never a blank.
 */
export function AssistantLauncher({
  suggestions,
}: {
  /** The questions to start with, by what is on in the business. */
  suggestions: readonly AssistantSuggestion[];
}) {
  const t = useTranslations("app.assistant");
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<AssistantTurn[]>([]);
  const [status, setStatus] = useState<AssistantStatus>({ kind: "loading" });
  const [value, setValue] = useState("");
  const conversation = useRef<string | null>(null);
  const loaded = useRef(false);
  // A question on its way, or nobody can ask: read at the press, never from
  // a drawing gone by (the retry's press keeps the one it was made in).
  const held = useRef<"asking" | "blocked" | null>(null);

  function blocked(reason: "offline" | "budget"): AssistantStatus {
    held.current = "blocked";
    return { kind: "blocked", reason: t(reason) };
  }

  function failed(message: string, retry: string | null): AssistantStatus {
    announce(message, { politeness: "assertive" });
    return {
      kind: "failed",
      message,
      retry:
        retry === null
          ? null
          : { label: t("retry"), onClick: () => ask(retry, true) },
    };
  }

  async function load() {
    loaded.current = true;
    setStatus({ kind: "loading" });
    try {
      const response = await fetch("/assistant", { cache: "no-store" });
      const state = panelStateSchema.safeParse(
        response.ok ? await response.json() : null,
      );
      if (!state.success) throw new Error(String(response.status));
      const panel: PanelState = state.data;
      conversation.current = panel.conversation;
      held.current = null;
      setTurns(panel.turns);
      setStatus(
        !panel.ready
          ? blocked("offline")
          : panel.overBudget
            ? blocked("budget")
            : { kind: "ready" },
      );
    } catch {
      loaded.current = false;
      announce(t("failed"), { politeness: "assertive" });
      setStatus({
        kind: "failed",
        message: t("failed"),
        retry: { label: t("retry"), onClick: () => void load() },
      });
    }
  }

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (next && !loaded.current) void load();
  }

  async function ask(text: string, again = false) {
    if (held.current) return;
    held.current = "asking";
    if (!again) setTurns((all) => [...all, { role: "user", text }]);
    setValue("");
    setStatus({ kind: "thinking" });
    announce(t("thinking"));
    let answer: Answer | null = null;
    let code = 0;
    try {
      const response = await fetch("/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversation: conversation.current, text }),
      });
      code = response.status;
      if (response.ok) {
        const read = answerSchema.safeParse(await response.json());
        answer = read.success ? read.data : null;
      }
    } catch {
      answer = null;
    }
    held.current = null;
    if (code === 404) {
      conversation.current = null;
      setStatus(failed(t("gone"), null));
      return;
    }
    if (!answer) {
      setStatus(failed(t("failed"), text));
      return;
    }
    if (answer.conversation) conversation.current = answer.conversation;
    if (answer.ok) {
      const said = answer.text;
      setTurns((all) => [...all, { role: "assistant", text: said }]);
      announce(said);
      setStatus({ kind: "ready" });
      return;
    }
    if (answer.reason === "offline" || answer.reason === "budget") {
      announce(t(answer.reason), { politeness: "assertive" });
      setStatus(blocked(answer.reason));
      return;
    }
    if (answer.reason === "busy" || answer.reason === "rate") {
      setStatus(failed(t(answer.reason), null));
      return;
    }
    setStatus(
      failed(t(answer.reason === "tooLong" ? "tooLongAnswer" : "failed"), text),
    );
  }

  function newChat() {
    conversation.current = null;
    setTurns([]);
    if (status.kind === "failed") setStatus({ kind: "ready" });
  }

  return (
    <>
      <AssistantButton
        label={t("button")}
        expanded={open}
        onClick={() => onOpenChange(true)}
      />
      <AssistantPanel
        open={open}
        onOpenChange={onOpenChange}
        words={{
          title: t("title"),
          subtitle: t("subtitle"),
          close: t("close"),
          newChat: t("newChat"),
          field: t("field"),
          send: t("send"),
          tooLong: t("tooLong"),
          thinking: t("thinking"),
          loading: t("loading"),
          privacy: t("privacy"),
          you: t("you"),
          assistant: t("assistant"),
          emptyTitle: t("emptyTitle"),
          emptyBody: t("emptyBody"),
          suggestionsLabel: t("suggestionsLabel"),
        }}
        turns={turns}
        status={status}
        value={value}
        onValueChange={setValue}
        onSend={(text) => void ask(text)}
        onNewChat={
          turns.length > 0 && status.kind !== "thinking" ? newChat : null
        }
        suggestions={suggestions.map((key) => t(`suggestions.${key}`))}
      />
    </>
  );
}
