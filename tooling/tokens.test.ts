import { readFileSync } from "node:fs";
import {
  ACCENT_PRESETS,
  accentTokens,
  BRAND,
  BRAND_TOKENS,
  contrastRatio,
  DARK_SURFACES,
  foldOver,
  INK,
  LIGHT_SURFACES,
} from "@domain/color";
import { describe, expect, it } from "vitest";

const css = readFileSync("app/globals.css", "utf8");

/** The custom properties set in the first block that follows `selector`. */
function block(selector: string): Map<string, string> {
  const at = css.indexOf(selector);
  if (at < 0) throw new Error(`No block for ${selector}`);
  const open = css.indexOf("{", at + selector.length - 1);
  const close = css.indexOf("}", open);
  const body = css.slice(open + 1, close).replace(/\/\*[\s\S]*?\*\//g, "");
  return new Map(
    [...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(
      (m) => [m[1], m[2]?.trim().replace(/\s+/g, " ")] as [string, string],
    ),
  );
}

function hex(tokens: Map<string, string>, name: string): string {
  const value = tokens.get(`--${name}`);
  if (!value) throw new Error(`No token ${name}`);
  return value;
}

/** A colour at `amount` over a surface, in sRGB, as browsers draw the tints. */
function over(color: string, amount: number, surface: string): string {
  const parts = (h: string) =>
    [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
  const [c, s] = [parts(color), parts(surface)];
  const mixed = c.map((v, i) => v * amount + (s[i] ?? 0) * (1 - amount));
  return `#${mixed.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}

const light = block(":root,\n.appearance-light {");
const darkMedia = block("@media (prefers-color-scheme: dark) {\n  :root {");
const darkClass = block(".appearance-dark {");

describe("design tokens", () => {
  it("are the same in the dark media query and the dark class", () => {
    expect([...darkMedia.entries()].sort()).toEqual(
      [...darkClass.entries()].sort(),
    );
  });

  it("override every light name in dark", () => {
    expect([...darkClass.keys()].sort()).toEqual([...light.keys()].sort());
  });

  it("match the surfaces and brand the accent rules are checked against", () => {
    expect(LIGHT_SURFACES).toEqual([hex(light, "bg"), hex(light, "surface")]);
    expect(DARK_SURFACES).toEqual([
      hex(darkClass, "bg"),
      hex(darkClass, "surface"),
      hex(darkClass, "elevated"),
    ]);
    expect(hex(light, "brand")).toBe(BRAND);
    expect(hex(light, "ink")).toBe(INK);
    expect(hex(darkClass, "brand")).toBe(BRAND_TOKENS.accentDark);
    expect(hex(darkClass, "brand-ink")).toBe(BRAND_TOKENS.accentDarkInk);
  });

  describe.each([
    ["light", light, 0.11],
    ["dark", darkClass, 0.16],
  ] as const)("%s", (_name, tokens, tint) => {
    const surfaces = ["bg", "surface", "elevated"].map((s) => hex(tokens, s));

    it.each(["ink", "ink-2"])("%s reads on page, groups and fills", (name) => {
      for (const surface of [...surfaces, hex(tokens, "surface-2")]) {
        expect(
          contrastRatio(hex(tokens, name), surface),
        ).toBeGreaterThanOrEqual(4.5);
      }
    });

    it("placeholders read on page and groups", () => {
      for (const surface of surfaces) {
        expect(
          contrastRatio(hex(tokens, "ink-3"), surface),
        ).toBeGreaterThanOrEqual(4.5);
      }
    });

    it.each(["success", "warning", "danger"])(
      "%s reads on surfaces and on its own tint",
      (name) => {
        const color = hex(tokens, name);
        for (const surface of surfaces) {
          expect(contrastRatio(color, surface)).toBeGreaterThanOrEqual(4.5);
          expect(
            contrastRatio(color, over(color, tint, surface)),
          ).toBeGreaterThanOrEqual(4.5);
        }
      },
    );

    it("control edges reach 3:1 on page, groups and fills", () => {
      for (const surface of [...surfaces, hex(tokens, "surface-2")]) {
        expect(
          contrastRatio(hex(tokens, "edge"), surface),
        ).toBeGreaterThanOrEqual(3);
      }
    });

    it("danger ink reads on danger", () => {
      expect(
        contrastRatio(hex(tokens, "danger-ink"), hex(tokens, "danger")),
      ).toBeGreaterThanOrEqual(4.5);
    });

    it("fills stand apart from the cards they sit on", () => {
      expect(
        contrastRatio(hex(tokens, "surface-2"), hex(tokens, "surface")),
      ).toBeGreaterThanOrEqual(1.15);
    });
  });

  it("keep a QR code dark on white, in dark mode too", () => {
    for (const tokens of [light, darkMedia, darkClass]) {
      expect(hex(tokens, "qr-paper")).toBe("#ffffff");
      expect(hex(tokens, "qr-ink")).toBe(hex(light, "qr-ink"));
    }
    expect(
      contrastRatio(hex(light, "qr-ink"), hex(light, "qr-paper")),
    ).toBeGreaterThanOrEqual(15);
  });

  it("keep words readable on the soft tint and the fills of any accent", () => {
    const accents = [
      ...ACCENT_PRESETS.map((preset) => preset.hex),
      BRAND,
      "#000000",
      "#ff0000",
      "#ffee00",
      "#00ff00",
      "#0000ff",
      "#ff00ff",
    ];
    for (const accent of accents) {
      const t = accentTokens(accent);
      for (const [tokens, shade] of [
        [light, t.accent],
        [darkClass, t.accentDark],
      ] as const) {
        // The deepest of the app's folds, where words lie on the page itself.
        const page = foldOver(shade, 0.42, hex(tokens, "bg"));
        for (const words of ["ink", "ink-2", "success", "warning", "danger"]) {
          expect(
            contrastRatio(hex(tokens, words), page),
            `${words} on the folds, from ${accent}`,
          ).toBeGreaterThanOrEqual(4.5);
        }
        // The focus ring: 60% accent, the rest ink.
        expect(
          contrastRatio(over(shade, 0.6, hex(tokens, "ink")), page),
          `the focus ring on the folds, from ${accent}`,
        ).toBeGreaterThanOrEqual(3);
        for (const ground of [
          foldOver(shade, 0.22, hex(tokens, "surface")),
          foldOver(shade, 0.14, hex(tokens, "surface-2")),
        ]) {
          for (const words of ["ink", "ink-2"]) {
            expect(
              contrastRatio(hex(tokens, words), ground),
              `${words} on ${ground}, from ${accent}`,
            ).toBeGreaterThanOrEqual(4.5);
          }
        }
      }
    }
  });
});
