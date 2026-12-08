"use client";

import { mergeMessages } from "@domain/messages";
import { type MessageTree, mergeWording, type Wording } from "@domain/wording";
import {
  type AbstractIntlMessages,
  type IntlError,
  IntlErrorCode,
  NextIntlClientProvider,
  useLocale,
  useMessages,
} from "next-intl";
import { createContext, type ReactNode, use, useMemo } from "react";
import { reportBrowserError } from "./error-report";

/**
 * A business's sentences, for every provider below WordingProvider: each
 * area's words come after the frame's, so each `MoreMessages` lays them on
 * its own words too.
 */
export const WordingContext = createContext<Wording>({});

/** A word a part asked for that its screen doesn't carry. */
const MISSING: ReadonlySet<string> = new Set([
  IntlErrorCode.MISSING_MESSAGE,
  IntlErrorCode.INSUFFICIENT_PATH,
]);

/**
 * What a provider does with an error of the words. As next-intl does, it
 * goes to the console, where the e2e tests and the measuring hear it; a
 * missing word also goes to the error log (at most five a page), which
 * hears only errors nothing caught. At module level, so the provider's
 * props stay the same.
 */
export function heard(error: IntlError): void {
  console.error(error);
  if (!MISSING.has(error.code)) return;
  if (process.env.NODE_ENV === "development") {
    console.error(
      "A word this screen doesn't carry: run `pnpm messages:map` (i18n/client-messages.json).",
    );
  }
  if (typeof window !== "undefined") reportBrowserError("uncaught", error);
}

/**
 * An area's words, laid over its parent's, with the business's sentences
 * on them (fix F8: each screen gets only the messages it uses). A nested
 * provider replaces its parent's messages and keeps the rest (locale, time
 * zone, formats), so this one gets the merged tree. Drawn always, with no
 * key: the same element whatever the words, so nothing below it is drawn
 * anew when a press reads the screen again. The prop is named `messages`:
 * the measuring finds the words by that name.
 */
export function MoreMessages({
  messages,
  children,
}: {
  messages: AbstractIntlMessages;
  children: ReactNode;
}) {
  const parent = useMessages();
  const overrides = use(WordingContext);
  const locale = useLocale();
  const merged = useMemo(
    () =>
      mergeMessages(
        parent as MessageTree,
        mergeWording(messages as MessageTree, overrides),
      ),
    [parent, messages, overrides],
  );
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={merged as AbstractIntlMessages}
      onError={heard}
    >
      {children}
    </NextIntlClientProvider>
  );
}
