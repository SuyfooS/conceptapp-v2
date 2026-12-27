"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import type { SaveResult } from "./payslip-types";

/**
 * The payslip details' one open sheet and what a save says. The sheet closes
 * on the answer, and a refusal (`failure`) stays in it. `opened` keys the
 * sheet's form, so each opening starts from what is kept.
 */
export function usePayslipSheet<Part extends string>() {
  const t = useTranslations("app.payslipDetails");
  const [open, setOpen] = useState<Part | null>(null);
  const [opened, setOpened] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const [toast, setToast] = useState<{ text: string; stamp: string } | null>(
    null,
  );
  return {
    open,
    opened,
    saving,
    failure,
    toast,
    show(part: Part) {
      setOpened((count) => count + 1);
      setFailure(null);
      setOpen(part);
    },
    /** A save under way finishes first: its answer belongs on the sheet. */
    close() {
      if (!saving) setOpen(null);
    },
    run(label: string, action: () => Promise<SaveResult>, onSaved: () => void) {
      setFailure(null);
      start(async () => {
        const result = await action().catch(
          (): SaveResult => ({ ok: false, failure: "failed" }),
        );
        if (!result.ok) {
          setFailure(t(`failure.${result.failure}`));
          return;
        }
        onSaved();
        setToast({
          text: t("sheet.saved", { part: label }),
          stamp: new Date().toISOString(),
        });
        setOpen(null);
      });
    },
  };
}

export type PayslipSheetState = ReturnType<typeof usePayslipSheet<string>>;
