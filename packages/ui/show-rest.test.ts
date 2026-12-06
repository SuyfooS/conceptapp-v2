import { createElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FocusCandidate } from "./focus-after";
import {
  drawTheRest,
  ShowRest,
  type ShowRestProps,
  useShowRest,
} from "./show-rest";

/*
 * The press under a long list's first rows, written once for the team's
 * hours, availability, the team and a business in the console (the heavy
 * pages, a follow-up). Each screen wrote it before: the six forms below are
 * those copies, word for word, and the shared press must draw each of them
 * byte for byte, idle and busy, so no screen changes by a byte.
 */

/** The props of each Button drawn: a click's handler leaves nothing in the HTML. */
const buttons = vi.hoisted(() => ({
  drawn: [] as { onClick?: () => void; ref?: unknown }[],
}));

vi.mock("./button", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./button")>();
  const { createElement } = await import("react");
  return {
    ...actual,
    Button: (props: Parameters<typeof actual.Button>[0]) => {
      // Its press is called with no event: the press reads none.
      buttons.drawn.push(props as (typeof buttons.drawn)[number]);
      return createElement(actual.Button, props);
    },
  };
});

/** Each press's `useFocusWhenGone`: its ref and where it sends the focus. */
const focus = vi.hoisted(() => ({
  given: [] as {
    ref: unknown;
    candidates?: () => readonly FocusCandidate[];
  }[],
}));

vi.mock("./use-focus-after", () => ({
  useFocusWhenGone: (
    ref: unknown,
    candidates?: () => readonly FocusCandidate[],
  ) => {
    focus.given.push({ ref, candidates });
  },
}));

beforeEach(() => {
  buttons.drawn.length = 0;
  focus.given.length = 0;
});

// The copies' own row, as each wrote it (`confirm-card.tsx`,
// `team-answers.tsx`, `business-people.tsx`): a change to the shared one
// fails here.
const ROW =
  "relative px-4 pt-2 pb-3 before:absolute before:start-4 before:end-0 before:top-0 before:h-px before:bg-line";

const LABEL = "Show 3 more";

type Form = {
  name: string;
  /** The shared press's props, beside label, showing, onShow and focusAfter. */
  props: Omit<ShowRestProps, "label" | "showing" | "onShow" | "focusAfter">;
  /** The copy, as its screen wrote it before this change. */
  copy: (showing: boolean) => ReactNode;
};

/** A copy's Button, as the four wrote it: the same props, in the same order. */
async function copyButton(
  showing: boolean,
  variant: "ghost" | "secondary",
  className: string | undefined,
  marks: Record<string, string>,
): Promise<ReactNode> {
  const { Button } =
    await vi.importActual<typeof import("./button")>("./button");
  const { Spinner } =
    await vi.importActual<typeof import("./spinner")>("./spinner");
  return createElement(
    Button,
    {
      variant,
      className,
      ...marks,
      "aria-disabled": showing || undefined,
      "aria-busy": showing || undefined,
      onClick: () => {},
    },
    showing ? createElement(Spinner) : null,
    LABEL,
  );
}

const FORMS: {
  name: string;
  props: Form["props"];
  copy: (showing: boolean) => Promise<ReactNode>;
}[] = [
  {
    name: "the team's hours (a div row, ghost, w-full)",
    props: { row: "div", className: "w-full", "data-confirm-more": "" },
    copy: async (showing) =>
      createElement(
        "div",
        { className: ROW },
        await copyButton(showing, "ghost", "w-full", {
          "data-confirm-more": "",
        }),
      ),
  },
  {
    name: "availability (a div row, ghost, w-full)",
    props: { row: "div", className: "w-full", "data-team-more": "sent" },
    copy: async (showing) =>
      createElement(
        "div",
        { className: ROW },
        await copyButton(showing, "ghost", "w-full", {
          "data-team-more": "sent",
        }),
      ),
  },
  {
    name: "the team's lists (bare, secondary, w-full)",
    props: {
      variant: "secondary",
      className: "w-full",
      "data-team-more": "members",
    },
    copy: (showing) =>
      copyButton(showing, "secondary", "w-full", {
        "data-team-more": "members",
      }),
  },
  {
    name: "the team's table (bare, secondary, no class)",
    props: { variant: "secondary", "data-team-more": "invites" },
    copy: (showing) =>
      copyButton(showing, "secondary", undefined, {
        "data-team-more": "invites",
      }),
  },
  {
    name: "the console's list (an li row, ghost, w-full)",
    props: { row: "li", className: "w-full", "data-people-more": "list" },
    copy: async (showing) =>
      createElement(
        "li",
        { className: ROW },
        await copyButton(showing, "ghost", "w-full", {
          "data-people-more": "list",
        }),
      ),
  },
  {
    name: "the console's table (bare, ghost, w-full)",
    props: { className: "w-full", "data-people-more": "table" },
    copy: (showing) =>
      copyButton(showing, "ghost", "w-full", { "data-people-more": "table" }),
  },
];

const press = (
  props: Form["props"],
  showing: boolean,
  more: Partial<ShowRestProps> = {},
) =>
  renderToString(
    createElement(ShowRest, {
      label: LABEL,
      showing,
      onShow: () => {},
      focusAfter: () => [],
      ...props,
      ...more,
    } as ShowRestProps),
  );

/** The `<button>` start tag. */
const startTag = (html: string) => /<button[^>]*>/.exec(html)?.[0] ?? "";

