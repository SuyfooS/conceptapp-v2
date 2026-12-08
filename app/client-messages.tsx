import "server-only";

import type { MessageTree } from "@domain/wording";
import { type AbstractIntlMessages, NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import type { ReactNode } from "react";
import { type MessagesAt, messagesAt } from "@/i18n/client-messages";
import { MoreMessages } from "./more-messages";

/*
 * Each screen gets only the messages it uses (fix F8). The root sends its
 * own few words, and each frame and area layout below it sends its own
 * part, named in i18n/client-messages.json, which `pnpm messages:map`
 * writes from the code (tooling/client-messages.ts). getMessages reads no
 * request data, so a layout stays static where it is static.
 */

const all = async () => (await getMessages()) as MessageTree;

/** The root's words (what app/error.tsx reads), with the config's locale, time zone and formats. */
export async function RootMessages({ children }: { children: ReactNode }) {
  return (
    <NextIntlClientProvider
      messages={messagesAt(await all(), "") as AbstractIntlMessages}
    >
      {children}
    </NextIntlClientProvider>
  );
}

/** The words a frame or an area adds to those above it, from the map. */
export async function ClientMessages({
  at,
  children,
}: {
  at: Exclude<MessagesAt, "">;
  children: ReactNode;
}) {
  return (
    <MoreMessages
      messages={messagesAt(await all(), at) as AbstractIntlMessages}
    >
      {children}
    </MoreMessages>
  );
}

/** Every word: the design gallery's twins, which mirror every screen. */
export async function AllMessages({ children }: { children: ReactNode }) {
  return (
    <NextIntlClientProvider messages={await getMessages()}>
      {children}
    </NextIntlClientProvider>
  );
}
