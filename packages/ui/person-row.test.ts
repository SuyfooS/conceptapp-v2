import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PersonRow, type PersonRowProps } from "./person-row";

/*
 * A row's marks (the heavy pages, step 4): a `data-*` prop lands on the row's
 * `li`, where a screen finds the row again (the team's `data-team-row`, whose
 * row takes the focus once a press drew it), and nothing else in the row
 * changes: the same elements, classes and words with the mark as without.
 */

vi.mock("next/link", async () => {
  const { createElement: element } = await import("react");
  return {
    default: ({
      children,
      href,
      onNavigate: _onNavigate,
      ...rest
    }: Record<string, unknown>) =>
      element("a", { href, ...rest }, children as never),
  };
});

const row = (props: PersonRowProps) =>
  renderToString(createElement(PersonRow, props));

/** The rows a screen draws: a link, a plain one, one with an action under it. */
const ROWS: PersonRowProps[] = [
  { name: "Dana", title: "Dana", subtitle: "Worker", href: "/team/dana" },
  { name: null, title: "No name", subtitle: "Worker" },
  {
    name: "Ron",
    photo: "https://example.com/ron.jpg",
    title: "Ron",
    trailing: createElement("span", null, "Open"),
    below: createElement("button", { type: "button" }, "New link"),
  },
];

describe("PersonRow's marks", () => {
  it("puts a mark on the row's li, and only there", () => {
    for (const props of ROWS) {
      const html = row({ ...props, "data-team-row": "person-1" });
      expect(html).toMatch(/^<li data-team-row="person-1" class="/);
      expect(html.match(/data-team-row=/g)).toHaveLength(1);
    }
  });

  it("changes nothing else in the row", () => {
    for (const props of ROWS) {
      const marked = row({ ...props, "data-team-row": "person-1" });
      expect(marked.replace(' data-team-row="person-1"', "")).toBe(row(props));
    }
  });

  it("draws no mark left undefined, and escapes one's value", () => {
    const [first] = ROWS;
    if (!first) throw new Error("no row");
    expect(row({ ...first, "data-team-row": undefined })).toBe(row(first));
    expect(row({ ...first, "data-team-row": 'a"b<c' })).toContain(
      'data-team-row="a&quot;b&lt;c"',
    );
  });
});
