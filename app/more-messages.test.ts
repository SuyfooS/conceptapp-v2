import type { Wording } from "@domain/wording";
import {
  type AbstractIntlMessages,
  type IntlError,
  IntlErrorCode,
  NextIntlClientProvider,
  useTranslations,
} from "next-intl";
import { createElement, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import he from "@/messages/he.json";
import { WordingProvider } from "./(app)/wording-provider";
import { heard, MoreMessages } from "./more-messages";

const report = vi.hoisted(() => vi.fn());
vi.mock("./error-report", () => ({ reportBrowserError: report }));

/*
 * An area's words in the browser (fix F8: each screen gets only the
 * messages it uses): laid over the frame's, with the business's sentences
 * on both, and a word the screen doesn't carry heard, never silent.
 */

/** The frame's words, as the app's frame sends them: no shifts among them. */
const FRAME = {
  errors: he.errors,
  app: { orders: { toast: he.app.orders.toast } },
};
/** An area's own words: the shifts. */
const AREA = { app: { shifts: he.app.shifts } };

const THIS_WEEK = "app.shifts.week.this";
const FRAME_WORD = `app.orders.toast.${Object.keys(he.app.orders.toast)[0]}`;
const frameWord = (tree: typeof he) =>
  (tree.app.orders.toast as Record<string, string>)[
    FRAME_WORD.split(".").pop() as string
  ];

/** Draws `child` under the frame's words, as the frame's provider gives them. */
function drawn(child: ReactNode, onError?: (error: IntlError) => void) {
  return renderToStaticMarkup(
    createElement(
      NextIntlClientProvider,
      {
        locale: "he",
        timeZone: "Asia/Jerusalem",
        messages: FRAME,
        onError,
      } as unknown as Parameters<typeof NextIntlClientProvider>[0],
      child,
    ),
  );
}

/** The area under the frame, with a business's sentences or none. */
function area(child: ReactNode, wording?: Wording) {
  const more = createElement(
    MoreMessages,
    // Its child goes in as createElement's own argument.
    { messages: AREA as AbstractIntlMessages } as Parameters<
      typeof MoreMessages
    >[0],
    child,
  );
  return wording
    ? createElement(
        WordingProvider,
        { overrides: wording } as Parameters<typeof WordingProvider>[0],
        more,
      )
    : more;
}

/** A part that reads a word of the area and one of the frame. */
function Both() {
  const shifts = useTranslations("app.shifts");
  const toast = useTranslations("app.orders.toast");
  return `${shifts("week.this")}|${toast(FRAME_WORD.split(".").pop() as never)}`;
}

/** Hands `seen` what MoreMessages draws in its place: its element's type. */
function Probe({
  messages,
  seen,
}: {
  messages: AbstractIntlMessages;
  seen: (type: unknown) => void;
}) {
  const element = MoreMessages({ messages, children: null });
  seen(isValidElement(element) ? element.type : element);
  return null;
}

/** A part that reads a word the shifts' area doesn't carry. */
function Missing() {
  return useTranslations("app.team")("title");
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  report.mockClear();
});

describe("an area's words in the browser", () => {
  it("are laid over the frame's, which stay", () => {
    expect(drawn(area(createElement(Both)))).toBe(
      `${he.app.shifts.week.this}|${frameWord(he)}`,
    );
  });

  it("carry the business's sentences, on the area's words and on the frame's", () => {
    const wording = {
      [THIS_WEEK]: "השבוע במרפאה",
      [FRAME_WORD]: "נשלח למרפאה",
    };
    expect(drawn(area(createElement(Both), wording))).toBe(
      "השבוע במרפאה|נשלח למרפאה",
    );
  });

  it("draw the same element with words or none, so nothing under it is drawn anew", () => {
    const types: unknown[] = [];
    const overrides: Wording = { [THIS_WEEK]: "x" };
    const seen = (type: unknown) => {
      types.push(type);
    };
    drawn(
      createElement(Probe, { messages: AREA as AbstractIntlMessages, seen }),
    );
    drawn(createElement(Probe, { messages: {}, seen }));
    drawn(
      createElement(
        WordingProvider,
        { overrides } as Parameters<typeof WordingProvider>[0],
        createElement(Probe, { messages: AREA as AbstractIntlMessages, seen }),
      ),
    );
    expect(types).toHaveLength(3);
    expect(new Set(types).size).toBe(1);
    expect(types[0]).toBe(NextIntlClientProvider);
  });

  it("a word the screen doesn't carry is heard, and drawn as its key, as next-intl draws it", () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(drawn(area(createElement(Missing)))).toBe("app.team.title");
    const codes = errors.mock.calls
      .map(([error]) => (error as IntlError).code)
      .filter(Boolean);
    expect(codes).toEqual([IntlErrorCode.MISSING_MESSAGE]);
    // On the server, no report: the browser sends it, when it draws the
    // screen again.
    expect(report).not.toHaveBeenCalled();
  });

  it("in the browser, a missing word reaches the error log through the area's provider", () => {
    // next-intl's own handler would log it too, but tell no one: this holds
    // MoreMessages to `heard`.
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("window", {});
    expect(drawn(area(createElement(Missing)))).toBe("app.team.title");
    expect(report).toHaveBeenCalledTimes(1);
    const [kind, error] = report.mock.calls[0] as [string, IntlError];
    expect(kind).toBe("uncaught");
    expect(error.code).toBe(IntlErrorCode.MISSING_MESSAGE);
  });
});

describe("heard", () => {
  const error = (code: IntlErrorCode) =>
    Object.assign(new Error(code), { code }) as unknown as IntlError;

  it("in the browser, sends a missing word to the error log, once", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("window", {});
    const missing = error(IntlErrorCode.MISSING_MESSAGE);
    heard(missing);
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith("uncaught", missing);
  });

  it("sends a namespace that stops short too", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("window", {});
    heard(error(IntlErrorCode.INSUFFICIENT_PATH));
    expect(report).toHaveBeenCalledTimes(1);
  });

  it("leaves other errors of the words to the console, as next-intl does", () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("window", {});
    const formatting = error(IntlErrorCode.FORMATTING_ERROR);
    heard(formatting);
    expect(errors).toHaveBeenCalledWith(formatting);
    expect(report).not.toHaveBeenCalled();
  });
});
