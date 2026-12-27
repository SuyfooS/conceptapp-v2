"use client";

import { BRAND_TOKENS } from "@domain/color";
import { accentProps } from "@ui/accent";
import { cn } from "@ui/cn";
import { LiquidFlow } from "@ui/liquid";
import { Segmented } from "@ui/segmented";
import { StatusToast } from "@ui/status-toast";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
  useState,
} from "react";
import { setLook, useLook } from "./look";

const SHELL = "/design/shell";
/** The demo screens of the app itself; the gallery and the register aren't. */
const DRESSED = [SHELL, "/design/chat", "/design/order-taking"];
/** The app's areas whose screens have a twin at the same path in the shell. */
const TWINS =
  /^\/(schedule|clock|lists|team|manage|me|notifications|insights|departments|reservations)(\/|$)/;

/** Waiter mode's own screens; one order or table has no address here. */
const ORDERS = /^\/orders\/(mine|prep|menu(\/(places|categories|import))?)$/;

const accent = accentProps(BRAND_TOKENS);
const under = (path: string, root: string) =>
  path === root || path.startsWith(`${root}/`);

/** Where a real screen's own link leads here; null when there is no twin. */
export function twinOf(path: string): string | null {
  if (under(path, "/design")) return path;
  if (path === "/home") return SHELL;
  if (path === "/orders") return "/design/order-taking/floor";
  if (ORDERS.test(path)) return path.replace("/orders", "/design/order-taking");
  if (under(path, "/chat")) return `/design${path}`;
  return TWINS.test(path) ? `${SHELL}${path}` : null;
}

/** The side a screen comes in from: 1 further in, -1 back. */
export function wayOf(from: string, to: string) {
  if (from === to) return 0;
  return under(from, to) ? -1 : 1;
}

/**
 * The app's demo screens in the register's look, once `/design/app` was
 * opened in this tab: `liquid-app` dresses the real screens inside it, over
 * folds that scroll with them, and a switch shows the same screen as it is
 * today. Sheets and menus open inside the nearest `data-accent`, so they are
 * dressed too. Without the look, the screens are drawn as if it weren't here.
 */
export function LookFrame({ children }: { children: ReactNode }) {
  const t = useTranslations("design.appSample");
  const chosen = useLook();
  const pathname = usePathname();
  const router = useRouter();
  const [missing, setMissing] = useState(0);
  const [came, setCame] = useState({ path: pathname, way: 0 });
  if (came.path !== pathname) {
    setCame({ path: pathname, way: wayOf(came.path, pathname) });
  }
  const look = DRESSED.some((root) => under(pathname, root)) ? chosen : null;
  const home = pathname === SHELL || under(pathname, `${SHELL}/today`);

  // The real screens' own links lead into the app, which asks to sign in.
  function onClickCapture(event: MouseEvent) {
    const link =
      event.target instanceof Element ? event.target.closest("a") : null;
    if (!look || !link || link.origin !== window.location.origin) return;
    const twin = twinOf(link.pathname);
    if (twin === link.pathname) return;
    event.preventDefault();
    event.stopPropagation();
    if (twin) router.push(`${twin}${link.search}`);
    else setMissing((times) => times + 1);
  }

  return (
    <div
      {...(look ? accent : null)}
      onClickCapture={onClickCapture}
      style={
        look
          ? ({ ...accent.style, "--way": came.way } as CSSProperties)
          : undefined
      }
      className={cn(
        look && "relative isolate min-h-dvh",
        look === "new" && "liquid-app",
      )}
    >
      {look === "new" ? <LiquidFlow quiet={!home} /> : null}
      {look ? (
        <section
          aria-label={t("label")}
          className="flex justify-center px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] max-md:[body:has([data-immersive])_&]:hidden xl:ps-[17.5rem]"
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
      ) : null}
      {children}
      {look ? (
        <StatusToast
          message={missing > 0 ? t("notYet") : null}
          stamp={`${missing}`}
        />
      ) : null}
    </div>
  );
}
