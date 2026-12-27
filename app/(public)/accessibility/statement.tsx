import { displayIsraeliPhone } from "@domain/phone";
import { whatsappToHref } from "@domain/share";
import { Button } from "@ui/button";
import { Card } from "@ui/card";
import { ChevronRight, MessageCircle } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { AuthPage, Wordmark } from "../../(auth)/auth-screen";

const ltr = (chunks: ReactNode) => <span dir="ltr">{chunks}</span>;

/**
 * Where the statement's way back leads, above its title and after its last
 * part: Today, or the door when signed out.
 */
export const STATEMENT_BACK_HREF = "/home";

/**
 * One part of the statement: a card under its own heading on the phone and
 * the tablet, a well in the desktop's floating card (as the sign-in's fields
 * are, `authFieldsClass`).
 */
function Part({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id}>
      <Card
        padding="lg"
        className="flex flex-col gap-3 text-md xl:bg-bg! xl:bg-none! xl:shadow-none!"
      >
        <h2 id={id} className="font-semibold text-lg">
          {title}
        </h2>
        {children}
      </Card>
    </section>
  );
}

function Points({ children }: { children: ReactNode }) {
  return <ul className="flex list-disc flex-col gap-2 ps-5">{children}</ul>;
}

/**
 * The accessibility statement (closing the pilot, PR 24), ConceptApp's own
 * words, so its logo heads it, in the frame of the doors to the app
 * (`AuthPage`): what was checked, what is known not done yet, the day it
 * was last reviewed (`reviewed`, an ISO date), and how to reach ConceptApp's
 * team: WhatsApp to `whatsapp` where this deployment names it
 * (`SUPPORT_WHATSAPP`, E.164), "עזרה" on the profile for whoever works in a
 * business, and, with no number, the way an owner already talks to the team.
 * It claims no compliance with anything (`@domain/accessibility-statement`).
 * The same for everyone, signed in or not.
 */
export function AccessibilityStatement({
  reviewed,
  whatsapp,
}: {
  reviewed: string;
  whatsapp: string | null;
}) {
  const t = useTranslations("accessibility");
  const team = useTranslations("app.me.help.team");
  const format = useFormatter();
  const date = format.dateTime(new Date(`${reviewed}T12:00:00Z`), {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  return (
    <AuthPage className="gap-6 xl:max-w-[560px]">
      <Wordmark />
      <header className="flex flex-col gap-2 px-1 pt-[4dvh] xl:pt-0">
        {/* The way back on top too, as PageHeader's: the app from the home
            screen has no back button, and the statement is long. */}
        <Link
          href={STATEMENT_BACK_HREF}
          className="pressable -ms-1 flex min-h-11 items-center gap-0.5 self-start rounded-full pe-3 font-medium text-base text-ink-2 focus-visible:outline-2 focus-visible:outline-accent"
        >
          <ChevronRight
            aria-hidden="true"
            className="size-5 ltr:-scale-x-100"
          />
          {t("back")}
        </Link>
        <h1 className="text-balance font-bold text-2xl">{t("title")}</h1>
        <p className="text-base text-ink-2">{t("reviewed", { date })}</p>
      </header>
      <p className="text-pretty px-1 text-md">{t("intro")}</p>

      <Part id="checked" title={t("checked.title")}>
        <p>{t("checked.screens")}</p>
        <p>{t("checked.dark")}</p>
        <p>{t("checked.firstDay")}</p>
        <p>{t("checked.parts")}</p>
        <Points>
          <li>{t("checked.said")}</li>
          <li>{t("checked.focus")}</li>
          <li>{t("checked.undo")}</li>
          <li>{t("checked.errors")}</li>
        </Points>
      </Part>

      <Part id="not-yet" title={t("notYet.title")}>
        <Points>
          <li>{t("notYet.screenReader")}</li>
          <li>{t("notYet.swipe")}</li>
          <li>{t("notYet.months")}</li>
        </Points>
        <p>{t("notYet.law")}</p>
      </Part>

      <Part id="contact" title={t("contact.title")}>
        <p>{t("contact.intro")}</p>
        {whatsapp ? (
          <>
            <div className="flex flex-col gap-1">
              <p>
                {t.rich("contact.whatsapp", {
                  number: displayIsraeliPhone(whatsapp),
                  ltr,
                })}
              </p>
              <p className="text-base text-ink-2">{team("hours")}</p>
            </div>
            <Button
              asChild
              size="lg"
              className="w-full md:w-auto md:self-start"
            >
              <a
                href={whatsappToHref(whatsapp, t("contact.message"))}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MessageCircle aria-hidden="true" />
                {t("contact.write")}
              </a>
            </Button>
          </>
        ) : null}
        <p>{t("contact.inApp")}</p>
        {whatsapp ? null : <p>{t("contact.noNumber")}</p>}
      </Part>

      <Button asChild variant="ghost" className="self-center">
        <Link href={STATEMENT_BACK_HREF}>{t("back")}</Link>
      </Button>
    </AuthPage>
  );
}
