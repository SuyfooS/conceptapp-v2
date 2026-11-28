import { supportWhatsapp } from "@db/env";
import { STATEMENT_REVIEWED } from "@domain/accessibility-statement";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AccessibilityStatement } from "./statement";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("accessibility");
  return {
    title: t("metaTitle"),
    // The support number is written as text, beside its WhatsApp button:
    // Safari on iPhone would otherwise make it a phone link of its own as it
    // reads the page (an extra stop for VoiceOver and the keyboard, a call
    // offered for a WhatsApp line), and the page would no longer be the one
    // React drew. The static page has this in its <head>, before the number.
    formatDetection: { telephone: false },
  };
}

// The accessibility statement (closing the pilot, PR 24), the first page of
// the public pages: outside proxy.ts's matcher, so the same for anyone,
// signed in or not, with no session read. ConceptApp's WhatsApp is read where
// the page is built, as the sign-in's settings are, so a change takes a
// Redeploy (docs/production.md, B11).
export default function AccessibilityPage() {
  return (
    <AccessibilityStatement
      reviewed={STATEMENT_REVIEWED}
      whatsapp={supportWhatsapp()}
    />
  );
}
