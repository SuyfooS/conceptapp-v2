"use client";

import { useConfirm } from "@ui/confirm-dialog";
import { Switch } from "@ui/switch";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import type { SettingsResult } from "@/app/(app)/manage/settings-types";

/**
 * Switching a module on can also be refused because its tab would not fit in
 * the tab bar.
 */
export type ModuleSwitchResult =
  | SettingsResult
  | { ok: false; failure: "noRoom" };

/** Whether a module is on for this business, which only the team decides. */
export function ModuleSwitch({
  label,
  name,
  enabled,
  save,
}: {
  label: string;
  /** The module's name, for the question before switching it off. */
  name: string;
  enabled: boolean;
  save: (enabled: boolean) => Promise<ModuleSwitchResult>;
}) {
  const t = useTranslations("admin.settings");
  const [on, setOn] = useState(enabled);
  const [failed, setFailed] = useState<"switchFailed" | "noRoom" | null>(null);
  const stored = useRef(enabled);
  const latest = useRef(0);
  // Switching a module off takes its screens from everyone in the business:
  // asked once on screen first (Orel, 14 December 2026).
  const [dialog, ask] = useConfirm();

  async function flip(next: boolean) {
    if (
      !next &&
      !(await ask({
        title: t("confirmOff.title", { module: name }),
        body: t("confirmOff.body"),
        confirm: t("confirmOff.yes"),
        cancel: t("confirmOff.no"),
        tone: "danger",
      }))
    ) {
      return;
    }
    latest.current += 1;
    const mine = latest.current;
    setOn(next);
    setFailed(null);
    let result: ModuleSwitchResult;
    try {
      result = await save(next);
    } catch {
      result = { ok: false, failure: "failed" };
    }
    if (result.ok) stored.current = next;
    // A later flip has the last word.
    if (mine !== latest.current) return;
    setOn(stored.current);
    setFailed(
      result.ok
        ? null
        : result.failure === "noRoom"
          ? "noRoom"
          : "switchFailed",
    );
  }

  return (
    <span className="flex items-center gap-2">
      {dialog}
      {failed ? (
        <span role="alert" className="font-medium text-danger text-sm">
          {t(failed)}
        </span>
      ) : null}
      <Switch aria-label={label} checked={on} onChange={flip} />
    </span>
  );
}
