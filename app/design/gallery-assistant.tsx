"use client";

import { AssistantButton, AssistantPanel } from "@ui/assistant";
import { useTranslations } from "next-intl";
import { useState } from "react";

/**
 * The AI assistant's parts (AI1b): its button in place, the panel with a
 * sample conversation, empty with its questions to start with, and with the
 * reason nobody can ask now in place of the field.
 */
export function GalleryAssistant() {
  const t = useTranslations("app.assistant");
  const d = useTranslations("design");
  const [value, setValue] = useState("");
  const [expanded, setExpanded] = useState(false);
  const words = {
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
  };
  const shared = {
    open: true,
    onOpenChange: () => {},
    words,
    value,
    onValueChange: setValue,
    onSend: () => setValue(""),
    onNewChat: null,
    inSheet: false,
  };
  return (
    <div className="flex flex-col gap-4">
      <p className="text-ink-2">{d("assistantText")}</p>
      <AssistantButton
        label={t("button")}
        expanded={expanded}
        onClick={() => setExpanded((was) => !was)}
        floating={false}
      />
      <AssistantPanel
        {...shared}
        turns={[
          { role: "user", text: d("assistantQuestion") },
          { role: "assistant", text: d("assistantAnswer") },
        ]}
        status={{ kind: "thinking" }}
        suggestions={[]}
      />
      <AssistantPanel
        {...shared}
        turns={[]}
        status={{ kind: "ready" }}
        suggestions={[
          t("suggestions.hours"),
          t("suggestions.coverage"),
          t("suggestions.lists"),
        ]}
      />
      <AssistantPanel
        {...shared}
        turns={[]}
        status={{ kind: "blocked", reason: t("offline") }}
        suggestions={[t("suggestions.general")]}
      />
    </div>
  );
}
