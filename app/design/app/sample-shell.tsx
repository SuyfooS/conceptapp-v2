"use client";

import { BRAND_TOKENS } from "@domain/color";
import { accentProps } from "@ui/accent";
import { AppShell, type AppShellProps } from "@ui/app-shell";
import { cn } from "@ui/cn";
import { LiquidBackdrop } from "@ui/liquid";
import { Segmented } from "@ui/segmented";
import { StatusToast } from "@ui/status-toast";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type CSSProperties, type MouseEvent, useState } from "react";

const HOME = "/design/app";
/** The sample's screens in the order they lie in the bar. */
const SCREENS: readonly string[] = [HOME, `${HOME}/schedule`, `${HOME}/clock`];
/** Where the real screens' own links lead, for the ones the sample has. */
const TWINS: Record<string, string> = {
  "/design/shell": HOME,
  "/design/shell/schedule": `${HOME}/schedule`,
  "/design/shell/clock": `${HOME}/clock`,
};

const accent = accentProps(BRAND_TOKENS);

/**
 * The app's frame in the register's look: `liquid-app` dresses the real
 * screens inside it, over the register's backdrop. The switch shows the same
 * screen as it is today. A link to a screen the sample has not says so and
 * stays, so nobody falls out of the look they are judging.
 */
export function SampleShell(props: AppShellProps) {
  const t = useTranslations("design.appSample");
  const pathname = usePathname();
  const router = useRouter();
  const [look, setLook] = useState<"new" | "now">("new");
  const [missing, setMissing] = useState(0);
  const at = SCREENS.indexOf(pathname);
  // The side a screen comes in from: where it lies from the one before.
  const [came, setCame] = useState({ at, way: 0 });
  if (came.at !== at) setCame({ at, way: at > came.at ? 1 : -1 });

  function onClickCapture(event: MouseEvent) {
    const link =
      event.target instanceof Element ? event.target.closest("a") : null;
    if (!link || link.origin !== window.location.origin) return;
    if (SCREENS.includes(link.pathname)) return;
    event.preventDefault();
    event.stopPropagation();
    const twin = TWINS[link.pathname];
    if (twin) router.push(twin);
    else setMissing((times) => times + 1);
  }

  return (
    // It only hears its links' presses, which stay links to the keyboard.
    <div
      {...accent}
      onClickCapture={onClickCapture}
      style={{ ...accent.style, "--way": came.way } as CSSProperties}
      className={cn("relative isolate", look === "new" && "liquid-app")}
    >
      {look === "new" ? <LiquidBackdrop quiet={pathname !== HOME} /> : null}
      <AppShell {...props}>
        <section
          aria-label={t("label")}
          className="flex justify-center px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)]"
        >
          <Segmented
            label={t("label")}
            value={look}
            onChange={setLook}
            options={[
              { value: "new", label: t("new") },
              { value: "now", label: t("now") },
            ]}
          />
        </section>
        {props.children}
      </AppShell>
      <StatusToast
        message={missing > 0 ? t("notYet") : null}
        stamp={`${missing}`}
      />
    </div>
  );
}
