import { createElement, type ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

// The accessibility statement at /accessibility (closing the pilot, PR 24),
// drawn on the server as its page first is, in Hebrew and in English: one
// main heading, the day it was last reviewed, and how to reach ConceptApp's
// team, with this site's WhatsApp (SUPPORT_WHATSAPP) and without one. No
// sentence on it claims a standard (@domain/accessibility-statement; every
// one of its words is read by tooling/accessibility-statement.test.ts too).

vi.mock("server-only", () => ({}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) =>
    createElement("a", { href, ...rest }, children as never),
}));
// The page's metadata, in Hebrew as a request reads it (i18n/request.ts).
vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  const messages = (await import("@/messages/he.json")).default;
  return {
    getTranslations: async (namespace: "accessibility") =>
      createTranslator({ locale: "he", messages, namespace }),
  };
});

const { NextIntlClientProvider, createTranslator } = await import("next-intl");
const { default: AccessibilityPage, generateMetadata } = await import("./page");
const { STATEMENT_BACK_HREF } = await import("./statement");
const { STATEMENT_REVIEWED, standardClaimsIn } = await import(
  "@domain/accessibility-statement"
);
const he = (await import("@/messages/he.json")).default;
const en = (await import("@/messages/en.json")).default;

// Made up, as the share tests' numbers are.
const NUMBER = "+972501234567";
const LANGUAGES = [
  ["he", he],
  ["en", en],
] as const;

/** The page as a request draws it, inside the app's provider. */
function draw(messages: typeof he = he): string {
  const missing: string[] = [];
  const provider = {
    locale: messages === en ? "en" : "he",
    timeZone: "Asia/Jerusalem",
    messages,
    onError: (error: Error) => {
      missing.push(error.message);
    },
  } as unknown as Parameters<typeof NextIntlClientProvider>[0];
  const html = renderToString(
    createElement(
      NextIntlClientProvider,
      provider,
      createElement(AccessibilityPage) as ReactElement,
    ),
  );
  expect(missing).toEqual([]);
  return html;
}

