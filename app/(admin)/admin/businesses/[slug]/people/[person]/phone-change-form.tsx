"use client";

import { displayIsraeliMobile } from "@domain/phone";
import { numberToPutBack } from "@domain/phone-change";
import { announce } from "@ui/announcer";
import { Button } from "@ui/button";
import { Card } from "@ui/card";
import { cn } from "@ui/cn";
import { FieldGroup, GroupedPhoneField } from "@ui/field-group";
import { FloatingAction, floatingButtonClass } from "@ui/floating-action";
import { arrived, focusFirst, focusOrSay } from "@ui/focus-after";
import { Check, RotateCcw, Smartphone } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type ReactNode, useActionState, useLayoutEffect, useRef } from "react";
import { refusedAt } from "@/app/(app)/team/invite/invite-answer";
import {
  answerHeard,
  useAnswerCount,
  useQuietWhy,
} from "@/app/(auth)/step-results";
import type { PhoneChangeState } from "./phone-change-types";

const NONE: PhoneChangeState = {};

/**
 * The new sign-in number, typed twice (closing the pilot, PR 23): a wrong
 * digit would send every code to someone else's phone, and the second field
 * catches it. That is why it asks twice rather than once with "are you
 * sure": the change can be put back (the done card's way back, the same
 * action with the number it replaced, when that is an Israeli mobile: any
 * other goes back by the README's SQL), so it isn't what nothing can bring
 * back; what can't be undone, the week's hold, the page says before the
 * press. Each answer is heard, as the invite form's: the number changed
 * takes the focus to its card's title, which says so (with the focus put
 * elsewhere meanwhile, the announcer says it); a field refused takes the
 * focus that was in the form, read as invalid, and why is said once
 * through the announcer (`answerHeard`); any other refusal is a line of its
 * own, drawn anew each time, and the press takes back the focus it lost.
 */
export function PhoneChangeForm({
  name,
  business,
  change,
  initial = NONE,
}: {
  /** Whose number, as the page names them. */
  name: string;
  /** The business, for the way back to its page. */
  business: { name: string; href: string };
  change: (prev: PhoneChangeState, form: FormData) => Promise<PhoneChangeState>;
  initial?: PhoneChangeState;
}) {
  const t = useTranslations("admin.person");
  const [state, action, pending] = useActionState(change, initial);
  const answer = useAnswerCount(state);
  const phoneField = useRef<HTMLInputElement>(null);
  const againField = useRef<HTMLInputElement>(null);
  const submit = useRef<HTMLButtonElement>(null);
  const doneTitle = useRef<HTMLHeadingElement>(null);
  const { quiet: phoneQuiet, hush: hushPhone } = useQuietWhy(phoneField);
  const { quiet: againQuiet, hush: hushAgain } = useQuietWhy(againField);
  // The state it starts with is no answer.
  const seen = useRef<PhoneChangeState | null>(state);
  const ltr = (chunks: ReactNode) => <span dir="ltr">{chunks}</span>;

  const errors = state.errors ?? {};
  const phoneError = errors.phone
    ? t(`form.errors.phone.${errors.phone}`)
    : undefined;
  const againError = errors.again
    ? t(`form.errors.again.${errors.again}`)
    : undefined;

  // Each answer once, as it arrives (`arrived`: not when the screen is shown
  // again). In the drawing's own pass, so a field that keeps the focus is
  // drawn without why in its description.
  useLayoutEffect(() => {
    if (!arrived(seen, state)) return;
    if (state.done) {
      focusOrSay([doneTitle.current], () =>
        announce(t("done.title", { name })),
      );
      return;
    }
    const onPhone = phoneError !== undefined;
    const field = (onPhone ? phoneField : againField).current;
    const why = onPhone ? phoneError : againError;
    if (!field || !why) {
      // The refusal's line says it, as an alert drawn anew for each answer.
      focusFirst([submit.current], { title: false });
      return;
    }
    const said = answerHeard({ error: why, at: refusedAt(field) });
    if (said.focus) field.focus();
    if (said.say) announce(said.say.words, { politeness: said.say.politeness });
    if (said.quiet) (onPhone ? hushPhone : hushAgain)(answer);
  }, [state, t, name, phoneError, againError, answer, hushPhone, hushAgain]);

  if (state.done) {
    const { phone, previous } = state.done;
    // Only a number the form takes back: one that isn't an Israeli mobile
    // goes back by the README's SQL, and the card says so.
    const back = numberToPutBack(previous);
    return (
      // Drawn anew for each change, so its title takes the focus each time.
      <Card
        key={answer}
        tone="flat"
        padding="lg"
        className="flex flex-col gap-4"
      >
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="grid size-10 shrink-0 place-items-center rounded-full bg-success-soft text-success [&_svg]:size-5"
          >
            <Check />
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <h2
              ref={doneTitle}
              tabIndex={-1}
              className="text-balance font-bold text-xl outline-none"
            >
              {t("done.title", { name })}
            </h2>
            <p className="text-pretty text-base">
              {t.rich("done.body", {
                name,
                phone: displayIsraeliMobile(phone),
                ltr,
              })}
            </p>
          </div>
        </div>
        {back ? (
          <form action={action} className="flex flex-col gap-2">
            <input type="hidden" name="phone" value={back} />
            <input type="hidden" name="again" value={back} />
            <p className="px-1 text-pretty text-ink-2 text-sm">
              {t.rich("done.backHint", {
                phone: displayIsraeliMobile(back),
                ltr,
              })}
            </p>
            <Button
              type="submit"
              variant="secondary"
              loading={pending}
              className="w-full md:w-auto md:self-start"
            >
              <RotateCcw aria-hidden="true" />
              {t("done.back")}
            </Button>
          </form>
        ) : previous ? (
          <p className="px-1 text-pretty text-ink-2 text-sm">
            {t.rich("done.backBySql", { phone: previous, ltr })}
          </p>
        ) : null}
        <Button asChild variant="ghost" className="self-start">
          <Link href={business.href}>
            {t("done.toBusiness", { business: business.name })}
          </Link>
        </Button>
      </Card>
    );
  }

  const icon = (
    <span className="grid size-10 place-items-center rounded-full bg-surface-2 text-ink-2 [&_svg]:size-5">
      <Smartphone />
    </span>
  );

  return (
    <form action={action} noValidate className="flex flex-col gap-5">
      <h2 className="px-1 font-bold text-lg">{t("form.title")}</h2>
      <FieldGroup>
        <GroupedPhoneField
          ref={phoneField}
          name="phone"
          label={t("form.phone")}
          hint={t("form.phoneHint")}
          // Never the team member's own number, as a browser would offer.
          autoComplete="off"
          error={phoneError}
          quietMessage={phoneQuiet === answer}
          leading={icon}
          required
        />
        <GroupedPhoneField
          ref={againField}
          name="again"
          label={t("form.again")}
          hint={t("form.againHint")}
          autoComplete="off"
          error={againError}
          quietMessage={againQuiet === answer}
          leading={icon}
          required
        />
      </FieldGroup>
      {state.failure ? (
        // Drawn anew for each answer, so the same refusal again is heard.
        <p key={answer} role="alert" className="px-1 text-danger">
          {t(`failures.${state.failure}`)}
        </p>
      ) : null}
      <FloatingAction besideTabBar className="md:mt-1">
        <Button
          ref={submit}
          type="submit"
          size="lg"
          loading={pending}
          className={cn(
            "min-h-16 flex-1 md:min-h-13 md:flex-none md:shadow-none",
            floatingButtonClass,
          )}
        >
          {t("form.submit")}
        </Button>
      </FloatingAction>
    </form>
  );
}
