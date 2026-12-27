import { brandProps } from "@ui/accent";
import { cn } from "@ui/cn";
import { LiquidFlow } from "@ui/liquid";
import { liquidGround } from "@ui/liquid-ground";
import { Logo } from "@ui/logo";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { LostOrdersNotice } from "../(app)/orders/outbox-notice";

/**
 * The door to the app. Phone and tablet (a foldable opened up too): no card,
 * a large title, and the task right under the thumb, from the top of the
 * screen; on a tablet the column keeps a readable width. Desktop: the same task
 * on a floating card in the middle of the page. Fields on the card sit in a
 * well (`authFieldsClass`), since the card and a field group are both white.
 */
export function AuthScreen({
  title,
  children,
}: {
  title: ReactNode;
  children: ReactNode;
}) {
  return (
    <AuthPage>
      <Wordmark />
      {/* Waiter mode's rounds taken off the phone as it signed out (P7), once. */}
      <LostOrdersNotice placement="inline" className="mt-6" />
      <h1 className="mt-[9dvh] mb-3 text-balance px-1 font-bold text-2xl xl:mt-6">
        {title}
      </h1>
      {children}
    </AuthPage>
  );
}

/**
 * The page and, on desktop, the card, in ConceptApp's own colour. Without the
 * title, for a hero.
 */
export function AuthPage({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <main
      {...brandProps}
      className={cn(
        liquidGround,
        "flex flex-col px-4 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-8 md:items-center md:px-8 xl:justify-center xl:py-16",
      )}
    >
      <LiquidFlow />
      <div
        className={cn(
          "flex w-full flex-col md:max-w-[560px] xl:max-w-[460px] xl:liquid-pane xl:rounded-sheet xl:p-10 xl:[--pane-shadow:var(--float-shadow)] xl:[--pane:92%]",
          className,
        )}
      >
        {children}
      </div>
    </main>
  );
}

/** ConceptApp's logo at the top of a page where ConceptApp itself speaks. */
export function Wordmark() {
  const t = useTranslations("auth");
  return (
    <div className="px-1">
      <Logo label={t("brand")} />
    </div>
  );
}