/** What React's HTML says as text: tags gone, its escapes read. */
function unescaped(html: string): string {
  return html
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}
/** The page's text: a run held in its direction stays in its sentence. */
const textOf = (html: string) =>
  unescaped(
    html
      .replace(/<!--.*?-->/g, "")
      .replace(/<\/?span\b[^>]*>/g, "")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();

/** The sentences of `messages`, as the page fills them in. */
const translator = (messages: typeof he) =>
  createTranslator({
    locale: messages === en ? "en" : "he",
    messages,
    namespace: "accessibility",
  });

/** The review's day, as the page writes it in `locale`. */
const reviewedOn = (locale: string) =>
  new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${STATEMENT_REVIEWED}T12:00:00Z`));

/** Every WhatsApp link on the page, as an address. */
const whatsappLinks = (html: string) =>
  [...html.matchAll(/href="(https:\/\/wa\.me\/[^"]*)"/g)].map(
    ([, href = ""]) => new URL(unescaped(href)),
  );

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("/accessibility", () => {
  it("is titled, and keeps Safari from making the number a phone link", async () => {
    // With SUPPORT_WHATSAPP set, the number is text beside its WhatsApp
    // button; the static page has the meta in its <head>, before it.
    const metadata = await generateMetadata();
    expect(metadata.title).toBe(he.accessibility.metaTitle);
    expect(metadata.formatDetection).toEqual({ telephone: false });
  });

  for (const [locale, messages] of LANGUAGES) {
    it(`is one page under one main heading, reviewed on its day (${locale})`, () => {
      const t = translator(messages);
      const html = draw(messages);
      const text = textOf(html);
      expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
      expect(html).toMatch(new RegExp(`<h1[^>]*>${t("title")}</h1>`));
      expect(html.match(/<h2[\s>]/g)).toHaveLength(3);
      for (const part of ["checked", "notYet", "contact"] as const) {
        expect(text).toContain(t(`${part}.title`));
      }
      const date = reviewedOn(locale);
      expect(date).toContain("2026");
      expect(text).toContain(t("reviewed", { date }));
      // ConceptApp speaks here: its logo, named.
      expect(html).toContain(`aria-label="${messages.auth.brand}"`);
      // And back to the app: Today, or the door for someone signed out.
      expect(STATEMENT_BACK_HREF).toBe("/home");
      expect(text).toContain(t("back"));
    });

    it(`leads back to the app above its title and after its last part (${locale})`, () => {
      const t = translator(messages);
      const html = draw(messages);
      const back = [
        ...html.matchAll(
          new RegExp(
            `<a[^>]*href="${STATEMENT_BACK_HREF}"[^>]*>(.*?)</a>`,
            "g",
          ),
        ),
      ];
      expect(back).toHaveLength(2);
      for (const [, label = ""] of back) expect(textOf(label)).toBe(t("back"));
      // The first before the heading: nothing to scroll to leave, in the
      // app from the home screen too, which has no back button.
      const [top, bottom] = back.map((link) => link.index ?? -1);
      expect(top).toBeGreaterThanOrEqual(0);
      expect(top).toBeLessThan(html.search(/<h1[\s>]/));
      // The last after the contact, where the reading ends.
      expect(bottom).toBeGreaterThan(html.lastIndexOf("<h2"));
    });

    it(`says what was checked and what isn't done yet (${locale})`, () => {
      const t = translator(messages);
      const text = textOf(draw(messages));
      for (const key of [
        "checked.screens",
        "checked.dark",
        "checked.firstDay",
        "checked.parts",
        "checked.said",
        "checked.focus",
        "checked.undo",
        "checked.errors",
        "notYet.screenReader",
        "notYet.swipe",
        "notYet.months",
        "notYet.law",
      ] as const) {
        expect(text, key).toContain(t(key));
      }
    });

    it(`offers the site's WhatsApp, its number left to right, with the hours (${locale})`, () => {
      vi.stubEnv("SUPPORT_WHATSAPP", NUMBER);
      const t = translator(messages);
      const html = draw(messages);
      const text = textOf(html);
      const links = whatsappLinks(html);
      expect(links).toHaveLength(1);
      const [link] = links;
      expect(link?.pathname).toBe(`/${NUMBER.slice(1)}`);
      expect(link?.searchParams.get("text")).toBe(t("contact.message"));
      // In a window of its own, as the help sheet's is.
      expect(html).toContain('target="_blank"');
      expect(html).toContain('rel="noopener noreferrer"');
      expect(html).toContain('<span dir="ltr">050-123-4567</span>');
      expect(text).toContain(
        t.markup("contact.whatsapp", {
          number: "050-123-4567",
          ltr: (chunks) => chunks,
        }),
      );
      expect(text).toContain(t("contact.write"));
      expect(text).toContain(messages.app.me.help.team.hours);
      // Whoever works in a business may still ask from the app.
      expect(text).toContain(t("contact.intro"));
      expect(text).toContain(t("contact.inApp"));
      expect(text).not.toContain(t("contact.noNumber"));
    });

    it(`with no number, says how else to reach the team, and invents none (${locale})`, () => {
      const t = translator(messages);
      const warned = vi.spyOn(console, "warn").mockImplementation(() => {});
      for (const setting of ["", "   ", "050-123-4567"]) {
        vi.stubEnv("SUPPORT_WHATSAPP", setting);
        const html = draw(messages);
        const text = textOf(html);
        expect(html, setting).not.toContain("wa.me");
        expect(text).toContain(t("contact.intro"));
        expect(text).toContain(t("contact.inApp"));
        expect(text).toContain(t("contact.noNumber"));
        expect(text).not.toContain(messages.app.me.help.team.hours);
        // No number, no address: nothing to write to but the ways above.
        expect(text).not.toMatch(/\d{3}-?\d{3}-?\d{4}|\+\d{8,}/);
        expect(text).not.toMatch(/@[a-z0-9-]+\./i);
        expect(html).not.toContain("mailto:");
      }
      // The one set but not E.164 is said in the log, by its name only.
      expect(warned).toHaveBeenCalledTimes(1);
      expect(String(warned.mock.calls[0]?.[0])).toContain("SUPPORT_WHATSAPP");
      expect(String(warned.mock.calls[0]?.[0])).not.toContain("050");
    });

    it(`claims no standard on the page, with a number or without (${locale})`, () => {
      vi.stubEnv("SUPPORT_WHATSAPP", "");
      expect(standardClaimsIn(textOf(draw(messages)))).toEqual([]);
      vi.stubEnv("SUPPORT_WHATSAPP", NUMBER);
      expect(standardClaimsIn(textOf(draw(messages)))).toEqual([]);
    });
  }
});