describe("ShowRest", () => {
  for (const form of FORMS) {
    for (const showing of [false, true]) {
      it(`draws ${form.name}, ${showing ? "busy" : "idle"}, byte for byte as its screen did`, async () => {
        const copy = renderToString(
          createElement("div", null, await form.copy(showing)),
        ).replace(/^<div>|<\/div>$/g, "");
        expect(press(form.props, showing)).toBe(copy);
      });
    }
  }

  it("keeps the attribute order: type, class, aria-busy, the marks, aria-disabled", () => {
    const order =
      /^<button type="button" class="[^"]*"( aria-busy="true")? data-[a-z-]+="[^"]*"( aria-disabled="true")?>/;
    for (const form of FORMS) {
      for (const showing of [false, true]) {
        const tag = startTag(press(form.props, showing));
        const found = order.exec(tag);
        expect(found, tag).not.toBeNull();
        expect(Boolean(found?.[1])).toBe(showing);
        expect(Boolean(found?.[2])).toBe(showing);
      }
    }
  });

  it("stays focusable while busy: aria-disabled and aria-busy, its spinner first, never disabled", () => {
    for (const form of FORMS) {
      const html = press(form.props, true);
      const tag = startTag(html);
      expect(tag).toContain('aria-disabled="true"');
      expect(tag).toContain('aria-busy="true"');
      expect(tag).not.toMatch(/ disabled(=|>|\s)/);
      expect(html).toMatch(
        /<button[^>]*><svg viewBox="0 0 24 24" aria-hidden="true"/,
      );
      // The words are the button's last child.
      expect(html).toContain(`${LABEL}</button>`);
    }
  });

  it("says nothing busy while idle, and never aria-expanded", () => {
    for (const form of FORMS) {
      for (const showing of [false, true]) {
        const html = press(form.props, showing);
        expect(html).not.toContain("aria-expanded");
        if (showing) continue;
        expect(html).not.toContain(" aria-busy=");
        expect(html).not.toContain(" aria-disabled=");
        expect(html).not.toContain("<svg");
      }
    }
  });

  it("is 44px tall in every form, and fills its row only where the screen says", () => {
    for (const form of FORMS) {
      const tag = startTag(press(form.props, false));
      expect(tag).toContain("min-h-11");
      expect(/\bw-full\b/.test(tag)).toBe(form.props.className === "w-full");
    }
  });

  it("puts its row's hairline on the row it is given, and nothing on a bare press", () => {
    expect(press({ row: "div" }, false)).toMatch(
      new RegExp(`^<div class="${ROW}"><button`),
    );
    expect(press({ row: "li" }, false)).toMatch(
      new RegExp(`^<li class="${ROW}"><button`),
    );
    expect(press({}, false)).toMatch(/^<button/);
  });

  it("puts every mark on the button, before aria-disabled, and none on its row", () => {
    const html = press({ row: "div", "data-a": "1", "data-b": "two" }, true);
    expect(html).toMatch(new RegExp(`^<div class="${ROW}"><button`));
    expect(startTag(html)).toMatch(
      / data-a="1" data-b="two" aria-disabled="true">$/,
    );
  });

  it("draws the rest on a press while idle, and nothing on one while busy", () => {
    for (const showing of [false, true]) {
      const onShow = vi.fn();
      buttons.drawn.length = 0;
      press({}, showing, { onShow });
      expect(buttons.drawn).toHaveLength(1);
      buttons.drawn[0]?.onClick?.();
      expect(onShow).toHaveBeenCalledTimes(showing ? 0 : 1);
    }
  });

  it("sends the focus where the screen says, from the button's own ref", () => {
    const rows = ['[data-team-row="a"]', '[data-team-row="b"]'];
    press({}, false, { focusAfter: () => rows });
    expect(focus.given).toHaveLength(1);
    expect(focus.given[0]?.ref).toBe(buttons.drawn[0]?.ref);
    expect(focus.given[0]?.ref).toHaveProperty("current");
    expect(focus.given[0]?.candidates?.()).toEqual(rows);
  });
});

describe("drawTheRest", () => {
  it("draws at once, outside a transition, while atOnce says so", () => {
    const draw = vi.fn();
    const start = vi.fn();
    drawTheRest(draw, start, () => true);
    expect(draw).toHaveBeenCalledTimes(1);
    expect(start).not.toHaveBeenCalled();
  });

  it("draws in a transition otherwise", () => {
    for (const atOnce of [() => false, undefined]) {
      const draw = vi.fn();
      const start = vi.fn((inside: () => void) => inside());
      drawTheRest(draw, start, atOnce);
      expect(start).toHaveBeenCalledTimes(1);
      expect(draw).toHaveBeenCalledTimes(1);
    }
  });

  it("asks atOnce once, as the press comes", () => {
    const atOnce = vi.fn(() => false);
    drawTheRest(
      () => {},
      () => {},
      atOnce,
    );
    expect(atOnce).toHaveBeenCalledTimes(1);
  });
});

/** What the window held as it was drawn, and the option it asks. */
const probe = vi.hoisted(() => ({
  seen: [] as { open: boolean; showing: boolean }[],
  atOnce: { calls: 0 },
}));

/** A part that holds a window and keeps what it held. */
function Probe() {
  const rest = useShowRest({
    atOnce: () => {
      probe.atOnce.calls += 1;
      return true;
    },
  });
  probe.seen.push({ open: rest.open, showing: rest.showing });
  return null;
}

describe("useShowRest", () => {
  it("starts closed and idle, and asks nothing before a press", () => {
    probe.seen.length = 0;
    probe.atOnce.calls = 0;
    renderToString(createElement(Probe));
    expect(probe.seen).toEqual([{ open: false, showing: false }]);
    expect(probe.atOnce.calls).toBe(0);
  });
});
