import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ListRow, type ListRowProps } from "./list-row";

/*
 * A row that waits (accessibility, part 1): dimmed like a disabled one but
 * still where the focus can land ("focusable": aria-disabled, no disabled),
 * and a row on its way (busy). A disabled row is disabled for real. A link
 * row hands its `onNavigate` to next/link (fix F3), which calls it for a
 * plain press only, and draws the same without one.
 */

/** What each link row gave next/link, in the order drawn. */
const links = vi.hoisted(() => [] as Record<string, unknown>[]);

vi.mock("next/link", async () => {
  const { createElement: element } = await import("react");
  return {
    default: ({
      children,
      href,
      onNavigate,
      ...rest
    }: Record<string, unknown>) => {
      links.push({ href, onNavigate, ...rest });
      return element("a", { href, ...rest }, children as never);
    },
  };
});

const button = (props: ListRowProps) =>
  renderToString(createElement(ListRow, props)).match(/<button[^>]*>/)?.[0] ??
  "";

describe("ListRow", () => {
  it("keeps a row that waits reachable: aria-disabled, never disabled", () => {
    for (const row of [
      button({ title: "Role", onClick: () => {}, disabled: "focusable" }),
      button({ title: "Shop", submit: true, disabled: "focusable" }),
    ]) {
      expect(row).toContain('aria-disabled="true"');
      expect(row).not.toMatch(/\sdisabled=""/);
      expect(row).toContain("opacity-50");
      // No pointer or press (app/globals.css's row-press)…
      expect(row).not.toContain("row-press");
      // …and its focus still shows (row-focus).
      expect(row).toContain("row-focus");
    }
  });

  it("disables a disabled row for real", () => {
    const row = button({ title: "Role", onClick: () => {}, disabled: true });
    expect(row).toMatch(/\sdisabled=""/);
    expect(row).not.toContain("aria-disabled=");
  });

  it("says a row on its way is busy", () => {
    expect(button({ title: "Shop", submit: true, busy: true })).toContain(
      'aria-busy="true"',
    );
    expect(button({ title: "Role", onClick: () => {}, busy: true })).toContain(
      'aria-busy="true"',
    );
    expect(button({ title: "Role", onClick: () => {} })).not.toContain(
      "aria-busy=",
    );
  });

  it("hands a link row's onNavigate to next/link, and draws the same with it or without", () => {
    links.length = 0;
    const onNavigate = () => {};
    const plain = renderToString(
      createElement(ListRow, {
        href: "/clock/pay/a?month=2026-10",
        title: "A",
      }),
    );
    const handled = renderToString(
      createElement(ListRow, {
        href: "/clock/pay/a?month=2026-10",
        title: "A",
        onNavigate,
      }),
    );
    // A row without one is the link it was: no handler, nothing else new.
    expect(links[0]?.onNavigate).toBeUndefined();
    expect(links[1]?.onNavigate).toBe(onNavigate);
    expect(handled).toBe(plain);
    expect(plain).toMatch(/^<a href="\/clock\/pay\/a\?month=2026-10" class="/);
    expect(plain).not.toContain("aria-current");
    // The current row says so, with or without one.
    const current = renderToString(
      createElement(ListRow, {
        href: "/clock/pay/a?month=2026-10",
        title: "A",
        current: true,
        onNavigate,
      }),
    );
    expect(current).toContain('aria-current="true"');
  });

  it("draws a row current from the tablet up by CSS alone, its aria-current waiting for true", () => {
    const classOf = (html: string) =>
      (html.match(/class="([^"]*)"/)?.[1] ?? "").split(" ");
    // The bar: app/globals.css's row-current, and row-current-wide from md.
    const [bar, wideBar] = ["row-current", "row-current-wide"];
    for (const props of [
      { href: "/clock/pay/a?month=2026-10", title: "A" },
      { onClick: () => {}, title: "A" },
    ] satisfies ListRowProps[]) {
      const wide = renderToString(
        createElement(ListRow, { ...props, current: "wide" }),
      );
      const now = renderToString(
        createElement(ListRow, { ...props, current: true }),
      );
      const plain = renderToString(createElement(ListRow, props));
      // "wide": the bar from `md` only, and nothing for a screen reader yet.
      expect(classOf(wide)).toContain(wideBar);
      expect(classOf(wide)).not.toContain(bar);
      expect(wide).not.toContain("aria-current");
      // true: the bar everywhere, and said.
      expect(classOf(now)).toContain(bar);
      expect(classOf(now)).not.toContain(wideBar);
      expect(now).toContain('aria-current="true"');
      // Neither: no bar at all.
      expect(plain).not.toContain(bar);
      expect(plain).not.toContain(wideBar);
      expect(plain).not.toContain("aria-current");
    }
  });
});
