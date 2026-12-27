import { accentTokens } from "@domain/color";
import { phoneEnding } from "@domain/invites";
import type { Role } from "@domain/modules";
import { signInPath } from "@domain/passive-sign-in";
import { namedRoleName } from "@domain/role-access";
import type { CaptchaSetup } from "@domain/turnstile";
import { accentProps } from "@ui/accent";
import { Button } from "@ui/button";
import { Card } from "@ui/card";
import { cn } from "@ui/cn";
import { EmptyState } from "@ui/empty-state";
import { LiquidFlow } from "@ui/liquid";
import { liquidGround } from "@ui/liquid-ground";
import { CircleCheck, Link2Off } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import type { ComponentProps } from "react";
import { CenteredScreen } from "@/app/centered-screen";
import type { JoinState } from "../actions";
import { JoinForm } from "./join-form";
import { TitleOnArrival } from "./title-on-arrival";

type OpenInvite = {
  phone: string;
  role: Role;
  /** The role the business named that it gives, by its names (R11b); none for the role itself. */
  namedRole?: { name: string; nameEn: string | null } | null;
  name: string | null;
  business: { name: string; accent: string };
};

/**
 * The first thing a new person sees of the app: the business, in its own
 * colour, with the next step floating over it. One task on every device, so one
 * shape: a column that is the whole screen on a phone and narrow from tablet up.
 * Also rendered with mock data on /design/screens/join.
 */
export async function JoinView({
  invite,
  join,
  captcha,
  start,
}: {
  invite: OpenInvite;
  join: ComponentProps<typeof JoinForm>["join"];
  /** The "אני לא רובוט" check: this deployment's widget, or the twin's stand-in. */
  captcha: CaptchaSetup;
  /** The step the form opens on: the invite's, or another the twin draws. */
  start?: JoinState;
}) {
  const t = await getTranslations("auth.join");
  // A role the business named, by its own name (the roles plan's R11b).
  const role = invite.namedRole
    ? namedRoleName(invite.namedRole, await getLocale())
    : t(`roles.${invite.role}`);
  return (
    <main
      className={cn(
        liquidGround,
        "flex flex-col px-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-8 md:items-center md:px-8 xl:justify-center xl:py-16",
      )}
      {...accentProps(accentTokens(invite.business.accent))}
    >
      <LiquidFlow />
      <div className="flex w-full flex-col md:max-w-[560px] xl:max-w-[460px]">
        <Card tone="hero" padding="none" className="px-5 pt-5 pb-[84px]">
          <p className="font-medium text-base">{t("eyebrow")}</p>
          <h1 className="mt-10 text-balance font-bold text-2xl">
            {t("title", { business: invite.business.name })}
          </h1>
          <p className="mt-1 text-base">
            {invite.name
              ? t("welcomeNamed", { name: invite.name, role })
              : t("welcome", { role })}
          </p>
        </Card>
        <Card tone="float" padding="lg" className="relative z-10 mx-3 -mt-16">
          <JoinForm
            join={join}
            captcha={captcha}
            ending={phoneEnding(invite.phone)}
            start={start}
          />
        </Card>
      </div>
    </main>
  );
}

/**
 * A link that no longer leads anywhere, and why: its title takes the focus
 * as it arrives (`TitleOnArrival`), also after a press that found it gone.
 */
export async function JoinGoneView({
  reason,
}: {
  reason: "missing" | "expired" | "claimed";
}) {
  const t = await getTranslations("auth.join");
  return (
    <CenteredScreen>
      <TitleOnArrival />
      <EmptyState
        icon={reason === "claimed" ? <CircleCheck /> : <Link2Off />}
        title={t(`gone.${reason}.title`)}
        body={t(`gone.${reason}.body`)}
      >
        {reason === "claimed" ? (
          <Button asChild size="lg">
            <Link href={signInPath}>{t("gone.claimed.signIn")}</Link>
          </Button>
        ) : null}
      </EmptyState>
    </CenteredScreen>
  );
}
